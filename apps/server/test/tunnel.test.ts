import {
	encodeFrames,
	CLOSE_PROTOCOL_ERROR,
	CLOSE_REPLACED,
	CLOSE_SHUTDOWN,
	MAX_CHUNK_BYTES,
	PING,
	PONG,
	RESPONSE_TIMEOUT_MS,
	ResetCode,
	STREAM_WINDOW_BYTES,
	WINDOW_BUDGET_BYTES,
	type WindowBudget,
} from "@hostc/protocol";
import { env, evictDurableObject, runDurableObjectAlarm, runInDurableObject, SELF } from "cloudflare:test";
import { describe, expect, it } from "vitest";

import { FREE_LIMITS } from "../src/limits.ts";
import { API, connect, createTunnel, PROTOCOL, publicUrl, readAll } from "./helpers.ts";

function createFromSameClient(): Promise<Response> {
	return SELF.fetch(`${API}/api/tunnels`, {
		method: "POST",
		headers: { ...PROTOCOL, "cf-connecting-ip": "203.0.113.7" },
	});
}

describe("tunnel API", () => {
	it("requires the current protocol version", async () => {
		const response = await SELF.fetch(`${API}/api/tunnels`, { method: "POST" });
		expect(response.status).toBe(426);
	});

	it("tells clients on an older protocol to upgrade, whatever path they use", async () => {
		const legacy = await SELF.fetch(`${API}/api/tunnels/ephemeral`, { method: "POST" });
		expect(legacy.status).toBe(426);
		expect(await legacy.json()).toMatchObject({ error: expect.stringContaining("npx hostc@latest") });
		const oldHeader = await SELF.fetch(`${API}/api/tunnels`, { method: "POST", headers: { "hostc-protocol": "4" } });
		expect(oldHeader.status).toBe(426);
	});

	it("creates a tunnel with a public URL under the tunnel domain", async () => {
		const tunnel = await createTunnel();
		expect(tunnel.id).toMatch(/^[a-z2-9]{16}$/);
		expect(tunnel.url).toBe(`https://${tunnel.id}.tunnel.test`);
		expect(tunnel.connectUrl).toBe(`wss://api.test/api/tunnels/${tunnel.id}/connect`);
	});

	it("rejects connects with a bad token", async () => {
		const tunnel = await createTunnel();
		const response = await SELF.fetch(tunnel.connectUrl.replace(/^ws/, "http"), {
			headers: { upgrade: "websocket", authorization: "Bearer nope", ...PROTOCOL },
		});
		expect(response.status).toBe(401);
	});

	it("rate limits tunnel creation per client IP", async () => {
		for (let index = 0; index < 10; index += 1) {
			expect((await createFromSameClient()).status).toBe(201);
		}
		expect((await createFromSameClient()).status).toBe(429);
	});

	it("answers heartbeats", async () => {
		const client = await connect(await createTunnel());
		client.ws.send(PING);
		await client.waitUntil(() => client.texts.includes(PONG));
	});
});

