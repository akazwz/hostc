import {
	type Frame,
	type FrameKind,
	GrowingWindow,
	type Head,
	isValidStatus,
	MAX_CHUNK_BYTES,
	MAX_STREAM_WINDOW_BYTES,
	ProtocolError,
	ResetCode,
	resetKind,
	RESPONSE_TIMEOUT_MS,
	responseHasBody,
	STREAM_WINDOW_BYTES,
	type WindowBudget,
} from "@hostc/protocol";

import { forwardedRequestHeaders, fromFrameHeaders, publicResponseHeaders, toFrameHeaders } from "./headers.ts";
import { type PageOptions, pages } from "./pages.ts";

/** What a visitor sees when the client gives up a request. Anything else: the local server is unavailable. */
const RESET_PAGES: Partial<Record<ResetCode, PageOptions>> = {
	[ResetCode.TIMEOUT]: pages.timeout,
	[ResetCode.INVALID_RESPONSE]: pages.invalidResponse,
};

/** What a stream needs from its tunnel. */
export type HttpStreamContext = {
	send: (streamId: number, kind: FrameKind) => void;
	/** Counts body bytes in either direction. Throws `LimitReached`. */
	addBytes: (bytes: number) => void;
	/** The upload stopped because `addBytes` threw. */
	uploadRefused: (error: unknown) => void;
	/** The response failed after it had started, so nobody else will count the error. */
	failedLate: (page: PageOptions) => void;
	/** The stream is over and its place is free. */
	closed: (streamId: number) => void;
	/** Response window beyond STREAM_WINDOW_BYTES, shared by the streams of the tunnel. */
	windowBudget: WindowBudget;
};

/** A visitor's request in flight. Lives only in memory: the object stays awake while it runs. */
export class HttpStream {
	/** The response, or the page to show instead. */
	readonly answer: Promise<Response | PageOptions>;
	private settle!: (answer: Response | PageOptions) => void;
	/** Runs from the request, or the last of its body, until the head. */
	private responseTimer: ReturnType<typeof setTimeout>;
	private lastProgress = Date.now();
	/** Uploaded since `lastProgress`. */
	private unmarkedBytes = 0;
	private readonly method: string;
	private readonly context: HttpStreamContext;
	private readonly id: number;
	private done = false;

	/** Request body bytes the client can still take. */
	private sendCredit = STREAM_WINDOW_BYTES;
	private wakeUpload: (() => void) | null = null;
	private uploading: boolean;

	/** Response body bytes the client may still send. */
	private receiveCredit = STREAM_WINDOW_BYTES;
	/** Response window granted to the client, widened while it holds the response back. */
	private readonly window: GrowingWindow;
	private headReceived = false;
	/** Where the response body goes. A write is done once the visitor has taken it. */
	private body: WritableStreamDefaultWriter<Uint8Array> | null = null;
	private bodyEnded = false;
	/** Pieces of the body the visitor has not taken yet. */
	private queued = 0;

	constructor(context: HttpStreamContext, id: number, request: Request) {
		this.context = context;
		this.id = id;
		this.window = new GrowingWindow(context.windowBudget);
		this.uploading = request.body !== null;
		this.answer = new Promise((resolve) => {
			this.settle = (answer) => {
				clearTimeout(this.responseTimer);
				resolve(answer);
			};
		});
		this.method = request.method;
		this.responseTimer = setTimeout(this.checkProgress, RESPONSE_TIMEOUT_MS);

		const url = new URL(request.url);
		const value = {
			method: request.method,
			path: url.pathname + url.search,
			headers: toFrameHeaders(forwardedRequestHeaders(request.headers)),
			hasBody: this.uploading,
		};
		context.send(id, { case: "open", value });
		if (request.body) {
			void this.upload(request.body);
		}
		request.signal.addEventListener("abort", this.visitorLeft);
	}

	receive(kind: Frame["kind"]): void {
		switch (kind.case) {
			case "head":
				return this.receiveHead(kind.value);
			case "data":
				return this.receiveData(kind.value);
			case "end":
				return this.receiveEnd();
			case "window":
				this.sendCredit += kind.value.bytes;
				if (this.sendCredit > MAX_STREAM_WINDOW_BYTES) {
					throw new ProtocolError("window too large");
				}
				this.wakeUpload?.();
				return;
			case "reset":
				return this.fail(RESET_PAGES[kind.value.code] ?? pages.upstreamFailed);
			case undefined:
				// A kind of a newer client.
				return;
			default:
				throw new ProtocolError(`unexpected ${kind.case} for an HTTP stream`);
		}
	}

	/** Gives up the stream and tells the client. */
	reset(code: ResetCode, reason: string, page: PageOptions = pages.upstreamFailed): void {
		if (!this.done) {
			this.context.send(this.id, resetKind(code, reason));
			this.fail(page);
		}
	}

	/** Gives up the stream without telling the client: it did so itself, or it is gone. */
	fail(page: PageOptions, visitorLeft = false): void {
		if (this.done) {
			return;
		}
		if (this.headReceived && !visitorLeft) {
			this.context.failedLate(page);
		}
		this.settle(page);
		this.body?.abort(new Error(page.title)).catch(() => {});
		this.close();
	}

