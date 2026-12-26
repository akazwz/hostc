# 自部署

[English](./self-hosting.md)

1. 克隆这个仓库并运行 `pnpm install`。
2. 把域名加到 Cloudflare：一个给 API，一个给隧道，例如 `example.com` 和 `example.app`。
   两者也可以是同一个域名，但隧道单独用一个域名，可以让隧道的 cookie 和滥用举报不牵连主站。
   加两条开启代理的 DNS 记录，都指向 `192.0.2.1`：API 域名本身（`example.com`，已有记录就不用加），
   以及隧道域名的通配符（`*`）；Cloudflare 的 Universal SSL
   会覆盖 `*.example.app`。
3. 设置一次 token 密钥：`pnpm -F @hostc/server exec wrangler secret put TOKEN_SECRET --name hostc-tunnel`
   （至少 32 字节随机值，例如 `openssl rand -base64 48`）。
4. 部署：

   ```sh
   API_DOMAIN=example.com TUNNEL_DOMAIN=example.app pnpm deploy:server
   ```

5. 使用：`npx hostc@latest 3000 --server https://example.com`，或者用
   `HOSTC_DEFAULT_SERVER=https://example.com pnpm build` 构建自己的 CLI。

## 更新

客户端和服务端的协议版本必须一致，而 `npx hostc@latest` 用的总是最新版协议。当[发布说明](https://github.com/akazwz/hostc/releases)
提到协议有变化时，拉取代码并重新部署。在那之前，请使用与你的服务端配套的 CLI：协议 6 对应 `npx hostc@2.3.0`。

## 自定义限额

所有隧道限额与创建频率限制都统一定义在 `apps/server/src/limits.ts`。自部署时无需改源码，部署时传入
`TUNNEL_LIMITS`（JSON 字符串，设为 `null` 即关闭该项限制）即可局部覆盖：

```sh
TUNNEL_LIMITS='{"maxDurationMs":null,"maxRequests":null,"maxTotalFrames":null}' \
API_DOMAIN=example.com TUNNEL_DOMAIN=example.app pnpm deploy:server
```

没写到的限制保持默认值。每次部署都要带上这个变量，不带的话所有限制都会恢复默认。
