import http from "node:http";
import https from "node:https";

import {
	type Frame,
	type FrameKind,
	GrowingWindow,
	type HeaderList,
	isValidStatus,
	MAX_CHUNK_BYTES,
	MAX_WEBSOCKET_MESSAGE_BYTES,
	type Open,
	ProtocolError,
	ResetCode,
	resetKind,
	responseHasBody,
	sendableCloseCode,
	sendableCloseReason,
	STREAM_WINDOW_BYTES,
	stripHopByHop,
	stripWebSocketHandshake,
	type WindowBudget,
} from "@hostc/protocol";
import { type RawData, WebSocket } from "ws";

import {
	frameBody,
	fromFrameHeaders,
	fromRawHeaders,
	toFrameHeaders,
	toLocalRequestHeaders,
	toPublicResponseHeaders,
	toRawHeaders,
} from "./rewrite.ts";

export type RequestLog = {
	method: string;
	path: string;
	status: number;
	durationMs: number;
	websocket: boolean;
	/** Why the local server gave no answer that can be passed on. */
	error?: string;
};

/** What a stream needs from its connection. */
export type StreamContext = {
	target: URL;
	publicOrigin: string;
	/** Queues a frame for the tunnel; `flushed` runs once it is written. */
	send: (streamId: number, kind: FrameKind, flushed?: () => void) => void;
	/** Reports a request once its response status is known. */
	log: (entry: RequestLog) => void;
	/** Forgets a stream that has ended. */
	remove: (stream: number) => void;
	/** Extra request body window, shared by the streams of the connection. */
	windowBudget: WindowBudget;
};

/**
 * Bytes a WebSocket may have queued towards a local server that does not read. The public side cannot
 * be paused (the Durable Object has no backpressure on hibernatable sockets, and pausing the shared
 * connection would stall every stream and the heartbeat), so the stream closes instead.
 */
const MAX_LOCAL_QUEUE_BYTES = 4 * 1024 * 1024;

/** Harmless to send twice, should the local server have seen the first one after all. */
const RETRIED_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

/** Node's default of 16 KiB is less than some development servers send. */
const MAX_RESPONSE_HEADER_BYTES = 64 * 1024;

/** Everything but the `open` that starts a stream. */
export type ReceivedKind = Exclude<Frame["kind"], { case: "open" | undefined }>;

export interface Stream {
	start(): void;
	receive(kind: ReceivedKind): void;
	/** Tears down local resources without notifying the server. */
	abort(): void;
}

export function createStream(context: StreamContext, id: number, open: Open): Stream {
	return open.websocket ? new WebSocketStream(context, id, open) : new HttpStream(context, id, open);
}

/** One public HTTP request forwarded to the local server. */
class HttpStream implements Stream {
	private readonly context: StreamContext;
	private readonly id: number;
	private readonly open: Open;
	private readonly startedAt = Date.now();
	private request: http.ClientRequest | null = null;
	private response: http.IncomingMessage | null = null;
	private sendCredit = STREAM_WINDOW_BYTES;
	private wakeSender: (() => void) | null = null;
	/** Request body window granted to the server, widened while it holds the upload back. */
	private readonly window: GrowingWindow;
	private requestEnded = false;
	private finished = false;

	constructor(context: StreamContext, id: number, open: Open) {
		this.context = context;
		this.id = id;
		this.open = open;
		this.window = new GrowingWindow(context.windowBudget);
	}

	start(): void {
		this.request = this.sendRequest();
		if (!this.open.hasBody) {
			this.requestEnded = true;
			this.request.end();
		}
	}

	private sendRequest(): http.ClientRequest {
		const { target, publicOrigin } = this.context;
		const secure = target.protocol === "https:";
		const request = (secure ? https : http).request({
			protocol: target.protocol,
			hostname: target.hostname.replace(/^\[|\]$/g, ""),
			port: target.port || (secure ? 443 : 80),
			method: this.open.method,
			path: this.open.path,
			headers: toRawHeaders(
				frameBody(toLocalRequestHeaders(fromFrameHeaders(this.open.headers), publicOrigin, target), this.open.hasBody),
			),
			maxHeaderSize: MAX_RESPONSE_HEADER_BYTES,
			// An idle connection may close just as it is used. Only what can be sent again may take that risk.
			...(this.retriable ? {} : { agent: false }),
			// Local dev servers commonly use self-signed certificates.
			...(secure ? { rejectUnauthorized: false } : {}),
		});
		request.on("response", (response) => void this.respond(response));
		request.on("error", (error) => {
			if (!this.finished) {
				if (!this.response && request.reusedSocket && this.retriable) {
					// Most likely the local server closed an idle connection just as we used it.
					// Each try uses up one such connection, and a new one is not tried again.
					this.request = this.sendRequest();
					this.request.end();
					return;
				}
				const code = this.response
					? ResetCode.CANCELLED
					: isParseError(error)
						? ResetCode.INVALID_RESPONSE
						: ResetCode.UNREACHABLE;
				this.failLocally(code, describeError(error));
			}
		});
		// Nobody asked to switch protocols, so there is nothing to pass on.
		request.on("upgrade", (_response, socket) => {
			socket.destroy();
			this.failLocally(ResetCode.INVALID_RESPONSE, "it switched protocols without being asked");
		});
		return request;
	}

