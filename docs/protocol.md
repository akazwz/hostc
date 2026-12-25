# hostc protocol (version 6)

The wire protocol between the hostc client (`@hostc/client`, used by the CLI) and the tunnel server
(`apps/server`). Constants and codecs live in `@hostc/protocol`; this document explains them.

## Overview

```
public client ──HTTPS/WSS──▶ Worker ──▶ Durable Object "Tunnel" ◀──one WebSocket── hostc client ──▶ local server
```

- A **tunnel** is one Durable Object and one public URL: `https://<id>.<TUNNEL_DOMAIN>`.
- The client holds **one WebSocket** to the tunnel. Every public HTTP request or WebSocket becomes a
  **stream** multiplexed over it.
- Everything needed to route WebSocket traffic lives in socket attachments and tags, so the Durable
  Object hibernates whenever no HTTP request is in flight, including while public WebSockets stay open.

## Tunnel API

All API calls carry `hostc-protocol: 6`. A mismatch returns `426` with a message telling the user to
upgrade; there is no fallback to older versions.

| Request                                  | Result                                                        |
| ---------------------------------------- | ------------------------------------------------------------- |
| `POST /api/tunnels`                      | `201 { id, url, connectUrl, token }`, `429` when rate limited |
| `GET /api/tunnels/:id/connect` (upgrade) | `101`; `401` bad token; `404` tunnel expired                  |
| `GET /api/health`                        | `200 { ok: true }`                                            |

`POST /api/tunnels` may carry the JSON body `{ "prefix": "codex" }`: `url` then starts with the prefix
(`https://codex-<id>.<domain>`), and that host reaches the same tunnel as the plain one. Prefixes are a
fixed list in `@hostc/protocol`, so that a link cannot pose as another site. An unknown one is ignored,
and the id never includes it. Only CLIs from 2.1.0 to 2.2.0 send it, for the `hostc codex` command they had.

The token is `HMAC-SHA256(TOKEN_SECRET, "connect:<id>")`, sent as `Authorization: Bearer <token>`.
It never expires on its own; it stops working when the tunnel expires. The client keeps it in memory
only, so restarting the CLI creates a new tunnel.

## Tunnel lifetime

| Event                                 | Effect                                                                     |
| ------------------------------------- | -------------------------------------------------------------------------- |
| created                               | must connect within 2 minutes                                              |
| client connects                       | replaces any previous connection (closed with `4001`)                      |
| connection drops (network, deploy, …) | tunnel waits 10 minutes; reconnecting keeps the URL                        |
| client closes with `4000`             | tunnel is released immediately                                             |
| server closes with `4002`             | tunnel reached a usage or lifetime limit; storage is deleted, client stops |
| grace period passes                   | tunnel storage is deleted; URL and token stop working                      |

When the connection drops, all streams end: in-flight requests fail with `502` and public WebSockets
close with `1001`. Streams never survive a reconnect.

## Heartbeat

The client sends the text message `hostc:ping` every 15 s. The runtime answers `hostc:pong` without
waking the Durable Object. The client reconnects if nothing arrives within 10 s of a ping. Any message counts, not only
the pong: behind a wide upload window the pong can wait seconds for the data ahead of it when the
link slows down. The server
treats a client whose last ping is older than 45 s as gone. `hostc:ping` and `hostc:pong` are the
only text messages; everything else is a binary frame.

The auto-response applies to every WebSocket of the Durable Object, public ones included, so a
visitor's message that is exactly `hostc:ping` is answered by the runtime instead of reaching the
local server. That is why the heartbeat is not a plain `ping`, which many apps send themselves.

## Frames

```
u8 type | u32 streamId (big endian) | payload
```

Stream ids are allocated by the server, start at 1 and only increase.
Public WebSocket subprotocol headers must be unique tokens; malformed ones are rejected with `400`
before reaching the client. The transport is ordered and
reliable, so there are no sequence numbers.

