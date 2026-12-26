import {
	CLIENT_STALE_MS,
	CLOSE_PROTOCOL_ERROR,
	type CreateTunnelResponse,
	decodeFrames,
	encodeFrames,
	type Frame,
	type FrameKind,
	HEARTBEAT_INTERVAL_MS,
	HEARTBEAT_TIMEOUT_MS,
	MAX_PACKET_FRAMES,
	type NewFrame,
	PACKET_BYTES,
	PING,
	ProtocolError,
	ResetCode,
	resetKind,
	WindowBudget,
} from "@hostc/protocol";
import { type RawData, WebSocket } from "ws";

import { apiHeaders, errorFromResponse, printable, TunnelError } from "./api.ts";
import { createStream, describeError, type RequestLog, type Stream } from "./streams.ts";

export type ConnectionOptions = {
	tunnel: CreateTunnelResponse;
	target: URL;
	userAgent?: string;
	onRequest: (entry: RequestLog) => void;
	/** Heartbeat timing; tests shorten it. */
	heartbeat?: { intervalMs: number; timeoutMs: number };
};

export type CloseInfo = { code: number; reason: string };

/** What a frame counts for besides its payload. Keeps a packet of small ones under MAX_PACKET_FRAMES. */
const FRAME_BYTES = PACKET_BYTES / MAX_PACKET_FRAMES;

/** A link slower than this may be taken for a dead one. */
const SLOWEST_LINK_BYTES_PER_SECOND = 32 * 1024;

/** One WebSocket session with the tunnel server. */
export class Connection {
	readonly closed: Promise<CloseInfo>;
	private readonly socket: WebSocket;
	private readonly options: ConnectionOptions;
	private readonly streams = new Map<number, Stream>();
	private readonly windowBudget = new WindowBudget();
	private readonly heartbeat: NodeJS.Timeout;
	private pongTimeout: NodeJS.Timeout | undefined;
	/** Sent since anything last arrived. */
	private unheardBytes = 0;
	private readonly publicOrigin: string;
	/** Frames of the packet being filled, see `send`. */
	private packet: NewFrame[] = [];
	private packetBytes = 0;
	private packetFlushed: (() => void)[] = [];

	static open(options: ConnectionOptions): Promise<Connection> {
		return new Promise((resolve, reject) => {
			const socket = new WebSocket(options.tunnel.connectUrl, {
				headers: { authorization: `Bearer ${options.tunnel.token}`, ...apiHeaders(options.userAgent) },
				perMessageDeflate: false,
				handshakeTimeout: 15_000,
			});
			socket.once("unexpected-response", (_request, response) => {
				let text = "";
				response.setEncoding("utf8");
				response.on("data", (chunk: string) => {
					text += chunk;
				});
				const fail = () => {
					reject(errorFromResponse(response.statusCode ?? 0, text));
					socket.terminate();
				};
				response.on("end", fail);
				response.on("error", fail);
			});
			socket.once("error", (error) => {
				reject(new TunnelError("network_error", `Could not connect: ${error.message}`, { cause: error }));
			});
			socket.once("open", () => {
				socket.removeAllListeners("error");
				resolve(new Connection(socket, options));
			});
		});
	}

	private constructor(socket: WebSocket, options: ConnectionOptions) {
		this.socket = socket;
		this.options = options;
		this.publicOrigin = new URL(options.tunnel.url).origin;
		let resolveClosed!: (info: CloseInfo) => void;
		this.closed = new Promise((resolve) => {
			resolveClosed = resolve;
		});

		socket.on("message", (data, isBinary) => {
			// Anything that arrives proves the connection works. The pong can wait behind megabytes of
			// a wide upload window when the link slows down, and waiting for it alone dropped the tunnel.
			clearTimeout(this.pongTimeout);
			this.pongTimeout = undefined;
			this.unheardBytes = 0;
			if (isBinary) {
				this.receive(data);
			}
		});
		socket.on("error", () => {
			// A close event always follows.
		});
		socket.on("close", (code, reason) => {
			clearInterval(this.heartbeat);
			clearTimeout(this.pongTimeout);
			for (const stream of this.streams.values()) {
				stream.abort();
			}
			this.streams.clear();
			resolveClosed({ code, reason: printable(reason.toString()) || closeDescription(code) });
		});

		// A connection that silently died (sleep, network change) never emits close; when nothing, not
		// even the pong, arrives after a ping, it is gone.
		const { intervalMs, timeoutMs } = options.heartbeat ?? {
			intervalMs: HEARTBEAT_INTERVAL_MS,
			timeoutMs: HEARTBEAT_TIMEOUT_MS,
		};
		this.heartbeat = setInterval(() => {
			socket.send(PING);
			// On a slow link the ping waits behind what was sent before it, much of it already in buffers of the system.
			const behindMs = (this.unheardBytes / SLOWEST_LINK_BYTES_PER_SECOND) * 1000;
			this.pongTimeout ??= setTimeout(() => socket.terminate(), Math.min(timeoutMs + behindMs, CLIENT_STALE_MS));
		}, intervalMs);
	}

