import {
	type CreateTunnelResponse,
	decodeFrames,
	encodeFrame,
	type Frame,
	type FrameKind,
	type HeaderList,
	PROTOCOL_HEADER,
	PROTOCOL_VERSION,
} from "@hostc/protocol";
import { SELF } from "cloudflare:test";

export const API = "https://api.test";
export const PROTOCOL = { [PROTOCOL_HEADER]: String(PROTOCOL_VERSION) };

let clients = 0;

/** Each call looks like a different client IP, so tests stay under the creation rate limit. */
export async function createTunnel(): Promise<CreateTunnelResponse> {
	clients += 1;
	const response = await SELF.fetch(`${API}/api/tunnels`, {
		method: "POST",
		headers: { ...PROTOCOL, "cf-connecting-ip": `10.0.${Math.floor(clients / 256)}.${clients % 256}` },
	});
	if (response.status !== 201) {
		throw new Error(`create failed: ${response.status} ${await response.text()}`);
	}
	return response.json();
}

export async function connect(tunnel: CreateTunnelResponse): Promise<FakeClient> {
	const response = await SELF.fetch(tunnel.connectUrl.replace(/^ws/, "http"), {
		headers: { upgrade: "websocket", authorization: `Bearer ${tunnel.token}`, ...PROTOCOL },
	});
	if (!response.webSocket) {
		throw new Error(`connect failed: ${response.status} ${await response.text()}`);
	}
	response.webSocket.accept();
	return new FakeClient(response.webSocket);
}

export function publicUrl(tunnel: CreateTunnelResponse, path = "/"): string {
	return tunnel.url.replace("http://", "https://") + path;
}

type Kind = Exclude<Frame["kind"], { case: undefined }>;
type ValueOf<K extends Kind["case"]> = Extract<Kind, { case: K }>["value"];

/** Plays the role of the hostc client over a real tunnel connection. */
export class FakeClient {
	readonly frames: Frame[] = [];
	readonly texts: string[] = [];
	closed: { code: number; reason: string } | null = null;
	private waiters: (() => void)[] = [];

	readonly ws: WebSocket;

	constructor(ws: WebSocket) {
		this.ws = ws;
		ws.binaryType = "arraybuffer";
		ws.addEventListener("message", (event) => {
			if (typeof event.data === "string") {
				this.texts.push(event.data);
			} else {
				this.frames.push(...decodeFrames(new Uint8Array(event.data as ArrayBuffer)));
			}
			this.notify();
		});
		ws.addEventListener("close", (event) => {
			this.closed = { code: event.code, reason: event.reason };
			this.notify();
		});
	}

	/** Removes and returns the first frame matching `predicate`, waiting for it if needed. */
	async next(predicate: (frame: Frame) => boolean = () => true, timeoutMs = 2000): Promise<Frame> {
		const deadline = Date.now() + timeoutMs;
		for (;;) {
			const index = this.frames.findIndex(predicate);
			if (index >= 0) {
				return this.frames.splice(index, 1)[0] as Frame;
			}
			if (Date.now() > deadline) {
				throw new Error(
					`timed out waiting for frame; have ${JSON.stringify(this.frames.map((f) => [f.kind.case, f.streamId]))}`,
				);
			}
			await this.wait(deadline - Date.now());
		}
	}

	/** The first frame of one kind, waiting for it if needed. */
	async nextOf<K extends Kind["case"]>(kind: K, timeoutMs?: number): Promise<{ streamId: number; value: ValueOf<K> }> {
		const frame = await this.next((each) => each.kind.case === kind, timeoutMs);
		return { streamId: frame.streamId, value: frame.kind.value as ValueOf<K> };
	}

	async waitUntil(check: () => boolean, timeoutMs = 2000): Promise<void> {
		const deadline = Date.now() + timeoutMs;
		while (!check()) {
			if (Date.now() > deadline) {
				throw new Error("timed out");
			}
			await this.wait(deadline - Date.now());
		}
	}

	send(streamId: number, kind: FrameKind): void {
		this.ws.send(encodeFrame(streamId, kind));
	}

	head(
		streamId: number,
		head: { status?: number; headers?: HeaderList; hasBody?: boolean; websocketProtocol?: string } = {},
	): void {
		const { headers = [], ...rest } = head;
		const value = {
			status: 200,
			hasBody: true,
			...rest,
			headers: headers.map(([name, text]) => ({ name, value: new TextEncoder().encode(text) })),
		};
		this.send(streamId, { case: "head", value });
	}

	private wait(ms: number): Promise<void> {
		return new Promise((resolve) => {
			const timer = setTimeout(resolve, Math.max(ms, 0));
			this.waiters.push(() => {
				clearTimeout(timer);
				resolve();
			});
		});
	}

	private notify(): void {
		const waiters = this.waiters;
		this.waiters = [];
		for (const waiter of waiters) {
			waiter();
		}
	}
}

export async function readAll(response: Response): Promise<Uint8Array> {
	return new Uint8Array(await response.arrayBuffer());
}
