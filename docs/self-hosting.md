# Self-hosting

[简体中文](./self-hosting.zh-CN.md)

1. Clone this repository and run `pnpm install`.
2. Add your domains to Cloudflare: one for the API and one for tunnels, for example `example.com`
   and `example.app`. They can be the same domain, but a separate tunnel domain keeps tunnel cookies
   and abuse reports away from your main site. Add two proxied DNS records to `192.0.2.1`: the API
   domain itself (`example.com`), unless it already has one, and a wildcard on the tunnel domain (`*`); Cloudflare's Universal SSL covers `*.example.app`.
3. Set the token secret once: `pnpm -F @hostc/server exec wrangler secret put TOKEN_SECRET --name hostc-tunnel`
   (at least 32 random bytes, e.g. `openssl rand -base64 48`).
4. Deploy:

   ```sh
   API_DOMAIN=example.com TUNNEL_DOMAIN=example.app pnpm deploy:server
   ```

5. Use it: `npx hostc@latest 3000 --server https://example.com`, or build the CLI with
   `HOSTC_DEFAULT_SERVER=https://example.com pnpm build`.

## Updating

Client and server must speak the same version of the protocol, and `npx hostc@latest` always speaks the newest. When a
[release](https://github.com/akazwz/hostc/releases) says that the protocol changed, pull and deploy again. Until then,
use the CLI that fits your server: `npx hostc@2.3.0` for protocol 6.

## Customizing limits

All tunnel and creation rate limits live in `apps/server/src/limits.ts`. For self-hosted deployments,
you can override or disable any per-tunnel limit via the `TUNNEL_LIMITS` JSON environment variable at
deploy time without modifying source code (use `null` to disable a limit):

```sh
TUNNEL_LIMITS='{"maxDurationMs":null,"maxRequests":null,"maxTotalFrames":null}' \
API_DOMAIN=example.com TUNNEL_DOMAIN=example.app pnpm deploy:server
```

Limits you leave out keep their defaults. Pass the variable on every deploy: without it, all limits are back.
