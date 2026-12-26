import { once } from "node:events";
import type { AddressInfo } from "node:net";

import { encodeFrame, PING } from "@hostc/protocol";
import { afterEach, describe, expect, it } from "vitest";
import { type WebSocket, WebSocketServer } from "ws";

import { Connection } from "../src/connection.ts";

// Like the real one (15 s, 10 s): the pong timeout is shorter than the interval.
const HEARTBEAT = { intervalMs: 200, timeoutMs: 100 };

const cleanups: (() => void)[] = [];
afterEach(() => {
	for (const cleanup of cleanups.splice(0)) {
		cleanup();
	}
});

/** A tunnel server that never answers pings, and a Connection to it. */
async function silentTunnel(
	target = "http://127.0.0.1:9",
): Promise<{ connection: Connection; tunnel: WebSocket; pings: () => number }> {
	const server = new WebSocketServer({ host: "127.0.0.1", port: 0 });
	await once(server, "listening");
	cleanups.push(() => {
		for (const client of server.clients) {
			client.terminate();
		}
		server.close();
	});
	const accepted = once(server, "connection") as Promise<[WebSocket]>;
	const connection = await Connection.open({
		tunnel: {
			id: "abcdefghijkm",
			url: "https://abcdefghijkm.hostc.test",
			connectUrl: `ws://127.0.0.1:${(server.address() as AddressInfo).port}/`,
			token: "token",
		},
		target: new URL(target),
		onRequest: () => {},
		heartbeat: HEARTBEAT,
	});
	cleanups.push(() => connection.close(1000, "test over"));
	const [tunnel] = await accepted;
	let pings = 0;
	tunnel.on("message", (data, isBinary) => {
		if (!isBinary && data.toString() === PING) {
			pings += 1;
		}
	});
	return { connection, tunnel, pings: () => pings };
}

describe("heartbeat", () => {
	it("drops a connection on which nothing arrives after a ping", async () => {
		const { connection } = await silentTunnel();
		const closed = await Promise.race([
			connection.closed,
			new Promise((resolve) => setTimeout(() => resolve("still open"), 2000)),
		]);
		expect(closed).toEqual({ code: 1006, reason: "connection lost" });
	});

	it("gives a ping that waits behind a lot of data more time, but not for ever", async () => {
		const local = new WebSocketServer({ host: "127.0.0.1", port: 0 });
		await once(local, "listening");
		cleanups.push(() => local.close());
		// At the slowest rate a link may have, this takes a second.
		local.on("connection", (socket) => socket.send(Buffer.alloc(32 * 1024)));
		const { connection, tunnel } = await silentTunnel(`http://127.0.0.1:${(local.address() as AddressInfo).port}`);
		tunnel.send(encodeFrame(1, { case: "open", value: { method: "GET", path: "/", websocket: {} } }));
		const started = Date.now();
		await connection.closed;
		expect(Date.now() - started).toBeGreaterThan(1000);
		expect(Date.now() - started).toBeLessThan(2500);
	});

	it("keeps a connection whose pong is late while data keeps arriving", async () => {
		const { connection, tunnel, pings } = await silentTunnel();
		// The pong is stuck behind a slow upload: frames still arrive, the pong does not.
		const feeding = setInterval(() => tunnel.send(encodeFrame(7, { case: "window", value: { bytes: 1 } })), 50);
		cleanups.push(() => clearInterval(feeding));
		let closed = false;
		void connection.closed.then(() => {
			closed = true;
		});
		await new Promise((resolve) => setTimeout(resolve, 1500));
		expect(pings()).toBeGreaterThan(4);
		expect(closed).toBe(false);
	});
});