	/** Whether sending the request twice does no harm. */
	private get retriable(): boolean {
		return !this.open.hasBody && RETRIED_METHODS.has(this.open.method);
	}

	private failLocally(code: ResetCode, reason: string): void {
		this.context.send(this.id, resetKind(code, `local server: ${reason}`));
		this.finish(502, reason);
	}

	receive(kind: ReceivedKind): void {
		switch (kind.case) {
			case "data": {
				const request = this.request;
				const bytes = kind.value.byteLength;
				// Return the window once the bytes are handed to the local socket.
				request?.write(kind.value, () => {
					if (!this.finished) {
						const grant = this.window.delivered(bytes, request.writableLength === 0);
						if (grant > 0) {
							this.context.send(this.id, { case: "window", value: { bytes: grant } });
						}
					}
				});
				return;
			}
			case "end":
				this.requestEnded = true;
				this.request?.end();
				return;
			case "reset":
				this.abort();
				this.finish(499);
				return;
			case "window":
				this.sendCredit += kind.value.bytes;
				this.wakeSender?.();
				return;
			default:
				throw new ProtocolError(`unexpected ${kind.case} for an HTTP stream`);
		}
	}

	abort(): void {
		this.finished = true;
		this.window.release();
		this.request?.destroy();
		this.response?.destroy();
		this.wakeSender?.();
	}

	private async respond(response: http.IncomingMessage): Promise<void> {
		this.response = response;
		const status = response.statusCode ?? 0;
		if (!isValidStatus(status)) {
			this.abort();
			this.failLocally(ResetCode.INVALID_RESPONSE, `invalid status ${status}`);
			return;
		}
		const hasBody = responseHasBody(this.open.method, status);
		const headers = toPublicResponseHeaders(
			stripHopByHop(fromRawHeaders(response.rawHeaders)),
			this.context.publicOrigin,
			this.context.target,
		);
		this.context.send(this.id, { case: "head", value: { status, headers: toFrameHeaders(headers), hasBody } });
		if (!hasBody) {
			response.resume();
			this.finish(status);
			return;
		}
		try {
			// Async iteration pauses the local response while we wait for window.
			for await (const chunk of response as AsyncIterable<Buffer>) {
				for (let offset = 0; offset < chunk.byteLength; offset += MAX_CHUNK_BYTES) {
					const part = chunk.subarray(offset, offset + MAX_CHUNK_BYTES);
					while (!this.finished && this.sendCredit < part.byteLength) {
						await new Promise<void>((resolve) => {
							this.wakeSender = resolve;
						});
					}
					if (this.finished) {
						return;
					}
					this.sendCredit -= part.byteLength;
					this.context.send(this.id, { case: "data", value: part });
				}
			}
			if (!this.finished) {
				this.context.send(this.id, { case: "end", value: {} });
				this.finish(status);
			}
		} catch (error) {
			if (!this.finished) {
				this.context.send(this.id, resetKind(ResetCode.CANCELLED, `local response failed: ${String(error)}`));
				this.finish(status);
			}
		}
	}

	private finish(status: number, error?: string): void {
		this.finished = true;
		this.window.release();
		this.wakeSender?.();
		if (!this.requestEnded) {
			// The local server answered before reading the whole body; the rest will never be sent.
			this.request?.destroy();
		}
		this.context.remove(this.id);
		this.context.log({
			method: this.open.method,
			path: this.open.path,
			status,
			durationMs: Date.now() - this.startedAt,
			websocket: false,
			...(error === undefined ? {} : { error }),
		});
	}
}

/** One public WebSocket bridged to a WebSocket on the local server. */
class WebSocketStream implements Stream {
	private readonly context: StreamContext;
	private readonly id: number;
	private readonly open: Open;
	private readonly startedAt = Date.now();
	private socket: WebSocket | null = null;
	private settled = false;
	private ended = false;
	/** Messages from the local server not yet written to the tunnel. */
	private unflushed = 0;

	constructor(context: StreamContext, id: number, open: Open) {
		this.context = context;
		this.id = id;
		this.open = open;
	}