	close(code: number, reason: string): void {
		this.flush();
		if (this.socket.readyState === WebSocket.OPEN || this.socket.readyState === WebSocket.CONNECTING) {
			this.socket.close(code, reason);
			setTimeout(() => this.socket.terminate(), 1000).unref();
		}
	}

	private receive(data: RawData): void {
		let frames: Frame[];
		try {
			frames = decodeFrames(
				Array.isArray(data) ? Buffer.concat(data) : data instanceof ArrayBuffer ? new Uint8Array(data) : data,
			);
		} catch (error) {
			this.close(CLOSE_PROTOCOL_ERROR, (error as Error).message);
			return;
		}
		for (const frame of frames) {
			try {
				this.dispatch(frame);
			} catch (error) {
				if (error instanceof ProtocolError) {
					this.close(CLOSE_PROTOCOL_ERROR, error.message);
					return;
				}
				// Whatever went wrong with one stream (bad input from the public side, a local socket error)
				// must not take down the CLI or the other streams.
				this.streams.get(frame.streamId)?.abort();
				this.streams.delete(frame.streamId);
				const reason = describeError(error);
				this.send(frame.streamId, resetKind(ResetCode.UNSPECIFIED, `hostc client error: ${reason}`));
				if (frame.kind.case === "open") {
					const { method, path, websocket } = frame.kind.value;
					this.options.onRequest({
						method,
						path,
						status: 502,
						durationMs: 0,
						websocket: websocket !== undefined,
						error: reason,
					});
				}
			}
		}
	}

	private dispatch(frame: Frame): void {
		const { streamId, kind } = frame;
		if (kind.case !== "open") {
			// Frames for streams that already ended are expected and ignored, as are kinds of a newer server.
			if (kind.case) {
				this.streams.get(streamId)?.receive(kind);
			}
			return;
		}
		if (this.streams.has(streamId)) {
			throw new ProtocolError(`stream ${streamId} is already open`);
		}
		const stream = createStream(
			{
				target: this.options.target,
				publicOrigin: this.publicOrigin,
				send: (id, reply, flushed) => this.send(id, reply, flushed),
				log: this.options.onRequest,
				remove: (id) => this.streams.delete(id),
				windowBudget: this.windowBudget,
			},
			streamId,
			kind.value,
		);
		this.streams.set(streamId, stream);
		stream.start();
	}

	/**
	 * Everything said while handling one batch of local events goes out as one packet: the head, body and end of
	 * a small response usually arrive together. Nothing waits longer than that.
	 */
	private send(streamId: number, kind: FrameKind, flushed?: () => void): void {
		// Never 0, so that a message of the largest size always gets a packet of its own.
		const bytes = FRAME_BYTES + payloadBytes(kind);
		if (this.packetBytes + bytes > PACKET_BYTES) {
			this.flush();
		}
		if (this.packet.length === 0) {
			setImmediate(() => this.flush());
		}
		this.packet.push({ streamId, kind });
		this.packetBytes += bytes;
		if (flushed) {
			this.packetFlushed.push(flushed);
		}
		if (this.packetBytes >= PACKET_BYTES) {
			this.flush();
		}
	}

	private flush(): void {
		const { packet, packetFlushed } = this;
		if (packet.length === 0) {
			return;
		}
		this.packet = [];
		this.packetBytes = 0;
		this.packetFlushed = [];
		if (this.socket.readyState === WebSocket.OPEN) {
			const bytes = encodeFrames(packet);
			this.unheardBytes += bytes.byteLength;
			this.socket.send(bytes, () => {
				for (const flushed of packetFlushed) {
					flushed();
				}
			});
		}
	}
}

/** Roughly how much a frame adds to its packet. Exact enough to stay well under what a message may hold. */
function payloadBytes(kind: FrameKind): number {
	switch (kind.case) {
		case "data":
		case "binary":
			return kind.value.byteLength;
		case "text":
			return Buffer.byteLength(kind.value);
		case "head":
			return (kind.value.headers ?? []).reduce(
				(sum, { name = "", value }) => sum + name.length + (value?.byteLength ?? 0),
				0,
			);
		default:
			return 0;
	}
}

function closeDescription(code: number): string {
	return code === 1006 ? "connection lost" : `closed with code ${code}`;
}
