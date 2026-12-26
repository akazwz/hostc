<div align="center">
  <img src="./apps/web/public/favicon.svg" alt="hostc logo" width="80" height="80" />
  <h1>hostc</h1>
  <p><strong>Localhost, anywhere.</strong></p>
  <p>One command gives your dev server a public HTTPS URL. WebSockets and hot reload included.<br />Free, open source, no account.</p>
  <p>
    <a href="https://www.npmjs.com/package/hostc"><img src="https://img.shields.io/npm/v/hostc?color=ea580c&label=npm" alt="npm version" /></a>
    <a href="./LICENSE"><img src="https://img.shields.io/github/license/akazwz/hostc?color=52525b" alt="Apache-2.0 license" /></a>
    <a href="https://github.com/akazwz/hostc/stargazers"><img src="https://img.shields.io/github/stars/akazwz/hostc?style=flat&color=52525b" alt="GitHub stars" /></a>
  </p>
  <p><a href="https://hostc.dev">hostc.dev</a> · <a href="./README.zh-CN.md">简体中文</a></p>
</div>

<p align="center">
  <img src="./docs/images/demo.webp" alt="hostc gives a local site a public URL. A phone opens it, a line of code changes, and the page on the phone updates by itself." width="820" />
</p>

## Quick start

Start your app, then point hostc at its port:

```sh
npx hostc@latest 3000
```

Open the URL on any device. Every request shows up in your terminal as it arrives. Needs Node.js
22.13 or later.

**The URL is public:** anyone who has it reaches your server, so only expose what you mean to share.

## Why hostc

- **Nothing to set up.** No sign-up, no auth token, no binary to download. If you have Node.js,
  you have hostc.
- **Visitors see your app.** No warning page to click through before they reach it.
- **Hot reload works.** WebSockets pass straight through, so Vite, Next.js and friends update
  every open device the moment you save. Server-Sent Events stream as they are produced.
- **Dev servers accept it as is.** Requests arrive addressed to localhost and redirects point back
  to the public URL, so there is no allowed-hosts setting to change.
- **The link survives.** After a network drop or a server restart, hostc reconnects on its own and
  the URL stays the same, as long as it gets back within 10 minutes.

## How it compares

|                                                                             | Install           | Account  | URL                       | What visitors see    |
| --------------------------------------------------------------------------- | ----------------- | -------- | ------------------------- | -------------------- |
| **hostc**                                                                   | Node.js only      | None     | Random, kept on reconnect | Your app             |
| [ngrok](https://hostc.dev/alternatives/ngrok), free plan                    | ngrok agent       | Required | One fixed dev domain      | A warning page first |
| [Cloudflare Quick Tunnel](https://hostc.dev/alternatives/cloudflare-tunnel) | `cloudflared`     | None     | Random                    | Your app             |
| [frp](https://hostc.dev/alternatives/frp)                                   | Client and server | None     | Your own server           | Your app             |

hostc is for sharing a dev server for a while. For production, a fixed hostname, TCP or access control, one of the
others fits better. [More comparisons, with sources](https://hostc.dev/alternatives), last checked in November 2026.

## Use it to

- share something you built with an AI coding tool before you deploy it anywhere,
- show work in progress to a teammate or a client,
- test webhooks from Stripe, GitHub or Slack against the code on your machine,
- try your site on a real phone, with hot reload (`--qr` prints a QR code to scan),
- let a coding agent share what it built. Point the agent at
  [hostc.dev/llms.txt](https://hostc.dev/llms.txt) and it knows how to run hostc and read the URL.

## Usage

```text
hostc <target> [options]

  3000                     http://localhost:3000
  127.0.0.1:8080           http://127.0.0.1:8080
  https://localhost:5173   any http(s) origin

  --server <url>   tunnel server (env HOSTC_SERVER)
  --qr             print a QR code of the public URL
  -h, --help       show this help
  -v, --version    show the version
```

Press Ctrl+C to stop; the URL is released immediately. Restarting hostc gives a new URL.

### Always run `@latest`

Server updates can be incompatible with older CLIs, so run `npx hostc@latest` to always get the
matching version. Don't install hostc globally (`npm i -g hostc`) or add it to a project: an installed
copy stays on its version, and an outdated CLI stops at startup and tells you to upgrade.

## Limits

A tunnel lasts up to 12 hours or 100,000 requests. There is no limit on tunnels per month or on HTTP traffic.

<details>
<summary>All limits</summary>

- 128 requests and WebSockets at once per tunnel, 16 of them WebSockets. Up to 256 more requests wait for a free
  place; beyond that, they get `503`.
- A tunnel lasts up to 12 hours, 100,000 requests, or 50,000 WebSocket messages or 1 GiB over WebSockets. hostc then
  says so and exits; start it again for a new URL. There is no limit on tunnels per month or on HTTP traffic.
- WebSocket messages up to 1 MiB. A stream also closes if your local server stops reading and over
  4 MiB is waiting for it.
- Your local server has 2 minutes to start responding once it has the whole request.

</details>

## Troubleshooting

<details>
<summary>What the error pages mean</summary>

What visitors see when a request can't reach your app:

| Error                                       | Meaning                                              | What to do                                         |
| ------------------------------------------- | ---------------------------------------------------- | -------------------------------------------------- |
| `404` Tunnel not found                      | The tunnel was stopped or has expired                | Run hostc again for a new URL                      |
| `502` Tunnel offline                        | hostc isn't connected, usually while it reconnects   | Try again in a moment; check that hostc is running |
| `502` Local server unavailable              | The tunnel is up but your local server didn't answer | Check that it's running on the port you gave hostc |
| `502` Local server sent an invalid response | It answered with something that isn't valid HTTP     | Look at the reason hostc prints for that request   |
| `429` Tunnel limit reached                  | The tunnel used up one of its [limits](#limits)      | Run hostc again for a new URL                      |
| `429` Too many WebSockets                   | 16 are open already                                  | Close some of the pages                            |
| `503` Tunnel busy                           | Too many requests at once                            | Try again in a moment                              |
| `504` Local server timed out                | No response started within 2 minutes                 | Check what your local server is stuck on           |

hostc is open source, so you can also [host it yourself](#self-hosting) and use `--server`.

</details>

## How it works

```
browser ──▶ Worker ──▶ Durable Object (one per tunnel) ◀── WebSocket ── hostc ──▶ localhost
```

hostc opens a single outgoing WebSocket, so nothing on your machine has to be reachable from the
internet. Each public request or WebSocket becomes a stream on that connection, with flow control
for bodies. Idle tunnels sleep on the server, which is what keeps hostc free. The wire format is in
[docs/protocol.md](./docs/protocol.md).

## Self-hosting

The server is a Cloudflare Worker you can run on your own domain, then point the CLI at it with
`--server`. See [docs/self-hosting.md](./docs/self-hosting.md).

## Contributing

Issues and pull requests are welcome. See [CONTRIBUTING.md](./CONTRIBUTING.md).

If hostc saved you some time, [a star](https://github.com/akazwz/hostc) helps other developers find it.

## License

[Apache-2.0](./LICENSE)