describe("public HTTP", () => {
	it("waits for an answer as long as the upload gets on, and not longer", async () => {
		const tunnel = await createTunnel();
		const client = await connect(tunnel);
		const pending = SELF.fetch(publicUrl(tunnel), { method: "POST", body: "hello" });
		const { streamId } = await client.nextOf("open");
		await client.nextOf("end");
		/** What the timer does, after this long without progress. */
		const check = (ms: number) =>
			runInDurableObject(env.TUNNEL.getByName(tunnel.id), (instance) => {
				const stream = (Reflect.get(instance, "http") as Map<number, object>).get(streamId) as object;
				Reflect.set(stream, "lastProgress", Date.now() - ms);
				(Reflect.get(stream, "checkProgress") as () => void)();
			});
		await check(RESPONSE_TIMEOUT_MS - 1000);
		expect(client.frames.some(({ kind }) => kind.case === "reset")).toBe(false);
		await check(RESPONSE_TIMEOUT_MS);
		expect((await client.nextOf("reset")).value.code).toBe(ResetCode.TIMEOUT);
		expect((await pending).status).toBe(504);
	});

	it("closes the connection when the client grants more than a window may hold", async () => {
		const tunnel = await createTunnel();
		const client = await connect(tunnel);
		const pending = SELF.fetch(publicUrl(tunnel), { method: "POST", body: "hello" });
		const { streamId } = await client.nextOf("open");
		client.send(streamId, { case: "window", value: { bytes: 0xffff_ffff } });
		await client.waitUntil(() => client.closed !== null);
		expect(client.closed?.code).toBe(CLOSE_PROTOCOL_ERROR);
		expect((await pending).status).toBe(502);
	});

	it("needs no body for a HEAD, whatever the client says", async () => {
		const tunnel = await createTunnel();
		const client = await connect(tunnel);
		const pending = SELF.fetch(publicUrl(tunnel), { method: "HEAD" });
		client.head((await client.nextOf("open")).streamId, { hasBody: true });
		expect((await pending).status).toBe(200);
	});

	it.each([
		["text other than the heartbeat", "hello"],
		["a packet over 1 MiB", new Uint8Array(1024 * 1024 + 1)],
	])("closes the connection on %s", async (_what, message) => {
		const client = await connect(await createTunnel());
		client.ws.send(message);
		await client.waitUntil(() => client.closed !== null);
		expect(client.closed?.code).toBe(CLOSE_PROTOCOL_ERROR);
	});

	it("takes a whole response in one packet", async () => {
		const tunnel = await createTunnel();
		const client = await connect(tunnel);
		const pending = SELF.fetch(publicUrl(tunnel));
		const { streamId } = await client.nextOf("open");
		const header = { name: "content-length", value: new TextEncoder().encode("5") };
		client.ws.send(
			encodeFrames([
				{ streamId, kind: { case: "head", value: { status: 200, headers: [header], hasBody: true } } },
				{ streamId, kind: { case: "data", value: new TextEncoder().encode("hello") } },
				{ streamId, kind: { case: "end", value: {} } },
			]),
		);
		const response = await pending;
		expect(await response.text()).toBe("hello");
	});

	it("fails a download that ends before its length", async () => {
		const tunnel = await createTunnel();
		const client = await connect(tunnel);
		const pending = SELF.fetch(publicUrl(tunnel));
		const { streamId } = await client.nextOf("open");
		client.head(streamId, { headers: [["content-length", "10"]] });
		const failed = expect((await pending).arrayBuffer()).rejects.toThrow();
		client.send(streamId, { case: "data", value: new Uint8Array(5) });
		client.send(streamId, { case: "end", value: {} });
		await failed;
		expect(client.closed).toBeNull();
	});

	it("tells the client when a visitor leaves in the middle of a download", async () => {
		const tunnel = await createTunnel();
		const client = await connect(tunnel);
		const pending = SELF.fetch(publicUrl(tunnel));
		const { streamId } = await client.nextOf("open");
		client.head(streamId);
		const reader = ((await pending).body as ReadableStream<Uint8Array>).getReader();
		client.send(streamId, { case: "data", value: new Uint8Array(5) });
		await reader.read();
		await reader.cancel();
		client.send(streamId, { case: "data", value: new Uint8Array(5) });
		expect((await client.nextOf("reset")).streamId).toBe(streamId);
	});

	it("sends an upload on in large pieces", async () => {
		const tunnel = await createTunnel();
		const client = await connect(tunnel);
		const size = 192 * 1024;
		const pending = SELF.fetch(publicUrl(tunnel), { method: "POST", body: new Uint8Array(size).fill(7) });
		const { streamId } = await client.nextOf("open");
		let received = 0;
		let frames = 0;
		while (received < size) {
			const { value } = await client.nextOf("data");
			expect(value.every((byte) => byte === 7)).toBe(true);
			received += value.byteLength;
			frames += 1;
		}
		await client.nextOf("end");
		// A default reader makes 48 of them.
		expect(frames).toBeLessThan(12);
		client.head(streamId, { status: 204, hasBody: false });
		expect((await pending).status).toBe(204);
	});

	it("passes headers that are not ASCII on as UTF-8, both ways", async () => {
		const tunnel = await createTunnel();
		const client = await connect(tunnel);
		const pending = SELF.fetch(publicUrl(tunnel), { headers: { "x-name": "caf\u00e9 你好" } });
		const open = await client.nextOf("open");
		const header = open.value.headers.find(({ name }) => name === "x-name");
		expect(header?.value).toEqual(new TextEncoder().encode("caf\u00e9 你好"));
		client.head(open.streamId, { hasBody: false, headers: [["x-name", "你好"]] });
		expect((await pending).headers.get("x-name")).toBe("你好");
	});

	it.each([
		[ResetCode.UNREACHABLE, 502, "Local server unavailable"],
		[ResetCode.TIMEOUT, 504, "Local server timed out"],
		[ResetCode.INVALID_RESPONSE, 502, "Local server sent an invalid response"],
		// One this server doesn't know.
		[99, 502, "Local server unavailable"],
	])("tells a visitor why the client gave up (code %i)", async (code, status, error) => {
		const tunnel = await createTunnel();
		const client = await connect(tunnel);
		const pending = SELF.fetch(publicUrl(tunnel));
		const open = await client.nextOf("open");
		client.send(open.streamId, { case: "reset", value: { code: code as ResetCode, reason: "" } });
		const response = await pending;
		expect(response.status).toBe(status);
		expect(await response.json()).toMatchObject({ error });
	});

	it("shows not found and offline pages", async () => {
		const missing = await SELF.fetch("https://abcdefghijkmnpqr.tunnel.test/", { headers: { accept: "text/html" } });
		expect(missing.status).toBe(404);
		expect(await missing.text()).toContain("Tunnel not found");

		const invalid = await SELF.fetch("https://not-a-tunnel.tunnel.test/");
		expect(invalid.status).toBe(404);

		const tunnel = await createTunnel();
		const offline = await SELF.fetch(publicUrl(tunnel));
		expect(offline.status).toBe(502);
		expect(await offline.json()).toMatchObject({ error: "Tunnel offline" });
	});

	it("proxies a request and streams the response under flow control", async () => {
		const tunnel = await createTunnel();
		const client = await connect(tunnel);

		const pending = SELF.fetch(publicUrl(tunnel, "/hello?x=1"), {
			headers: { "cf-connecting-ip": "1.2.3.4", "x-forwarded-for": "6.6.6.6", cookie: "a=1", "x-custom": "yes" },
		});
		const open = await client.nextOf("open");
		const request = open.value;
		expect(request).toMatchObject({ method: "GET", path: "/hello?x=1", hasBody: false });
		const headers = Object.fromEntries(
			request.headers.map(({ name, value }) => [name, new TextDecoder().decode(value)]),
		);
		expect(headers).toMatchObject({ cookie: "a=1", "x-custom": "yes" });
		expect(headers).not.toHaveProperty("host");
		expect(headers).not.toHaveProperty("cf-connecting-ip");
		// Not what the visitor claims.
		expect(headers["x-forwarded-for"]).toBe("1.2.3.4");

		client.head(open.streamId, {
			status: 201,
			headers: [
				["content-type", "text/plain"],
				["set-cookie", "session=1; Domain=tunnel.test; Path=/"],
			],
		});
		const response = await pending;
		expect(response.status).toBe(201);
		expect(response.headers.get("set-cookie")).toBe("session=1; Path=/");

		const chunk = new Uint8Array(MAX_CHUNK_BYTES).fill(7);
		const chunks = STREAM_WINDOW_BYTES / MAX_CHUNK_BYTES + 2;
		const body = readAll(response);
		// Send a full window, then wait for grants before sending more.
		for (let index = 0; index < chunks; index += 1) {
			if (index >= STREAM_WINDOW_BYTES / MAX_CHUNK_BYTES) {
				const grant = await client.nextOf("window");
				expect(grant.value.bytes).toBe(MAX_CHUNK_BYTES);
			}
			client.send(open.streamId, { case: "data", value: chunk });
		}
		client.send(open.streamId, { case: "end", value: {} });
		expect((await body).byteLength).toBe(chunks * MAX_CHUNK_BYTES);
	});

	it("uploads request bodies without exceeding the window", async () => {
		const tunnel = await createTunnel();
		const client = await connect(tunnel);
		const size = STREAM_WINDOW_BYTES * 3;
		const pending = SELF.fetch(publicUrl(tunnel, "/upload"), { method: "POST", body: new Uint8Array(size).fill(1) });

		const open = await client.nextOf("open");
		expect(open.value.hasBody).toBe(true);

		let received = 0;
		let granted = STREAM_WINDOW_BYTES;
		while (received < size) {
			const frame = await client.next((f) => f.streamId === open.streamId);
			expect(frame.kind.case).toBe("data");
			received += frame.kind.case === "data" ? frame.kind.value.byteLength : 0;
			expect(received).toBeLessThanOrEqual(granted);
			if (received === granted) {
				client.send(open.streamId, { case: "window", value: { bytes: STREAM_WINDOW_BYTES } });
				granted += STREAM_WINDOW_BYTES;
			}
		}
		const end = await client.next((f) => f.streamId === open.streamId);
		expect(end.kind.case).toBe("end");

		client.head(open.streamId, { status: 204, hasBody: false });
		expect((await pending).status).toBe(204);
	});

	it("grows the window of a fast response and gives it back when the response ends", async () => {
		const tunnel = await createTunnel();
		const client = await connect(tunnel);
		const pending = SELF.fetch(publicUrl(tunnel));
		const open = await client.nextOf("open");
		client.head(open.streamId);
		const body = readAll(await pending);

		// Like the real client: send while there is credit, otherwise wait for a grant.
		const chunk = new Uint8Array(MAX_CHUNK_BYTES).fill(3);
		const total = 4 * 1024 * 1024;
		let credit = STREAM_WINDOW_BYTES;
		let largestGrant = 0;
		for (let sent = 0; sent < total; sent += chunk.byteLength) {
			while (credit < chunk.byteLength) {
				const grant = await client.nextOf("window");
				const bytes = grant.value.bytes;
				credit += bytes;
				largestGrant = Math.max(largestGrant, bytes);
			}
			client.send(open.streamId, { case: "data", value: chunk });
			credit -= chunk.byteLength;
		}
		client.send(open.streamId, { case: "end", value: {} });
		expect((await body).byteLength).toBe(total);
		expect(largestGrant).toBeGreaterThan(MAX_CHUNK_BYTES);
		expect(client.closed).toBeNull();

		const budget = await runInDurableObject(
			env.TUNNEL.getByName(tunnel.id),
			(instance) => (Reflect.get(instance, "windowBudget") as WindowBudget).available,
		);
		expect(budget).toBe(WINDOW_BUDGET_BYTES);
	});

	it("resets the local request when the visitor goes away", async () => {
		const tunnel = await createTunnel();
		const client = await connect(tunnel);
		const visitor = new AbortController();
		const pending = SELF.fetch(publicUrl(tunnel, "/slow"), { signal: visitor.signal });
		const open = await client.nextOf("open");
		visitor.abort();
		await expect(pending).rejects.toThrow();
		const reset = await client.nextOf("reset");
		expect(reset.streamId).toBe(open.streamId);
		expect(reset.value.reason).toBe("public client went away");
	});

	it("turns a client reset into a 502 without dropping the connection", async () => {
		const tunnel = await createTunnel();
		const client = await connect(tunnel);
		const pending = SELF.fetch(publicUrl(tunnel), { headers: { accept: "text/html" } });
		const open = await client.nextOf("open");
		client.send(open.streamId, { case: "reset", value: { reason: "connection refused" } });
		const response = await pending;
		expect(response.status).toBe(502);
		expect(await response.text()).toContain("Local server unavailable");
		expect(client.closed).toBeNull();
	});

	it("closes the connection when the client exceeds the window", async () => {
		const tunnel = await createTunnel();
		const client = await connect(tunnel);
		const pending = SELF.fetch(publicUrl(tunnel));
		const open = await client.nextOf("open");
		client.head(open.streamId);
		const response = await pending;
		const bodyFailed = expect(response.arrayBuffer()).rejects.toThrow("Tunnel offline");
		client.send(open.streamId, { case: "data", value: new Uint8Array(STREAM_WINDOW_BYTES + 1) });
		await client.waitUntil(() => client.closed !== null);
		expect(client.closed?.code).toBe(CLOSE_PROTOCOL_ERROR);
		await bodyFailed;
	});

	it("fails only the affected request when a response head is invalid", async () => {
		const tunnel = await createTunnel();
		const client = await connect(tunnel);
		const pending = SELF.fetch(publicUrl(tunnel));
		const open = await client.nextOf("open");
		client.head(open.streamId, { status: 600, hasBody: false });
		expect((await pending).status).toBe(502);
		expect((await client.next((f) => f.streamId === open.streamId)).kind.case).toBe("reset");
		expect(client.closed).toBeNull();
	});

	it("fails only the affected request when a response header cannot be sent", async () => {
		const tunnel = await createTunnel();
		const client = await connect(tunnel);
		const pending = SELF.fetch(publicUrl(tunnel));
		const open = await client.nextOf("open");
		client.head(open.streamId, { headers: [["bad name", "x"]] });
		expect((await pending).status).toBe(502);
		expect((await client.next((f) => f.streamId === open.streamId)).kind.case).toBe("reset");
		expect(client.closed).toBeNull();
	});

	it("strips cookie domains however they are spelled", async () => {
		const tunnel = await createTunnel();
		const client = await connect(tunnel);
		const pending = SELF.fetch(publicUrl(tunnel));
		const open = await client.nextOf("open");
		client.head(open.streamId, {
			hasBody: false,
			headers: [
				["set-cookie", "a=1; Domain =tunnel.test; Path=/"],
				["set-cookie", "b=2;DOMAIN=.tunnel.test;HttpOnly"],
			],
		});
		const response = await pending;
		expect(response.headers.getSetCookie()).toEqual(["a=1; Path=/", "b=2;HttpOnly"]);
	});

	it("never reuses stream ids, even across hibernation", async () => {
		const tunnel = await createTunnel();
		const client = await connect(tunnel);
		const request = async () => {
			const pending = SELF.fetch(publicUrl(tunnel));
			const open = await client.nextOf("open");
			client.head(open.streamId, { hasBody: false });
			await pending;
			return open.streamId;
		};
		const first = await request();
		await evictDurableObject(env.TUNNEL.getByName(tunnel.id), { webSockets: "hibernate" });
		expect(await request()).toBeGreaterThan(first);
	});

	it("passes compressed bodies through", async () => {
		const tunnel = await createTunnel();
		const client = await connect(tunnel);
		const pending = SELF.fetch(publicUrl(tunnel));
		const open = await client.nextOf("open");
		client.head(open.streamId, { headers: [["content-encoding", "gzip"]] });
		client.send(open.streamId, { case: "end", value: {} });
		const response = await pending;
		expect(response.headers.get("content-encoding")).toBe("gzip");
	});
});

