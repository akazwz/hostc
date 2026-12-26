<div align="center">
  <img src="./apps/web/public/favicon.svg" alt="hostc logo" width="80" height="80" />
  <h1>hostc</h1>
  <p><strong>localhost，随处可达。</strong></p>
  <p>一条命令，把你电脑上正在开发的网站变成公网 HTTPS 链接，改完代码页面自动更新。<br />免费、开源、不用注册。</p>
  <p>
    <a href="https://www.npmjs.com/package/hostc"><img src="https://img.shields.io/npm/v/hostc?color=ea580c&label=npm" alt="npm version" /></a>
    <a href="./LICENSE"><img src="https://img.shields.io/github/license/akazwz/hostc?color=52525b" alt="Apache-2.0 license" /></a>
    <a href="https://github.com/akazwz/hostc/stargazers"><img src="https://img.shields.io/github/stars/akazwz/hostc?style=flat&color=52525b" alt="GitHub stars" /></a>
  </p>
  <p><a href="https://hostc.dev">hostc.dev</a> · <a href="./README.md">English</a></p>
</div>

<p align="center">
  <img src="./docs/images/demo.webp" alt="hostc 给本地网站一个公网链接。手机打开后，改一行代码，手机上的页面自动更新。" width="820" />
</p>

## 快速开始

先启动你的应用，再让 hostc 指向它的端口：

```sh
npx hostc@latest 3000
```

在任何设备上打开这个地址即可。每个请求到达时，终端里都会打印一行。需要 Node.js 22.13 或更高版本。

**这个地址是公开的：** 拿到它的人都能访问你的本地服务，只分享你打算公开的东西。

## 为什么用 hostc

- **什么都不用配。** 不用注册，不用 token，不用下载二进制。装了 Node.js 就能用。
- **访客直接看到你的应用。** 前面没有需要点击才能继续的警告页。
- **热更新能用。** WebSocket 直接透传，Vite、Next.js 等开发服务器一保存，所有打开的设备都会跟着更新。
  Server-Sent Events 也是边产生边送达。
- **开发服务器不用改配置。** 请求到达时的地址就是 localhost，指向 localhost 的跳转也会改写回公网地址，
  不需要去改 allowed hosts 之类的设置。
- **链接不会失效。** 断网或服务端重启后，hostc 会自己重连，只要在 10 分钟内连回来，URL 就不变。

## 和其他工具对比

