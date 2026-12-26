import { once } from "node:events";
import http from "node:http";
import net, { type AddressInfo } from "node:net";

import { decodeFrames, encodeFrame, type Frame, MAX_WEBSOCKET_MESSAGE_BYTES, ResetCode } from "@hostc/protocol";
import { afterEach, describe, expect, it } from "vitest";
import { type WebSocket, WebSocketServer } from "ws";

import { Connection } from "../src/connection.ts";

const cleanups: (() => void)[] = [];
afterEach(() => {
	for (const cleanup of cleanups.splice(0)) {
		cleanup();
	}
});

/** A Connection between a fake tunnel server and `local`, and the packets that arrive at the server. */
async function connect(local: net.Server): Promise<{ tunnel: WebSocket; packets: Frame[][]; sizes: number[] }> {
	local.listen(0, "127.0.0.1");
	await once(local, "listening");
	const server = new WebSocketServer({ host: "127.0.0.1", port: 0 });
	await once(server, "listening");
	const accepted = once(server, "connection") as Promise<[WebSocket]>;
	const connection = await Connection.open({
		tunnel: {
			id: "abcdefghijkm",
			url: "https://abcdefghijkm.hostc.test",
			connectUrl: `ws://127.0.0.1:${(server.address() as AddressInfo).port}/`,
			token: "token",
		},
		target: new URL(`http://127.0.0.1:${(local.address() as AddressInfo).port}`),
		onRequest: () => {},
	});
	const [tunnel] = await accepted;
	const packets: Frame[][] = [];
	const sizes: number[] = [];
	tunnel.on("message", (data, isBinary) => {
		if (isBinary) {
			packets.push(decodeFrames(data as Buffer));
			sizes.push((data as Buffer).byteLength);
		}
	});
	cleanups.push(() => {
		connection.close(1000, "test over");
		tunnel.terminate();
		server.close();
		local.close();
	});
	return { tunnel, packets, sizes };
}

const get = (streamId: number, method = "GET") => encodeFrame(streamId, { case: "open", value: { method, path: "/" } });

const kindsOf = (packets: Frame[][], streamId: number) =>
	packets.flat().flatMap((frame) => (frame.streamId === streamId ? [frame.kind.case] : []));

describe("Connection", () => {
	it("sends a small response as one packet", async () => {
		const { tunnel, packets } = await connect(http.createServer((_request, response) => response.end("hello")));
		tunnel.send(get(1));
		await expect.poll(() => kindsOf(packets, 1)).toEqual(["head", "data", "end"]);
		expect(packets.length).toBe(1);
	});

	it("never lets a packet grow past what a message may hold", async () => {
		const largest = MAX_WEBSOCKET_MESSAGE_BYTES;
		const local = http.createServer();
		// Says something small and something of the largest size at the same moment.
		new WebSocketServer({ server: local }).on("connection", (socket) => {
			socket.send("");
			socket.send(Buffer.alloc(largest));
			socket.send("");
		});
		const { tunnel, packets, sizes } = await connect(local);
		tunnel.send(encodeFrame(1, { case: "open", value: { method: "GET", path: "/", websocket: {} } }));
		await expect.poll(() => kindsOf(packets, 1)).toEqual(["head", "text", "binary", "text"]);
		expect(Math.max(...sizes)).toBeLessThanOrEqual(1024 * 1024);
	});

	it("says why an answer can't be passed on", async () => {
		const answers = [
			"HTTP/1.1 101 Switching Protocols\r\nupgrade: x\r\nconnection: upgrade\r\n\r\n",
			"nonsense\r\n\r\n",
			`HTTP/1.1 200 OK\r\nx-large: ${"x".repeat(30_000)}\r\ncontent-length: 0\r\n\r\n`,
		];
		const { tunnel, packets } = await connect(
			net.createServer((socket) => socket.on("error", () => {}).once("data", () => socket.end(answers.shift() ?? ""))),
		);
		const codeOf = (streamId: number) =>
			packets
				.flat()
				.flatMap(({ streamId: id, kind }) => (id === streamId && kind.case === "reset" ? [kind.value.code] : []));
		for (const streamId of [1, 2]) {
			tunnel.send(get(streamId, "POST"));
			await expect.poll(() => codeOf(streamId)).toEqual([ResetCode.INVALID_RESPONSE]);
		}
		// More than Node takes by default.
		tunnel.send(get(3, "POST"));
		await expect.poll(() => kindsOf(packets, 3)).toContain("head");
	});

	it("tries again when the local server closed an idle connection as it was used", async () => {
		let connections = 0;
		// Answers one request per connection, and hangs up on the next without having said it would.
		const { tunnel, packets } = await connect(
			net.createServer((socket) => {
				connections += 1;
				let requests = 0;
				socket.on("error", () => {});
				socket.on("data", () => {
					requests += 1;
					if (requests === 1) {
						socket.write("HTTP/1.1 200 OK\r\ncontent-length: 2\r\n\r\nok");
					} else {
						socket.destroy();
					}
				});
			}),
		);
		tunnel.send(get(1));
		await expect.poll(() => kindsOf(packets, 1)).toContain("end");
		await new Promise((resolve) => setTimeout(resolve, 20));
		tunnel.send(get(2));
		await expect.poll(() => kindsOf(packets, 2)).toEqual(["head", "data", "end"]);
		expect(connections).toBe(2);

		// What may change something can't be sent twice, so it gets a connection of its own.
		await new Promise((resolve) => setTimeout(resolve, 20));
		tunnel.send(get(3, "DELETE"));
		await expect.poll(() => kindsOf(packets, 3)).toEqual(["head", "data", "end"]);
	});
});