async function openWebSocket() {
	const tunnel = await createTunnel();
	const client = await connect(tunnel);
	const pending = SELF.fetch(publicUrl(tunnel, "/ws"), {
		headers: { upgrade: "websocket", "sec-websocket-protocol": "chat, other" },
	});
	const open = await client.nextOf("open");
	expect(open.value.websocket?.protocols).toEqual(["chat", "other"]);
	client.head(open.streamId, { status: 101, hasBody: false, websocketProtocol: "chat" });
	const response = await pending;
	expect(response.status).toBe(101);
	expect(response.headers.get("sec-websocket-protocol")).toBe("chat");
	const socket = response.webSocket as WebSocket;
	socket.binaryType = "arraybuffer";
	socket.accept();
	const received: (string | ArrayBuffer)[] = [];
	socket.addEventListener("message", (event) => {
		received.push(event.data as string | ArrayBuffer);
	});
	return { tunnel, client, socket, stream: open.streamId, received };
}

describe("public WebSockets", () => {
	it("forwards handshake cookies without copying connection-specific headers", async () => {
		const tunnel = await createTunnel();
		const client = await connect(tunnel);
		const pending = SELF.fetch(publicUrl(tunnel, "/ws"), {
			headers: { upgrade: "websocket", "sec-websocket-protocol": "chat" },
		});
		const open = await client.nextOf("open");
		client.head(open.streamId, {
			status: 101,
			hasBody: false,
			websocketProtocol: "chat",
			headers: [
				["set-cookie", "session=abc; Domain=localhost; Path=/; HttpOnly"],
				["set-cookie", "theme=dark; Path=/"],
				["x-app", "local"],
				["connection", "Upgrade, x-private"],
				["x-private", "hidden"],
				["sec-websocket-accept", "local-accept"],
				["sec-websocket-key", "local-key"],
				["sec-websocket-extensions", "permessage-deflate"],
				["sec-websocket-protocol", "wrong"],
			],
		});
		const response = await pending;
		expect(response.status).toBe(101);
		expect(response.headers.getSetCookie()).toEqual(["session=abc; Path=/; HttpOnly", "theme=dark; Path=/"]);
		expect(response.headers.get("x-app")).toBe("local");
		expect(response.headers.get("x-private")).toBeNull();
		expect(response.headers.get("sec-websocket-accept")).toBeNull();
		expect(response.headers.get("sec-websocket-key")).toBeNull();
		expect(response.headers.get("sec-websocket-extensions")).toBeNull();
		expect(response.headers.get("sec-websocket-protocol")).toBe("chat");
		response.webSocket?.accept();
		response.webSocket?.close();
		client.ws.close(CLOSE_SHUTDOWN);
	});

	it("does not forward a subprotocol the local server only named in its headers", async () => {
		const tunnel = await createTunnel();
		const client = await connect(tunnel);
		const pending = SELF.fetch(publicUrl(tunnel, "/ws"), {
			headers: { upgrade: "websocket", "sec-websocket-protocol": "chat" },
		});
		const open = await client.nextOf("open");
		client.head(open.streamId, { status: 101, hasBody: false, headers: [["sec-websocket-protocol", "other"]] });
		const response = await pending;
		expect(response.status).toBe(101);
		expect(response.headers.get("sec-websocket-protocol")).toBeNull();
		response.webSocket?.accept();
		response.webSocket?.close();
		client.ws.close(CLOSE_SHUTDOWN);
	});

	it("fails only the upgrade when a handshake header cannot be sent", async () => {
		const tunnel = await createTunnel();
		const client = await connect(tunnel);
		// Accepted and rejected upgrades alike.
		for (const status of [101, 403]) {
			const pending = SELF.fetch(publicUrl(tunnel, "/ws"), { headers: { upgrade: "websocket" } });
			const open = await client.nextOf("open");
			client.head(open.streamId, { status, hasBody: false, headers: [["x-app", "a\nb"]] });
			expect((await pending).status).toBe(502);
			expect((await client.next((f) => f.streamId === open.streamId)).kind.case).toBe("reset");
		}
		expect(client.closed).toBeNull();
		expect(
			await runInDurableObject(env.TUNNEL.getByName(tunnel.id), (_, state) => state.getWebSockets("public")),
		).toEqual([]);
	});

	it("relays messages and closes in both directions", async () => {
		const { client, socket, stream, received } = await openWebSocket();

		socket.send("hi");
		socket.send(new Uint8Array([1, 2, 3]));
		expect((await client.nextOf("text")).value).toBe("hi");
		expect([...(await client.nextOf("binary")).value]).toEqual([1, 2, 3]);

		client.send(stream, { case: "text", value: "hello" });
		client.send(stream, { case: "binary", value: new Uint8Array([9]) });
		await client.waitUntil(() => received.length === 2);
		expect(received[0]).toBe("hello");
		expect([...new Uint8Array(received[1] as ArrayBuffer)]).toEqual([9]);

		socket.close(4321, "bye");
		const end = await client.nextOf("close");
		expect(end.value).toMatchObject({ code: 4321, reason: "bye" });
	});

	it("relays the words ping and pong instead of answering them", async () => {
		// The heartbeat auto-response applies to every socket of the object, visitors' included.
		const { client, socket, stream, received } = await openWebSocket();
		socket.send("ping");
		expect((await client.nextOf("text")).value).toBe("ping");
		client.send(stream, { case: "text", value: "pong" });
		await client.waitUntil(() => received.length === 1);
		expect(received).toEqual(["pong"]);
	});

	it("forwards a local close to the public socket", async () => {
		const { client, socket, stream } = await openWebSocket();
		const closed = new Promise<CloseEvent>((resolve) => socket.addEventListener("close", resolve));
		client.send(stream, { case: "close", value: { code: 4000, reason: "done" } });
		const event = await closed;
		expect(event.code).toBe(4000);
	});

	it("rejects malformed subprotocol headers before reaching the client", async () => {
		const tunnel = await createTunnel();
		const client = await connect(tunnel);
		const response = await SELF.fetch(publicUrl(tunnel, "/ws"), {
			headers: { upgrade: "websocket", "sec-websocket-protocol": "a, a" },
		});
		expect(response.status).toBe(400);
		expect(client.frames).toEqual([]);
	});

	it("passes a rejected upgrade through", async () => {
		const tunnel = await createTunnel();
		const client = await connect(tunnel);
		const pending = SELF.fetch(publicUrl(tunnel, "/ws"), { headers: { upgrade: "websocket" } });
		const open = await client.nextOf("open");
		client.head(open.streamId, { status: 403, hasBody: false });
		expect((await pending).status).toBe(403);
	});

	it("keeps working after the object hibernates", async () => {
		const { tunnel, client, socket, stream, received } = await openWebSocket();
		await evictDurableObject(env.TUNNEL.getByName(tunnel.id), { webSockets: "hibernate" });

		socket.send("after");
		expect((await client.nextOf("text")).value).toBe("after");
		client.send(stream, { case: "text", value: "back" });
		await client.waitUntil(() => received.includes("back"));

		// New streams do not reuse the id of the open WebSocket.
		const pending = SELF.fetch(publicUrl(tunnel));
		const open = await client.nextOf("open");
		expect(open.streamId).toBeGreaterThan(stream);
		client.head(open.streamId, { hasBody: false });
		expect((await pending).status).toBe(200);
	});
});