	private receiveHead(head: Head): void {
		if (this.headReceived) {
			throw new ProtocolError("duplicate head");
		}
		let headers: Headers;
		try {
			// Built here because the runtime rejects header names and values it cannot send.
			headers = publicResponseHeaders(fromFrameHeaders(head.headers));
			if (!isValidStatus(head.status) || head.status < 200) {
				throw new Error("not a final status");
			}
		} catch {
			// A bad response from one local request fails that request, not the whole tunnel.
			this.reset(ResetCode.INVALID_RESPONSE, "invalid response head", pages.invalidResponse);
			return;
		}
		this.headReceived = true;
		if (!head.hasBody || !responseHasBody(this.method, head.status)) {
			this.settle(new Response(null, { status: head.status, headers }));
			this.finish();
			return;
		}

		// With its length known, the visitor sees how far a download is.
		const length = headers.get("content-length");
		headers.delete("content-length");
		const { readable, writable } = isLength(length)
			? new FixedLengthStream(Number(length))
			: new IdentityTransformStream();
		this.body = writable.getWriter();
		this.body.closed.catch(this.visitorLeft);
		this.settle(
			new Response(readable, {
				status: head.status,
				headers,
				// Compressed bodies from the local server are passed through untouched.
				encodeBody: headers.has("content-encoding") ? "manual" : "automatic",
			}),
		);
	}

	private receiveData(data: Uint8Array): void {
		if (!this.body || this.bodyEnded) {
			throw new ProtocolError("unexpected response body frame");
		}
		if (data.byteLength > this.receiveCredit) {
			throw new ProtocolError("response body exceeded the flow control window");
		}
		this.context.addBytes(data.byteLength);
		this.receiveCredit -= data.byteLength;
		this.queued += 1;
		// It is a view of its packet. A small piece must not keep a large packet in memory until the visitor takes it.
		const piece = data.byteLength * 2 < data.buffer.byteLength ? data.slice() : data;
		this.body.write(piece).then(() => {
			this.queued -= 1;
			if (this.done || this.bodyEnded) {
				return;
			}
			// Nothing left queued: the visitor has taken everything that arrived.
			const grant = this.window.delivered(data.byteLength, this.queued === 0);
			if (grant > 0) {
				this.receiveCredit += grant;
				this.context.send(this.id, { case: "window", value: { bytes: grant } });
			}
		}, this.visitorLeft);
	}

	private receiveEnd(): void {
		if (!this.body || this.bodyEnded) {
			throw new ProtocolError("unexpected end of a response body");
		}
		this.bodyEnded = true;
		this.body.close().then(
			() => this.finish(),
			() => this.fail(pages.upstreamFailed),
		);
	}

	private readonly visitorLeft = (): void => {
		if (!this.done) {
			this.context.send(this.id, resetKind(ResetCode.CANCELLED, "public client went away"));
			this.fail(pages.upstreamFailed, true);
		}
	};

	/** Not for every byte: a trickle would hold one of the tunnel's few streams for as long as it likes. */
	private markProgress(): void {
		this.lastProgress = Date.now();
		this.unmarkedBytes = 0;
	}

	/** A long upload is no reason to give up: most local servers answer only once they have all of it. */
	private readonly checkProgress = (): void => {
		const left = this.lastProgress + RESPONSE_TIMEOUT_MS - Date.now();
		if (left > 0) {
			this.responseTimer = setTimeout(this.checkProgress, left);
			return;
		}
		this.reset(ResetCode.TIMEOUT, "response timeout", pages.timeout);
	};

	/** The whole response has gone to the visitor. */
	private finish(): void {
		if (this.done) {
			return;
		}
		if (this.uploading) {
			// The local server answered without reading the whole request body.
			this.context.send(this.id, resetKind(ResetCode.CANCELLED, "response finished"));
		}
		this.close();
	}

	private close(): void {
		this.done = true;
		this.window.release();
		this.wakeUpload?.();
		this.context.closed(this.id);
	}

	/** Streams the request body to the client, never exceeding the granted window. */
	private async upload(body: ReadableStream<Uint8Array>): Promise<void> {
		// A default reader hands out 4 KiB at a time, and a frame that small costs as much as a full one.
		const reader = body.getReader({ mode: "byob" });
		let buffer = new ArrayBuffer(MAX_CHUNK_BYTES);
		try {
			for (;;) {
				// Whatever has arrived, up to the size of the buffer: it doesn't wait for more.
				const { done, value } = await reader.read(new Uint8Array(buffer));
				if (done) {
					break;
				}
				while (!this.done && this.sendCredit < value.byteLength) {
					await new Promise<void>((resolve) => {
						this.wakeUpload = resolve;
					});
				}
				if (this.done) {
					await reader.cancel();
					return;
				}
				try {
					this.context.addBytes(value.byteLength);
				} catch (error) {
					await reader.cancel();
					this.context.uploadRefused(error);
					return;
				}
				this.sendCredit -= value.byteLength;
				this.unmarkedBytes += value.byteLength;
				if (this.unmarkedBytes >= MAX_CHUNK_BYTES) {
					this.markProgress();
				}
				this.context.send(this.id, { case: "data", value });
				// The packet has its own copy of the bytes.
				buffer = value.buffer;
			}
			this.uploading = false;
			this.markProgress();
			if (!this.done) {
				this.context.send(this.id, { case: "end", value: {} });
			}
		} catch {
			this.reset(ResetCode.CANCELLED, "public request body failed");
		}
	}
}

function isLength(value: string | null): value is string {
	return value !== null && /^\d+$/.test(value) && Number.isSafeInteger(Number(value));
}
