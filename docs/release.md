# Releasing

| What                         | How it ships                                                 |
| ---------------------------- | ------------------------------------------------------------ |
| tunnel server `hostc-tunnel` | Cloudflare Workers Builds deploys it on every push to `main` |
| website `hostc-web`          | Cloudflare Workers Builds deploys it on every push to `main` |
| CLI `hostc` on npm           | GitHub Actions → "Release CLI" (manual), trusted publishing  |

Users run `npx hostc@latest`, so a published CLI reaches most of them immediately. Every API call
carries `hostc-protocol: <PROTOCOL_VERSION>`; the server answers any other version (including CLIs
from before protocol 5) with `426` and "Run `npx hostc@latest` to upgrade". There is no
multi-version support, by design: hostc is free and may break older CLIs (see the README).

## One-time setup

### Workers Builds (Cloudflare dashboard → Worker → Settings → Build)

Connect the repository `akazwz/hostc`, production branch `main`, and turn off builds for
non-production branches. The Worker name on the dashboard must equal `worker.name` in `cloudflare.config.ts`.

Where things live: `hostc.dev` is the website (`hostc-web`), `hostc.dev/api/*` is the tunnel API
(`hostc-tunnel`; the more specific route wins), `<id>.hostc.app` are the tunnels (`hostc-tunnel`),
and the apex `hostc.app` redirects to `hostc.dev`.

Mail to `abuse@` and `security@hostc.app` is forwarded by Cloudflare Email Routing (`cf email-routing`).
`https://hostc.app/.well-known/security.txt` redirects to the one in `apps/web/public`; renew its `Expires` every year.

| Setting           | `hostc-tunnel`                                                                            | `hostc-web`                                                     |
| ----------------- | ----------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| Root directory    | `apps/server`                                                                             | `apps/web`                                                      |
| Build command     | `pnpm install --frozen-lockfile`                                                          | `pnpm install --frozen-lockfile`                                |
| Deploy command    | `pnpm run deploy`                                                                         | `pnpm run deploy`                                               |
| Build variables   | `NODE_VERSION=22` `PNPM_VERSION=12.30.1` `API_DOMAIN=hostc.dev` `TUNNEL_DOMAIN=hostc.app` | `NODE_VERSION=22` `PNPM_VERSION=12.30.1` `WEB_DOMAIN=hostc.dev` |
| Build watch paths | `apps/server/*`, `packages/protocol/*`, `pnpm-lock.yaml`                                  | `apps/web/*`, `apps/cli/CHANGELOG.md`, `pnpm-lock.yaml`         |

Workers Builds defaults to an older pnpm and does not read `packageManager`, hence `PNPM_VERSION`.
`NODE_VERSION=22` builds on the Node.js major that CI tests; the image's default Node.js can be older
than cf requires. Read and change these settings with the `cf builds workers` commands, for example
`cf builds workers edit <script-tag> --production-settings-environment-variables '{"PNPM_VERSION":{"value":"12.30.1","is_secret":false}}'`
(`cf workers get <name>` prints the script tag `id`).
The TypeScript configurations name each route's zone explicitly (this account has SSL for SaaS, which rejects
inferred zones). The zone defaults to the domain; set `API_ZONE`, `TUNNEL_ZONE` or `WEB_ZONE` when a
domain is a subdomain of its zone.
Build variables exist only during the build; `cloudflare.config.ts` turns them into routes and runtime
vars in production mode. Deploy scripts run `cf deploy --mode production`; build settings live in
`wrangler.config.ts`. The token secret is a runtime secret: set it once with
`pnpm -F @hostc/server exec wrangler secret put TOKEN_SECRET --name hostc-tunnel`
(e.g. `openssl rand -base64 48`). Wrangler requires the explicit name for this command because it
does not read `cloudflare.config.ts`.

### npm trusted publishing

npmjs.com → `hostc` → Settings → Trusted publishing → GitHub Actions: repository `akazwz/hostc`,
workflow `release.yml`. No npm token is stored in GitHub.

## Routine releases

- **Server / website**: merge to `main`. Durable Objects defer code updates by default (up to
  5 minutes while waiting to hibernate), so hibernated tunnels keep their connections across routine
  deploys and active requests get time to finish; tunnels still active past the window reconnect and
  keep their URLs. Roll back from the dashboard (Deployments) or
  `pnpm -F @hostc/server exec wrangler rollback --name hostc-tunnel`, but not past a protocol change (see below).
- **CLI**: bump `version` in `apps/cli/package.json` (and `CHANGELOG.md`), merge, then run
  "Release CLI" with dist-tag `latest`.
  The workflow packs the CLI, installs that tarball in an empty directory, runs the end-to-end
  tests against it and publishes the same file.

## Errors in production

The tunnel server counts each request it could not serve in the Analytics Engine dataset
`hostc_errors`: the error's title and nothing else, so no URL, address or tunnel. To see the last
week:

```sh
pnpm -F @hostc/server exec cf analytics-engine sql query --body "SELECT blob1 AS error,
  SUM(_sample_interval) AS count FROM hostc_errors WHERE timestamp > NOW() - INTERVAL '7' DAY
  GROUP BY error ORDER BY count DESC FORMAT JSON"
```

`Tunnel offline`, `Tunnel busy` come from hostc; `Local server …` mean a user's own server failed.

## Protocol changes

Bump `PROTOCOL_VERSION`, the CLI's `version` and `CHANGELOG.md` in one pull request, merge it (the server deploys),
then run "Release CLI" right away.
Between the two, CLIs see the upgrade prompt; that is expected. Never publish the CLI before the
server is live: a new CLI against an old server fails with confusing errors.

Rolling the server back works only until the new CLI is published. After that the old server would turn away everyone
who runs `npx hostc@latest`, so fix forward. Self-hosters have to update too: say so in the release notes.

## Domains and DNS

Protocol 5 went live on 2026-09-27, replacing the v4 Worker `hostc-server`; 1.x CLIs now get the
upgrade prompt.

- `hostc.dev` and `hostc.app` use DNS-only CNAMEs to preferred Cloudflare hosts, which route
  mainland China (most users) better than the default addresses: `hostc.dev` and `hostc.app` →
  `akazwz.cf.090227.xyz`, `*.hostc.app` → `store.ubi.com`. Cloudflare still applies each zone's
  Worker routes and rules, which match by Host. Self-hosters use proxied records instead
  ([self-hosting.md](./self-hosting.md)).
- A Redirect Rule on `hostc.app` sends the apex to `https://hostc.dev` (301).
- `hostc.app` publishes `v=spf1 -all` and a `p=reject` DMARC record: it never sends mail, and a
  tunnel domain is an obvious target for spoofing.

## npm dist-tags

Moving a dist-tag (`npm dist-tag add`) needs interactive two-factor authentication and is not
covered by trusted publishing. To change what `latest` points to, publish a new version with
"Release CLI" instead. Never tag 2.0.0: it was published without its executable.