|                                                                                | 安装           | 账号   | 地址               | 访客看到什么 |
| ------------------------------------------------------------------------------ | -------------- | ------ | ------------------ | ------------ |
| **hostc**                                                                      | 只需 Node.js   | 不需要 | 随机，重连时不变   | 你的应用     |
| [ngrok](https://hostc.dev/zh/alternatives/ngrok) 免费版                        | ngrok agent    | 需要   | 一个固定的开发域名 | 先看到警告页 |
| [Cloudflare Quick Tunnel](https://hostc.dev/zh/alternatives/cloudflare-tunnel) | `cloudflared`  | 不需要 | 随机               | 你的应用     |
| [frp](https://hostc.dev/zh/alternatives/frp)                                   | 客户端和服务端 | 不需要 | 你自己的服务器     | 你的应用     |

hostc 适合临时分享开发服务器。要用于生产环境，或者需要固定域名、TCP、访问控制，其他几个更合适。
[更多对比和资料来源](https://hostc.dev/zh/alternatives)，2026 年 11 月核对。

## 适合用来

- 用 AI 写了个东西，还没部署就想先分享给别人看；
- 把开发中的页面给同事或客户看；
- 用本机正在跑的代码测试 Stripe、GitHub、Slack 的 webhook；
- 在真机上调试你的网站，热更新照样生效（`--qr` 会打印二维码，扫一下就能打开）；
- 让 AI 编程助手分享它做好的东西。把 [hostc.dev/llms.txt](https://hostc.dev/llms.txt) 发给它，
  它就知道怎么运行 hostc、怎么读取地址。

## 用法

```text
hostc <target> [options]

  3000                     http://localhost:3000
  127.0.0.1:8080           http://127.0.0.1:8080
  https://localhost:5173   任意 http(s) 地址

  --server <url>   隧道服务器（环境变量 HOSTC_SERVER）
  --qr             打印公网地址的二维码
  -h, --help       显示帮助
  -v, --version    显示版本
```

按 Ctrl+C 停止，URL 会立即释放。重新启动 hostc 会得到一个新的 URL。

### 始终使用 `@latest`

服务端更新可能与旧版 CLI 不兼容，所以请用 `npx hostc@latest` 运行，拿到的永远是配套的版本。不要全局安装
（`npm i -g hostc`），也不要加进项目依赖：装好的那一份会停在当时的版本，旧版启动时会停下并提示你升级。

## 限制

每个隧道最长 12 小时，最多 100,000 个请求。每月能开多少隧道、HTTP 流量多少都没有限制。

<details>
<summary>全部限制</summary>

- 每个隧道最多同时处理 128 个请求和 WebSocket，其中 WebSocket 最多 16 个。多出的请求最多 256 个排队等待空位，再多的返回 `503`。
- 每个隧道最长 12 小时，最多 100,000 个请求，WebSocket 最多 50,000 条消息或 1 GiB。用完后 hostc 会说明原因并退出，
  重新运行就有新的 URL。每月能开多少隧道、HTTP 流量多少都没有限制。
- WebSocket 单条消息最大 1 MiB。如果本地服务不再读取，积压超过 4 MiB 时这条连接也会被关闭。
- 本地服务收完整个请求后，需要在 2 分钟内开始响应。

</details>

## 常见问题

<details>
<summary>错误页面是什么意思</summary>

请求到不了你的应用时，访客会看到这些错误：

| 错误                                        | 含义                          | 怎么办                          |
| ------------------------------------------- | ----------------------------- | ------------------------------- |
| `404` Tunnel not found                      | 隧道已停止或已过期            | 重新运行 hostc，换一个新 URL    |
| `502` Tunnel offline                        | hostc 没连上，通常是正在重连  | 稍后再试；确认 hostc 还在运行   |
| `502` Local server unavailable              | 隧道正常，但本地服务没有响应  | 确认它运行在你给 hostc 的端口上 |
| `502` Local server sent an invalid response | 本地服务返回的不是合法的 HTTP | 看 hostc 为这个请求打印的原因   |
| `429` Tunnel limit reached                  | 隧道用完了某项[限制](#限制)   | 重新运行 hostc，换一个新 URL    |
| `429` Too many WebSockets                   | 已经开了 16 个 WebSocket      | 关掉一些页面                    |
| `503` Tunnel busy                           | 同时进来的请求太多            | 稍后再试                        |
| `504` Local server timed out                | 2 分钟内没有开始响应          | 查一下本地服务卡在哪里          |

hostc 是开源的，你也可以[自己部署](#自部署)，并使用 `--server`。

</details>

## 工作原理

```
浏览器 ──▶ Worker ──▶ Durable Object（每个隧道一个）◀── WebSocket ── hostc ──▶ localhost
```

hostc 只向外建立一条 WebSocket 连接，所以你的电脑不需要能从公网访问。每个公网请求或 WebSocket
都是这条连接上的一个 stream，请求体和响应体带流控。空闲的隧道会在服务端休眠，这也是 hostc 能免费的原因。
协议细节见 [docs/protocol.md](./docs/protocol.md)。

## 自部署

服务端是一个 Cloudflare Worker，你可以部署到自己的域名上，再用 `--server` 让 CLI 指向它。
详见 [docs/self-hosting.zh-CN.md](./docs/self-hosting.zh-CN.md)。

## 参与开发

欢迎提 Issue 和 Pull Request，详见 [CONTRIBUTING.zh-CN.md](./CONTRIBUTING.zh-CN.md)。

如果 hostc 帮你省了时间，欢迎[点个 Star](https://github.com/akazwz/hostc)，让更多开发者发现它。

## License

[Apache-2.0](./LICENSE)
