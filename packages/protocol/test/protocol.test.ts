import { describe, expect, it } from "vitest";

import {
	decodeFrames,
	encodeFrame,
	encodeFrames,
	type Frame,
	isTunnelId,
	isValidStatus,
	parseSubprotocols,
	ProtocolError,
	responseHasBody,
	sendableCloseCode,
	sendableCloseReason,
	stripHopByHop,
	stripWebSocketHandshake,
} from "../src/index.ts";

function decodeFrame(bytes: Uint8Array): Frame {
	const [frame, ...rest] = decodeFrames(bytes);
	expect(rest).toEqual([]);
	return frame as Frame;
}

/** A packet with one frame, given as the bytes of the frame. */
const packet = (...frame: number[]) => new Uint8Array([0x0a, frame.length, ...frame]);

/** The subprotocols a server reads from an open, or undefined when it doesn't ask for a WebSocket. */
function websocketOf(websocket?: { protocols: string[] }): string[] | undefined {
	const open = { method: "GET", path: "/", ...(websocket && { websocket }) };
	const { kind } = decodeFrame(encodeFrame(1, { case: "open", value: open }));
	return kind.case === "open" ? kind.value.websocket?.protocols : [];
}

describe("frames", () => {
	it("round-trips the stream id and what the frame says", () => {
		const value = new TextEncoder().encode("hello");
		const frame = decodeFrame(encodeFrame(0xffff_fffe, { case: "data", value }));
		expect(frame.streamId).toBe(0xffff_fffe);
		expect(frame.kind).toEqual({ case: "data", value });
	});

	it("keeps the order of the frames in a packet", () => {
		const frames = decodeFrames(
			encodeFrames([
				{ streamId: 2, kind: { case: "head", value: { status: 200 } } },
				{ streamId: 1, kind: { case: "end", value: {} } },
				{ streamId: 2, kind: { case: "end", value: {} } },
			]),
		);
		expect(frames.map(({ streamId, kind }) => [streamId, kind.case])).toEqual([
			[2, "head"],
			[1, "end"],
			[2, "end"],
		]);
		expect(decodeFrames(new Uint8Array())).toEqual([]);
	});

	it("decodes frames that sit at an offset inside a larger buffer", () => {
		const encoded = encodeFrame(7, { case: "end", value: {} });
		const padded = new Uint8Array(encoded.byteLength + 3);
		padded.set(encoded, 3);
		const frame = decodeFrame(padded.subarray(3));
		expect(frame.streamId).toBe(7);
		expect(frame.kind.case).toBe("end");
	});

	it("keeps header bytes that are not UTF-8", () => {
		const value = new Uint8Array([0x63, 0xe9, 0xff]);
		const open = { method: "GET", path: "/", headers: [{ name: "x-name", value }] };
		const { kind } = decodeFrame(encodeFrame(7, { case: "open", value: open }));
		expect(kind.case === "open" && kind.value.headers[0]?.value).toEqual(value);
	});

	it("tells a WebSocket without subprotocols from a plain request", () => {
		expect(websocketOf({ protocols: [] })).toEqual([]);
		expect(websocketOf()).toBeUndefined();
	});

	it("reads a kind it doesn't know as none, so that kinds can be added", () => {
		// Stream 7, then field 15 with an empty value.
		const frame = decodeFrame(packet(0x08, 7, 0x7a, 0));
		expect(frame.streamId).toBe(7);
		expect(frame.kind.case).toBeUndefined();
	});

	it("rejects malformed frames", () => {
		expect(() => decodeFrame(packet(0x08))).toThrow(ProtocolError);
		// Text that is not UTF-8.
		expect(() => decodeFrame(packet(0x08, 7, 0x42, 1, 0xff))).toThrow(ProtocolError);
		expect(() => decodeFrame(encodeFrame(1, { case: "data", value: new Uint8Array() }))).toThrow(ProtocolError);
		const end = { streamId: 1, kind: { case: "end" as const, value: {} } };
		expect(decodeFrames(encodeFrames(Array.from({ length: 4096 }, () => end))).length).toBe(4096);
		expect(() => decodeFrames(encodeFrames(Array.from({ length: 4097 }, () => end)))).toThrow(ProtocolError);
		// No stream id.
		expect(() => decodeFrame(packet(0x32, 0))).toThrow(ProtocolError);
		expect(() => encodeFrame(0, { case: "end", value: {} })).toThrow(ProtocolError);
		expect(() => decodeFrame(encodeFrame(1, { case: "window", value: { bytes: 0 } }))).toThrow(ProtocolError);
		const open = { method: "GET", path: "http://x" };
		expect(() => decodeFrame(encodeFrame(1, { case: "open", value: open }))).toThrow(ProtocolError);
	});

	it("knows the statuses a response can have", () => {
		expect([99, 100, 599, 600].map(isValidStatus)).toEqual([false, true, true, false]);
	});
});

describe("helpers", () => {
	it("normalizes close codes and reasons", () => {
		expect(sendableCloseCode(1006)).toBe(1000);
		expect(sendableCloseCode(1005)).toBe(1000);
		expect(sendableCloseCode(1011)).toBe(1011);
		expect(sendableCloseCode(4000)).toBe(4000);
		expect(sendableCloseCode(5000)).toBe(1000);
		expect(new TextEncoder().encode(sendableCloseReason("é".repeat(100))).byteLength).toBeLessThanOrEqual(123);
	});

	it("strips hop-by-hop headers including ones named by Connection", () => {
		const headers: [string, string][] = [
			["Connection", "keep-alive, X-Secret"],
			["Keep-Alive", "timeout=5"],
			["x-secret", "1"],
			["Transfer-Encoding", "chunked"],
			["content-type", "text/plain"],
		];
		expect(stripHopByHop(headers)).toEqual([["content-type", "text/plain"]]);
		expect(stripHopByHop([["host", "a"]], ["host"])).toEqual([]);
		expect(
			stripWebSocketHandshake([
				["Sec-WebSocket-Key", "k"],
				["origin", "o"],
			]),
		).toEqual([["origin", "o"]]);
	});

	it("rejects close codes the ws library refuses", () => {
		expect(sendableCloseCode(1004)).toBe(1000);
		expect(sendableCloseCode(1015)).toBe(1000);
	});

	it("parses subprotocol headers strictly", () => {
		expect(parseSubprotocols(null)).toEqual([]);
		expect(parseSubprotocols("chat, v2.json")).toEqual(["chat", "v2.json"]);
		expect(parseSubprotocols("a, a")).toBeNull();
		expect(parseSubprotocols("a b")).toBeNull();
		expect(parseSubprotocols("a,,b")).toBeNull();
	});

	it("knows which responses have bodies", () => {
		expect(responseHasBody("GET", 200)).toBe(true);
		expect(responseHasBody("HEAD", 200)).toBe(false);
		expect(responseHasBody("GET", 205)).toBe(false);
		expect(responseHasBody("GET", 304)).toBe(false);
	});

	it("validates tunnel ids", () => {
		expect(isTunnelId("abcdefghijkmnpq2")).toBe(true);
		expect(isTunnelId("abcdefghijkmnpq1")).toBe(false);
		expect(isTunnelId("abc")).toBe(false);
	});
});