/** Fills a tunnel like a dev server page: one public WebSocket (HMR) and requests for every other stream. */
async function fill() {
	const tunnel = await createTunnel();
	const client = await connect(tunnel);
	const upgrade = SELF.fetch(publicUrl(tunnel, "/hmr"), { headers: { upgrade: "websocket" } });
	const socketOpen = await client.nextOf("open");
	client.head(socketOpen.streamId, { status: 101, hasBody: false });
	const socket = (await upgrade).webSocket as WebSocket;
	socket.accept();

	const requests = Array.from({ length: FREE_LIMITS.maxStreams - 1 }, (_, index) =>
		SELF.fetch(publicUrl(tunnel, `/m/${index}`)),
	);
	const opens = [];
	for (let index = 0; index < requests.length; index += 1) {
		opens.push(await client.nextOf("open", 10_000));
	}
	const done = async () => {
		client.ws.close(1001, "test over");
		await Promise.allSettled(requests);
	};
	return { tunnel, client, socket, requests, opens, done };
}

const waitingCount = (id: string) =>
	runInDurableObject(env.TUNNEL.getByName(id), (instance) => (Reflect.get(instance, "waiting") as unknown[]).length);

function spyOnErrors(id: string): { points: unknown[]; ready: Promise<void> } {
	const points: unknown[] = [];
	const ready = runInDurableObject(env.TUNNEL.getByName(id), (instance) => {
		Reflect.set(instance, "env", { ...env, ERRORS: { writeDataPoint: (point: unknown) => points.push(point) } });
	});
	return { points, ready };
}