	start(): void {
		const { target, publicOrigin, send } = this.context;
		// Concatenate instead of resolving: a path like `//other-host/` must never leave the target.
		const url = new URL(`${target.protocol === "https:" ? "wss:" : "ws:"}//${target.host}${this.open.path}`);
		if (url.host !== target.host) {
			throw new Error("request path escapes the target");
		}
		// Without a prototype, or a header named "constructor" would find something there.
		const requestHeaders: Record<string, string> = Object.create(null);
		for (const [name, value] of toLocalRequestHeaders(fromFrameHeaders(this.open.headers), publicOrigin, target)) {
			const lower = name.toLowerCase();
			if (lower !== "host") {
				const previous = requestHeaders[lower];
				requestHeaders[lower] = previous === undefined ? value : `${previous}, ${value}`;
			}
		}
		const socket = new WebSocket(url, this.open.websocket?.protocols ?? [], {
			headers: requestHeaders,
			rejectUnauthorized: false,
			maxPayload: MAX_WEBSOCKET_MESSAGE_BYTES,
		});
		this.socket = socket;

		let responseHeaders: HeaderList = [];
		socket.on("upgrade", (response) => {
			responseHeaders = stripWebSocketHandshake(fromRawHeaders(response.rawHeaders));
		});
		socket.on("open", () => {
			send(this.id, {
				case: "head",
				value: { status: 101, headers: toFrameHeaders(responseHeaders), websocketProtocol: socket.protocol },
			});
			this.settle(101);
		});
		socket.on("unexpected-response", (_request, response) => {
			const status = response.statusCode ?? 502;
			const headers = toPublicResponseHeaders(
				stripHopByHop(fromRawHeaders(response.rawHeaders), ["content-length"]),
				publicOrigin,
				target,
			);
			send(this.id, { case: "head", value: { status, headers: toFrameHeaders(headers) } });
			response.resume();
			this.settle(status);
			this.end();
			socket.terminate();
		});
		socket.on("message", (data, isBinary) => {
			if (this.ended) {
				return;
			}
			// One batch at a time: what the tunnel has not taken stays in TCP and holds back the local server.
			socket.pause();
			this.unflushed++;
			const bytes = toBytes(data);
			send(this.id, isBinary ? { case: "binary", value: bytes } : { case: "text", value: bytes.toString() }, () => {
				this.unflushed--;
				if (this.unflushed === 0) {
					socket.resume();
				}
			});
		});
		socket.on("close", (code, reason) => {
			if (!this.ended) {
				send(this.id, { case: "close", value: { code, reason: reason.toString() } });
				this.end();
			}
		});
		socket.on("error", (error) => {
			if (this.ended) {
				return;
			}
			if (this.settled) {
				send(this.id, { case: "close", value: { code: 1011, reason: error.message } });
			} else {
				const reason = describeError(error);
				send(this.id, resetKind(ResetCode.UNREACHABLE, `local server: ${reason}`));
				this.settle(502, reason);
			}
			this.end();
			socket.terminate();
		});
	}

	receive(kind: ReceivedKind): void {
		switch (kind.case) {
			case "text":
			case "binary":
				if (this.socket?.readyState === WebSocket.OPEN) {
					// A string goes as a text message, bytes as a binary one.
					this.socket.send(kind.value);
					if (this.socket.bufferedAmount > MAX_LOCAL_QUEUE_BYTES) {
						this.context.send(this.id, {
							case: "close",
							value: { code: 1013, reason: "local server is not reading" },
						});
						this.end();
						this.socket.terminate();
					}
				}
				return;
			case "close": {
				const { code, reason } = kind.value;
				this.end();
				this.socket?.close(sendableCloseCode(code), sendableCloseReason(reason));
				// The local server's close frame is behind whatever we stopped reading.
				this.socket?.resume();
				return;
			}
			case "reset":
				this.settle(499);
				this.end();
				this.socket?.terminate();
				return;
			default:
				throw new ProtocolError(`unexpected ${kind.case} for a WebSocket stream`);
		}
	}

	abort(): void {
		this.ended = true;
		this.socket?.terminate();
	}

	private settle(status: number, error?: string): void {
		if (this.settled) {
			return;
		}
		this.settled = true;
		this.context.log({
			method: "GET",
			path: this.open.path,
			status,
			durationMs: Date.now() - this.startedAt,
			websocket: true,
			...(error === undefined ? {} : { error }),
		});
	}

	private end(): void {
		if (!this.ended) {
			this.ended = true;
			this.context.remove(this.id);
		}
	}
}

/** Node's parser could make nothing of what the local server sent. */
function isParseError(error: NodeJS.ErrnoException): boolean {
	return error.code?.startsWith("HPE_") ?? false;
}

export function describeError(error: unknown): string {
	const { message, code } = error as NodeJS.ErrnoException;
	// "localhost" is tried as IPv4 and IPv6, and the error for both together has no message.
	return message || code || String(error);
}

function toBytes(data: RawData): Buffer {
	if (Array.isArray(data)) {
		return Buffer.concat(data);
	}
	return data instanceof ArrayBuffer ? Buffer.from(data) : data;
}
