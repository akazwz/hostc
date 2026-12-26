# hostc protocol (version 7)

What the client (`@hostc/client`, used by the CLI) and a tunnel server say to each other. Any server that follows
this page works with the CLI: `npx hostc@latest 3000 --server https://example.com`.

- **[`proto/hostc/v7/frame.proto`](../proto/hostc/v7/frame.proto)** describes every message on the connection. Start there.
- This page has the rest: how a tunnel is created, how long it lives and what a server owes to visitors.
- The last section is about hostc's own server on Cloudflare. Another server can do those things its own way.

`pnpm gen` writes the TypeScript for the proto file with [Buf](https://buf.build). Constants are in
`packages/protocol/src/constants.ts`.

## Tunnel API

All API calls carry `hostc-protocol: 7`. A mismatch returns `426` with a message telling the user to upgrade; there is
no fallback to older versions. Clients should name themselves and their version in `User-Agent`, as the CLI does with
`hostc/<version>`.

| Request                                  | Result                                                        |
| ---------------------------------------- | ------------------------------------------------------------- |
| `POST /api/tunnels`                      | `201 { id, url, connectUrl, token }`, `429` when rate limited |
| `GET /api/tunnels/:id/connect` (upgrade) | `101`; `401` bad token; `404` tunnel expired                  |
| `GET /api/health`                        | `200 { ok: true }`                                            |

- The client connects to `connectUrl` as it is, with `Authorization: Bearer <token>`. What the id and the token look
  like is up to the server. The client keeps them in memory only, so restarting the CLI creates a new tunnel.
- Errors are JSON, `{ "error": "…" }`, and the CLI shows the text.
- The connection doesn't use `permessage-deflate`.

## Tunnel lifetime

| Event                                 | Effect                                                             |
| ------------------------------------- | ------------------------------------------------------------------ |
| created                               | must connect within 2 minutes                                      |
| client connects                       | replaces any previous connection (closed with `4001`)              |
| connection drops (network, deploy, …) | tunnel waits 10 minutes; reconnecting keeps the URL                |
| client closes with `4000`             | tunnel is released immediately                                     |
| server closes with `4002`             | tunnel reached a usage or lifetime limit; the client stops         |
| grace period passes                   | URL and token stop working; the client gets `404`, creates another |

When the connection drops, all streams end: in-flight requests fail with `502` and public WebSockets close with `1001`.
Streams never survive a reconnect, so stream ids may start again from 1.

## Heartbeat

The client sends the text message `hostc:ping` every 15 s and the server answers `hostc:pong`. The client reconnects if
nothing arrives within 10 s of a ping, plus the time a slow link needs for what was sent before it (up to 45 s in all). Any message counts, not only the pong: behind a wide upload window the pong can
wait seconds for the data ahead of it when the link slows down. The server treats a client whose last ping is older
than 45 s as gone. These two are the only text messages; everything else is a binary `Packet` of frames.

## Errors on the connection

- A binary message that is not a valid `Packet` or is too large, an empty `data`, a window over 4 MiB, any text but the heartbeat, a kind that doesn't fit its
  stream (`text` on an HTTP request), `open` from the client, or data beyond the window: the connection is closed with `1002` and the client reconnects.
- A `head` that can't be passed on, such as status 600 or a header name with a space, fails only its stream.
- A frame for a stream that has ended, or of a kind the receiver doesn't know, is ignored. New fields, and
  kinds that may get lost, can therefore be added without a new version.

## Flow control

Only HTTP bodies are flow controlled, because only there can one side be slower than the other for long. The rules are
at `Window` in the proto file. A receiver may grant more than it got back, which widens the window. How it decides is
its own matter, and it may hold small grants back to send one for several chunks, as long as the sender keeps room for
a chunk of 64 KiB. This is how both sides of hostc do it (`GrowingWindow` in `@hostc/protocol`):

A stream moves at most one window per round trip, so each receiver widens streams that are held back by their window.
After each full window, it doubles the window if that window took no longer than the fastest so far (plus half) and the
next hop (the visitor, or the local socket) had taken everything that arrived at some point during it. A window that
limits the stream takes one round trip whatever its size, while one wider than the link needs takes longer and only
queues data ahead of other streams. The next hop is judged over the whole window, not when it ends: a wide window
arrives in clumps, and its end often falls inside one, with chunks still queued. Windows grow up to 4 MiB per stream
and 16 MiB in total per tunnel on each side; streams that take over a second per window keep 256 KiB.

WebSocket messages have no window. Each side bounds what it holds for them by itself:

- The client stops reading a local WebSocket until the messages it has read are written to the connection, so a local
  server that sends too fast is held back by TCP. Nothing is lost.
- A visitor can't be held back. A stream with over 4 MiB queued on a local socket is closed: the visitor gets `1013`
  and the other streams carry on.
- A server that can see how much is queued for a slow visitor should do the same.

## Packets

A packet holds one or more frames, so that things said at the same moment cost one message. The client puts the head,
body and end of a small response in one packet: that is one message on the server instead of three, and Cloudflare bills
by the message. It sends a packet as soon as it has handled the local events at hand, or when it holds 256 KiB. Frames
are never delayed to fill one. A server may do the same, or send every frame by itself.

## Requests as the local server sees them

The server drops hop-by-hop headers, `Host` and the headers of its own hosting, and leaves out the headers a WebSocket
handshake makes for itself (`Sec-WebSocket-*`). It should tell the local server about the visitor with
`X-Forwarded-For` and `X-Forwarded-Proto`, in place of any the visitor sent. The client then makes the request look local: `Host` becomes the local host,
and `Origin`/`Referer` pointing at the public URL are rewritten to the local origin, so dev servers that validate them
(Vite, Next.js) accept the request. `Location` headers pointing at the local server are rewritten to the public URL.

The local server has 2 minutes to start its answer, counted from the last 64 KiB of the request body or its end. A request body without a
`Content-Length` must reach the local server as `Transfer-Encoding: chunked`, whatever the method: unframed, it would be
read as the next request on that connection.

Response bodies are passed through byte for byte, including compressed ones. A `Content-Length` of the local server is kept,
so the visitor sees how far a download is. `Set-Cookie` loses its `Domain` attribute,
so a tunnel can only set cookies for its own host. The headers of a successful WebSocket handshake are forwarded too.
A visitor's `Sec-WebSocket-Protocol` must list unique tokens; a malformed one gets `400` and never reaches the client.

## The server on Cloudflare

```
visitor ──HTTPS/WSS──▶ Worker ──▶ Durable Object "Tunnel" ◀──one WebSocket── hostc client ──▶ local server
```

- A tunnel is one Durable Object and one public URL, `https://<id>.<TUNNEL_DOMAIN>`. The token is
  `HMAC-SHA256(TOKEN_SECRET, "connect:<id>")`.
- What is needed to route WebSocket traffic lives in socket attachments and tags, so the object hibernates whenever no
  HTTP request is in flight, including while public WebSockets stay open.
- The runtime answers `hostc:ping` without waking the object. It does so on every WebSocket of the object, public ones
  included, so a visitor's message that is exactly `hostc:ping` never reaches the local server. That is why the
  heartbeat is not a plain `ping`, which many apps send themselves.
- The id of a stream is the number of requests the tunnel has had. That count is kept in the attachment of the client's
  socket, so it survives hibernation without a write to storage.
- The runtime reads and writes header values as UTF-8, so a value in another encoding is damaged here.
- Memory is bounded by `256 streams × 256 KiB` plus the 16 MiB of wider windows in each direction. That counts HTTP
  bodies only: Workers WebSockets expose no `bufferedAmount`, so the server can't see or bound WebSocket messages on
  their way to a slow visitor.