describe("error counts", () => {
	it("counts what visitors were refused, by kind only", async () => {
		const tunnel = await createTunnel();
		const writes = spyOnErrors(tunnel.id);
		await writes.ready;

		const offline = await SELF.fetch(publicUrl(tunnel, "/secret?token=abc"));
		expect(offline.status).toBe(502);
		await offline.arrayBuffer();

		expect(writes.points).toEqual([{ blobs: ["Tunnel offline"], indexes: ["Tunnel offline"] }]);
	});

	it("counts a response that fails after it started once", async () => {
		const tunnel = await createTunnel();
		const client = await connect(tunnel);
		const writes = spyOnErrors(tunnel.id);
		await writes.ready;
		const pending = SELF.fetch(publicUrl(tunnel));
		const open = await client.nextOf("open");
		client.head(open.streamId);
		const response = await pending;
		const bodyFailed = expect(response.arrayBuffer()).rejects.toThrow("Tunnel offline");
		client.send(open.streamId, { case: "data", value: new Uint8Array(STREAM_WINDOW_BYTES + 1) });
		await bodyFailed;

		expect(writes.points).toEqual([{ blobs: ["Tunnel offline"], indexes: ["Tunnel offline"] }]);
	});
});

describe("busy tunnels", () => {
	it("lets a request wait for a free stream instead of failing", async () => {
		const { tunnel, client, requests, opens, done } = await fill();
		const extra = SELF.fetch(publicUrl(tunnel, "/extra"));
		await expect.poll(() => waitingCount(tunnel.id)).toBe(1);
		expect(client.frames.some((frame) => frame.kind.case === "open")).toBe(false);

		// The requests arrive in whatever order they reached the tunnel.
		const first = opens[0] as (typeof opens)[number];
		client.head(first.streamId, { status: 204, hasBody: false });
		expect((await requests[Number(first.value.path.slice("/m/".length))])?.status).toBe(204);
		const open = await client.nextOf("open");
		expect(open.value.path).toBe("/extra");
		client.head(open.streamId, { status: 204, hasBody: false });
		expect((await extra).status).toBe(204);
		await done();
	}, 30_000);

	it("lets a request in when a public WebSocket closes", async () => {
		const { tunnel, client, socket, done } = await fill();
		const extra = SELF.fetch(publicUrl(tunnel, "/extra"));
		await expect.poll(() => waitingCount(tunnel.id)).toBe(1);

		socket.close(1000, "page closed");
		const open = await client.nextOf("open");
		expect(open.value.path).toBe("/extra");
		client.head(open.streamId, { status: 204, hasBody: false });
		expect((await extra).status).toBe(204);
		await done();
	}, 30_000);

	it("stops waiting when the visitor leaves", async () => {
		const { tunnel, done } = await fill();
		const visitor = new AbortController();
		const extra = SELF.fetch(publicUrl(tunnel, "/extra"), { signal: visitor.signal });
		await expect.poll(() => waitingCount(tunnel.id)).toBe(1);
		visitor.abort();
		await expect(extra).rejects.toThrow();
		await expect.poll(() => waitingCount(tunnel.id)).toBe(0);
		await done();
	}, 30_000);

	it("answers 503 once too many requests wait", async () => {
		const { tunnel, done } = await fill();
		const waiting = Array.from({ length: FREE_LIMITS.maxWaiting }, () => SELF.fetch(publicUrl(tunnel, "/extra")));
		await expect.poll(() => waitingCount(tunnel.id), { timeout: 20_000 }).toBe(FREE_LIMITS.maxWaiting);
		const response = await SELF.fetch(publicUrl(tunnel, "/extra"), { headers: { accept: "text/html" } });
		expect(response.status).toBe(503);
		expect(await response.text()).toContain("Tunnel busy");
		await done();
		const offline = await Promise.all(waiting);
		expect(offline.every((each) => each.status === 502)).toBe(true);
	}, 60_000);
});