| Type | Name     | Direction       | Payload                                                |
| ---- | -------- | --------------- | ------------------------------------------------------ |
| 1    | `OPEN`   | server → client | JSON `{ method, path, headers, body, websocket? }`     |
| 2    | `HEAD`   | client → server | JSON `{ status, headers, body, protocol? }`            |
| 3    | `DATA`   | both            | HTTP body chunk (≤ 64 KiB) or binary WebSocket message |
| 4    | `TEXT`   | both            | text WebSocket message (UTF-8)                         |
| 5    | `END`    | both            | HTTP: empty. WebSocket: `u16 code \| UTF-8 reason`     |
| 6    | `RESET`  | both            | UTF-8 reason; aborts the stream in both directions     |
| 7    | `WINDOW` | both            | `u32` bytes granted                                    |

- `headers` is a list of `[name, value]` pairs. Hop-by-hop headers are removed on both sides.
- `OPEN.body` / `HEAD.body` say whether `DATA` frames and an `END` follow.
- `OPEN.websocket` lists the offered subprotocols and marks the stream as a WebSocket upgrade.
  `HEAD` with status `101` accepts it (`protocol` must be one of the offered ones); any other status
  rejects it and is passed to the public client.
- Successful WebSocket handshake response headers are forwarded, including `Set-Cookie` with its
  `Domain` removed. Connection-specific handshake headers are generated independently on each side;
  the selected subprotocol is carried in `HEAD.protocol`.
- Frames for a stream the receiver does not know are ignored: the stream already ended.
- A `HEAD` the server cannot accept (for example a status outside 100–599) fails only that stream.
- Other malformed frames, `OPEN` from the client, or exceeding a window are protocol errors: the
  connection is closed with `1002` and the client reconnects.
- Stream ids never repeat within a tunnel, even across hibernation: the server reserves them in blocks
  of 1024 in storage.

## Flow control

Only HTTP bodies are flow controlled, because only there can one side be slower than the other for
long. Each stream starts with a 256 KiB window per direction. A sender may have at most the granted
bytes in flight; the receiver grants them back with `WINDOW` once the next hop has accepted them (the
public response stream pulled the chunk, or the local socket flushed it).

A receiver may grant more than it got back, which widens the window. A stream moves at most one
window per round trip, so each receiver widens streams that are held back by their window: the
server response bodies, the client request bodies (both use `GrowingWindow` from
`@hostc/protocol`). After each full window, the receiver doubles the window if that window took no
longer than the fastest so far (plus half) and the next hop (the visitor, or the local socket) had
taken everything that arrived at some point during it. A window that limits the stream takes one
round trip whatever its size, while one wider than the link needs takes longer and only queues data
ahead of other streams. The next hop is judged over the whole window, not when it ends: a wide
window arrives in clumps, and its end often falls inside one, with chunks still queued. Windows grow up to 4 MiB per stream and 16 MiB in total per tunnel on each
side; streams that take over a second per window keep 256 KiB.

WebSocket messages are forwarded whole (up to 1 MiB, larger ones close the socket with `1009`) and
without windows. The client bounds what it holds for them, without any wire format of its own:

- Towards the tunnel, it stops reading a local WebSocket until the messages it has read are written
  to the connection, so a local server that sends too fast is held back by TCP. Nothing is lost.
- Towards the local server, the public side cannot be held back. A stream with over 4 MiB queued on
  a local socket is closed: the visitor gets `1013` and the other streams carry on.

Memory on the server is bounded by `256 streams × 256 KiB` plus the 16 MiB of wider windows in each
direction. That counts HTTP bodies only: Workers WebSockets expose no `bufferedAmount`, so the server cannot see or
bound WebSocket messages on their way to a slow visitor.

## Requests as the local server sees them

The server drops `cf-*`, `cdn-loop` and hop-by-hop headers. The client
then makes the request look local: `Host` becomes the local host, and `Origin`/`Referer` pointing at
the public URL are rewritten to the local origin, so dev servers that validate them (Vite, Next.js)
accept the request. `Location` headers pointing at the local server are rewritten to the public URL.

Response bodies are passed through byte for byte, including compressed ones. `Set-Cookie` loses its
`Domain` attribute, so a tunnel can only set cookies for its own host.
