# hostc

A tunnel that gives a local HTTP/WebSocket server a public URL. pnpm monorepo, Node.js 22.23+.

| Path                | Package           | What                                                                               |
| ------------------- | ----------------- | ---------------------------------------------------------------------------------- |
| `proto`             |                   | the messages between client and server, in Protocol Buffers                        |
| `packages/protocol` | `@hostc/protocol` | their TypeScript (`src/gen`), constants. Platform neutral: no Node or Workers APIs |
| `packages/client`   | `@hostc/client`   | Node.js client (internal for now; a public SDK will follow)                        |
| `apps/server`       | `@hostc/server`   | Cloudflare Worker + Durable Object `Tunnel`                                        |
| `apps/gateway`      | `@hostc/gateway`  | Worker in front of the servers, one per protocol version (`docs/gateway.md`)       |
| `apps/cli`          | `hostc`           | the published CLI, bundled with tsdown                                             |
| `apps/web`          | `web`             | hostc.dev: prerendered pages and llms.txt                                          |

`proto/hostc/v7/frame.proto` and `docs/protocol.md` are the specification, for any server and client. After a change to
the proto file run `pnpm gen` and commit what it writes. On an incompatible change bump `PROTOCOL_VERSION` and the
package in `proto/` together; there is no backward compatibility.
`docs/release.md` describes deploying and publishing, `docs/gateway.md` running several protocol versions at once, `docs/self-hosting.md` running your own server.

## How changes ship

hostc is live: `hostc.dev` (site and API) and `*.hostc.app` (tunnels), used every day.

- Work on a branch and open a pull request; CI runs on pull requests and on `main`. `main` takes no direct
  pushes, and a pull request merges only when CI has passed.
- Merging to `main` deploys to production: Workers Builds redeploys `hostc-tunnel` when
  `apps/server`, `packages/protocol` or the lockfile change, `hostc-gateway` when `apps/gateway` or the latter two do,
  and `hostc-web` when `apps/web` or `apps/cli/CHANGELOG.md` does.
- The CLI ships by hand: bump `version` and `CHANGELOG.md` in `apps/cli`, merge, run "Release CLI"
  with dist-tag `latest`, then create the GitHub release `v<version>`.
- Users run `npx hostc@latest`; never suggest installing hostc globally or as a dependency.
- Don't deprecate the old `@hostc/client` 1.3.0 on npm.
- Change Cloudflare settings (Workers Builds variables, triggers, …) yourself with the `cf` CLI;
  `cf cli search "<task>"` finds the command. Don't hand dashboard steps to the user.

## Commands (repository root)

| Command                 | What                                                          |
| ----------------------- | ------------------------------------------------------------- |
| `pnpm dev`              | tunnel server on http://localhost:8787 (`cf dev`)             |
| `pnpm build`            | build the CLI to `apps/cli/dist/hostc.mjs`                    |
| `pnpm check`            | `fmt:check`, `lint:design`, `typecheck`, `lint`, `test`       |
| `pnpm test:e2e`         | real `cf dev` + built CLI + local origin                      |
| `pnpm test:e2e:gateway` | the same, through `apps/gateway`                              |
| `pnpm fmt`              | format with oxfmt                                             |
| `pnpm lint`             | lint with oxlint (`oxlint.config.ts`), with type information  |
| `pnpm lint:design`      | fail on a design value written outside the site's tokens      |
| `pnpm deploy:server`    | deploy the tunnel server; needs `API_DOMAIN`, `TUNNEL_DOMAIN` |
| `pnpm deploy:web`       | deploy hostc.dev; needs `WEB_DOMAIN`                          |

Server tests run inside workerd via `@cloudflare/vitest-plugin`; `evictDurableObject(stub)`
simulates hibernation.

## Rules

- Internal packages export TypeScript source (`exports: ./src/index.ts`) and use `.ts` import
  extensions; there is no build step except the CLI bundle.
- The Durable Object must stay hibernation-safe: anything a WebSocket needs after waking goes into
  its attachment or tags. Only in-flight HTTP requests may live purely in memory.
- Domains and deployment settings come from environment variables, never hardcoded.
  `cloudflare.config.ts` defines Workers and bindings; `wrangler.config.ts` defines build settings.
  Deploy scripts use `cf deploy --mode production`; other modes use local defaults.
  Local development uses `cf dev`, with Wrangler as the underlying build tool.
- `TOKEN_SECRET` is a Worker secret; locally it comes from `apps/server/.env` (not committed).
- Before using a library or platform API, read its docs, type definitions or source in
  `node_modules`, including defaults of options you do not set. Cloudflare APIs change often.
- Every mechanism must prevent a concrete failure. Do not add ones that do not.
- Idle tunnels must stay asleep: every wake, request and `setAlarm` of a Durable Object is billed.
  No timer may outlive the request that set it, and alarms stay rare (one per 10 minutes while
  connected).

## Lessons

- pnpm 12 refuses packages published less than a day ago (`minimumReleaseAge`). Keep that policy;
  when a brand-new release is rejected, depend on the previous version instead. Build scripts are
  allowed per package with `allowBuilds` in `pnpm-workspace.yaml` (`onlyBuiltDependencies` is gone).
- `pnpm lint` reads types, and the Worker's are generated by `pnpm typecheck`: in a fresh checkout run that
  first, as `pnpm check` does.
- Internal workspace packages need a `version` field, or `pnpm publish` of the CLI cannot replace
  their `workspace:*` ranges.
- `pnpm deploy` is a built-in pnpm command; package scripts named `deploy` must be run with
  `pnpm run deploy` (the root `deploy:*` scripts do this).
- With compatibility dates after 2026-03, WebSocket `binaryType` defaults to `"blob"`; set
  `"arraybuffer"` on sockets you read binary data from (hibernation handlers still get `ArrayBuffer`).
- Hibernatable sockets are left in `CLOSING` in `webSocketClose`; call `ws.close()` there to finish
  the handshake.
- `@cloudflare/vitest-pool-workers` is superseded by `@cloudflare/vitest-plugin`.
- `cf deploy` refuses a route that belongs to another Worker, and leaves routes alone that the config no longer
  names. To move one without downtime, change its `script` in place with the API (`docs/gateway.md`).
- Two `cf dev` started at the same moment pick the same debugger port, and one exits. Start them one by one.
- `cf dev` accepts only `--mode`, `--host` and `--port`; pass the rest through the environment.
  `--host` is not the listen address: it changes the host the Worker sees and drops the port from
  `request.url`, which breaks `connectUrl`. Local state goes to `.wrangler` beside the config. Wrangler stays installed as the
  bundler `cf` delegates to, and for `secret put`, which `cf` cannot do yet.
- `prepublishOnly` does not run for `pnpm pack` or for `npm publish <tarball>`, which the release
  workflow uses; the CLI builds in `prepack`. hostc 2.0.0 went out without `dist/` because of it.
- `setWebSocketAutoResponse` answers on every WebSocket of the object, visitors' included, so the
  heartbeat is `hostc:ping`/`hostc:pong`: a plain `ping` from an app would never reach it.
- Moving an npm dist-tag needs interactive 2FA, which trusted publishing does not cover; publish a
  new version instead. Never tag 2.0.0.