describe("connection lifecycle", () => {
	it("keeps the URL across reconnects", async () => {
		const tunnel = await createTunnel();
		const first = await connect(tunnel);
		first.ws.close(1001, "network changed");
		await first.waitUntil(() => first.closed !== null);

		const offline = await SELF.fetch(publicUrl(tunnel));
		expect(offline.status).toBe(502);

		const second = await connect(tunnel);
		const pending = SELF.fetch(publicUrl(tunnel));
		const open = await second.nextOf("open");
		second.head(open.streamId, { hasBody: false });
		expect((await pending).status).toBe(200);
	});

	it("replaces an older connection", async () => {
		const tunnel = await createTunnel();
		const first = await connect(tunnel);
		const second = await connect(tunnel);
		await first.waitUntil(() => first.closed !== null);
		expect(first.closed?.code).toBe(CLOSE_REPLACED);
		expect(second.closed).toBeNull();
	});

	it("releases the tunnel immediately on shutdown", async () => {
		const tunnel = await createTunnel();
		const client = await connect(tunnel);
		client.ws.close(CLOSE_SHUTDOWN, "bye");
		await client.waitUntil(() => client.closed !== null);
		await expect.poll(async () => (await SELF.fetch(publicUrl(tunnel))).status).toBe(404);
	});

	it("expires tunnels that never connect or do not come back", async () => {
		const unused = await createTunnel();
		expect(await runDurableObjectAlarm(env.TUNNEL.getByName(unused.id))).toBe(true);
		expect((await SELF.fetch(publicUrl(unused))).status).toBe(404);

		const left = await createTunnel();
		const client = await connect(left);
		client.ws.close(1001, "gone");
		await client.waitUntil(() => client.closed !== null);
		await expect.poll(() => runDurableObjectAlarm(env.TUNNEL.getByName(left.id))).toBe(true);
		expect((await SELF.fetch(publicUrl(left))).status).toBe(404);
		const reconnect = await SELF.fetch(left.connectUrl.replace(/^ws/, "http"), {
			headers: { upgrade: "websocket", authorization: `Bearer ${left.token}`, ...PROTOCOL },
		});
		expect(reconnect.status).toBe(404);
	});

	it("keeps a connected tunnel alive when its alarm fires", async () => {
		const tunnel = await createTunnel();
		const client = await connect(tunnel);
		client.ws.send(PING);
		await client.waitUntil(() => client.texts.includes(PONG));
		expect(await runDurableObjectAlarm(env.TUNNEL.getByName(tunnel.id))).toBe(true);
		expect(client.closed).toBeNull();
	});
});
