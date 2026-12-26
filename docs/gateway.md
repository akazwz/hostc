# Several protocol versions at once

A rainbow deployment: every protocol version is a Worker of its own, and an old one stays live for a while next to
the new one. A client keeps working after the next version is out, and no server has code for an older version.
hostc.dev has had the gateway since 2026-12-26, so far with protocol 7 alone.

```
                              ┌─ service binding ─▶ hostc-tunnel     (protocol 7) ─▶ its Durable Objects
client, visitor ─▶ hostc-gateway
                              └─ service binding ─▶ hostc-tunnel-v8  (protocol 8) ─▶ its Durable Objects
```

`apps/gateway` owns the routes and picks the version:

| Request                         | Decided by                                                      |
| ------------------------------- | --------------------------------------------------------------- |
| tunnel API, from a client       | the `hostc-protocol` header                                     |
| `<id>.<TUNNEL_DOMAIN>`, visitor | the tunnel id: 16 characters are protocol 7                     |
| anything else                   | the newest version, which also tells unknown clients to upgrade |

It calls `fetch()` on the server's Worker and not a method of its Durable Object. A WebSocket upgrade needs `fetch()`,
and HTTP is all that a frozen server and the gateway have to agree on. Inside a server, the Worker still calls its
Durable Object by RPC (`init`).

Self-hosted servers need no gateway: `apps/server` works alone.

## Tunnel ids

A visitor brings nothing but the host, so the id itself names the version and nothing has to be looked up. Protocol 7
has 16 random characters. From protocol 8 on there are 17, and the first one is the version:

| Protocol | First character                 |
| -------- | ------------------------------- |
| 8, 9     | `8`, `9`                        |
| 10 to 33 | `a` to `z`, without `l` and `o` |
| 34       | `8` again, and so on            |

A character may be used again once the version that had it is gone. The server makes the id and signs all of it, the
first character included. Names that users choose would not fit in here and would need a lookup.

## Adding a version

The binding finds a server by the name of its Worker. A Worker keeps its name for good: under another name it would be
a new one, without the Durable Objects of the tunnels in use. `main` only has the code of the newest version.

1. Tag `main` as `protocol-<old>`, and disconnect the old Worker from Workers Builds. It keeps running as it is.
   Left connected, the next merge would deploy the new version over it.
2. In one pull request, bump the protocol and give the server a new Worker name, `hostc-tunnel-v<new>`. Its tunnel
   ids start with the character of the version. Deploy it with `NO_ROUTES=1`,
   set its `TOKEN_SECRET` and connect it to Workers Builds. Nothing reaches it yet.
3. In a second pull request, add it to `VERSIONS` in `apps/gateway/src/index.ts` and to the bindings. Not in the first
   one: both Workers would deploy at the same time, and the gateway needs the server to exist.
4. Try the new CLI against production before it is published. Old clients still get the old version.
5. Publish the CLI.

## Removing a version

A frozen version gets no fixes. It goes 7 days after the CLI with its successor was published: `npx hostc@latest` is
the new one at the next start, and a free tunnel lasts 12 hours at most. Once there is a public SDK, which people pin
in their projects, that becomes 90 days. Remove it earlier when nobody uses it, or at once when it has a serious hole
or is abused. The gateway counts created and connected tunnels per version:

```sh
pnpm -F @hostc/server exec cf analytics-engine sql query --body "SELECT blob1 AS protocol, blob2 AS action,
  SUM(_sample_interval) AS count FROM hostc_protocols WHERE timestamp > NOW() - INTERVAL '7' DAY
  GROUP BY protocol, action FORMAT JSON"
```

Remove it from the gateway first, then delete the Worker. Its clients get `426` from then on.

## Putting the gateway in front of a running server

`cf deploy` refuses routes of another Worker, and removing them first would take hostc down. So:

1. Deploy the gateway without routes: `NO_ROUTES=1 API_DOMAIN=… TUNNEL_DOMAIN=… pnpm deploy:gateway`.
2. Set the build variable `NO_ROUTES=1` for `hostc-tunnel`. Its deploys then leave the routes alone.
3. Point both routes at the gateway, in place: `PUT /zones/<zone>/workers/routes/<route>` with the same `pattern` and
   `"script": "hostc-gateway"`. To go back, do the same with `hostc-tunnel`.
4. Connect `hostc-gateway` to Workers Builds, without `NO_ROUTES`.

`cf` has no command for step 3, so it takes a call to the API. After it, both Workers answer for a few seconds, which is
harmless as long as the gateway knows only that one server.

## Measured on Cloudflare

When hostc.dev moved, from one place in the United States:

- Moving the routes: none of 340 requests failed, and a tunnel and a WebSocket that were open stayed open.
- Deploying the gateway twice: open tunnels, WebSockets and a streaming response carried on.
- The extra Worker costs about 1 ms per request (at most 3 ms in 100).
- The visitor's address and country reach the server unchanged. When a visitor leaves early, the local server is told.
