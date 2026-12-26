import {
	CLIENT_STALE_MS,
	CLOSE_LIMIT_REACHED,
	CLOSE_PROTOCOL_ERROR,
	CLOSE_REPLACED,
	CLOSE_SHUTDOWN,
	CONNECT_GRACE_MS,
	decodeFrames,
	encodeFrame,
	type Frame,
	type FrameKind,
	type Head,
	isValidStatus,
	MAX_WEBSOCKET_MESSAGE_BYTES,
	parseSubprotocols,
	PING,
	PONG,
	ProtocolError,
	RECONNECT_GRACE_MS,
	ResetCode,
	resetKind,
	RESPONSE_TIMEOUT_MS,
	responseHasBody,
	sendableCloseCode,
	sendableCloseReason,
	stripWebSocketHandshake,
	WindowBudget,
} from "@hostc/protocol";
import { DurableObject } from "cloudflare:workers";

import {
	forwardedRequestHeaders,
	fromFrameHeaders,
	publicResponseHeaders,
	toFrameHeaders,
	TUNNEL_MISSING_HEADER,
} from "./headers.ts";
import { HttpStream, type HttpStreamContext } from "./http-stream.ts";
import { FREE_LIMITS, limitsForTier, type PlanTier, type TunnelLimits } from "./limits.ts";
import { errorResponse, type PageOptions, pages } from "./pages.ts";
import { LimitReached, Usage, type UsageCounters } from "./usage.ts";

/** The Worker forwards authenticated connect requests to this URL. Public requests never have this host. */
export const CONNECT_URL = "http://hostc.internal/connect";
export type InitTunnelOptions = {
	tier?: PlanTier;
	limits?: Partial<TunnelLimits>;
};

const TUNNEL_KEY = "tunnel";
const USAGE_KEY = "usage";
type TunnelRecord = {
	createdAt: number;
	tier?: PlanTier;
	limits?: Partial<TunnelLimits>;
};

type TunnelState = {
	createdAt: number;
	tier: PlanTier;
	limits: TunnelLimits;
};

/**
 * Everything needed to route WebSocket traffic lives in socket attachments and
 * tags, so the object can hibernate while a tunnel or a public WebSocket is idle.
 */
type ClientAttachment = { kind: "client"; since: number; retired?: true; usage?: UsageCounters };
type PublicAttachment = { kind: "public"; stream: number };
type Attachment = ClientAttachment | PublicAttachment;

/** Public WebSocket upgrade waiting for the local server to accept or reject it. */
type PendingWebSocket = {
	offered: string[];
	settle: (response: Response) => void;
};

/** One Durable Object per tunnel. */
export class Tunnel extends DurableObject<Env> {
	private state: TunnelState | null = null;
	private usage = new Usage(FREE_LIMITS);
	private terminating = false;
	/** Found by `client()`. Not known after hibernation. */
	private currentClient: WebSocket | undefined;
	private readonly http = new Map<number, HttpStream>();
	private readonly pendingWebSockets = new Map<number, PendingWebSocket>();
	/** Requests waiting for a free stream, oldest first. Called with false when they should stop waiting. */
	private readonly waiting: ((free: boolean) => void)[] = [];
	/** Response window beyond STREAM_WINDOW_BYTES, shared by the streams of this tunnel. */
	private readonly windowBudget = new WindowBudget();

	constructor(ctx: DurableObjectState, env: Env) {
		super(ctx, env);
		// Heartbeats are answered by the runtime without waking the object.
		ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair(PING, PONG));
		// Load persisted state before handling fetch/webSocketMessage/alarm so WebSocket frames stay strictly ordered.
		void ctx.blockConcurrencyWhile(() => this.loadState());
	}

	/** Called by the Worker right after it picks a new tunnel id. */
	async init(options?: InitTunnelOptions): Promise<void> {
		const tier = options?.tier ?? "free";
		const limits: TunnelLimits = { ...limitsForTier(tier), ...options?.limits };
		const createdAt = Date.now();
		this.state = { createdAt, tier, limits };
		this.usage = new Usage(limits);
		this.terminating = false;
		await this.ctx.storage.put(TUNNEL_KEY, { createdAt, tier, limits } satisfies TunnelRecord);
		await this.ctx.storage.delete(USAGE_KEY);
		await this.ctx.storage.setAlarm(this.nextAlarmAt(CONNECT_GRACE_MS));
	}

	override async fetch(request: Request): Promise<Response> {
		const isConnect = request.url === CONNECT_URL;
		if (!this.state) {
			return this.missingResponse(request, isConnect);
		}
		const durationReason = this.durationLimitBreach();
		if (durationReason) {
			await this.terminateLimit(durationReason);
			return isConnect
				? this.missingResponse(request, true)
				: this.refuseLimit(request, request.headers.get("upgrade")?.toLowerCase() === "websocket");
		}
		if (isConnect) {
			return this.acceptClient();
		}
		const websocket = request.headers.get("upgrade")?.toLowerCase() === "websocket";
		try {
			return await (websocket ? this.proxyWebSocket(request) : this.proxyHttp(request));
		} catch (error) {
			await this.endOnLimit(error);
			return this.refuseLimit(request, websocket);
		}
	}

	override async alarm(): Promise<void> {
		const durationReason = this.durationLimitBreach();
		if (durationReason) {
			await this.terminateLimit(durationReason);
			return;
		}
		const client = this.client();
		if (client && !isStale(this.ctx, client)) {
			// Connected: check the heartbeat again later.
			await this.ctx.storage.setAlarm(this.nextAlarmAt(RECONNECT_GRACE_MS));
			return;
		}
		if (client) {
			// The connection looks open but the client stopped pinging.
			this.retire(client, 1001, "heartbeat timeout");
			await this.clientGone(1001);
			return;
		}
		await this.expire();
	}

	override async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
		if (!this.state || this.terminating) {
			return;
		}
		const durationReason = this.durationLimitBreach();
		if (durationReason) {
			await this.terminateLimit(durationReason);
			return;
		}
		try {
			// The current client's attachment says nothing new, and most messages are from there.
			const attachment = ws === this.currentClient ? null : attachmentOf(ws);
			if (attachment?.kind === "public") {
				this.usage.addMessage();
				this.fromPublic(ws, attachment.stream, message);
			} else if (ws === this.currentClient || ws === this.client()) {
				this.usage.addMessage();
				if (typeof message === "string") {
					// The runtime has answered the heartbeat already.
					throw new ProtocolError("unexpected text message");
				}
				for (const frame of decodeFrames(new Uint8Array(message))) {
					this.fromClient(frame);
				}
			}
			this.syncUsage();
		} catch (error) {
			if (error instanceof ProtocolError) {
				console.warn(JSON.stringify({ event: "client_protocol_error", error: error.message }));
				this.retire(ws, CLOSE_PROTOCOL_ERROR, error.message);
				await this.clientGone(CLOSE_PROTOCOL_ERROR);
				return;
			}
			await this.endOnLimit(error);
		}
	}

	override async webSocketClose(ws: WebSocket, code: number, reason: string): Promise<void> {
		await this.socketGone(ws, code, reason);
	}

	override async webSocketError(ws: WebSocket): Promise<void> {
		await this.socketGone(ws, 1006, "");
	}

	private async loadState(): Promise<void> {
		const stored = await this.ctx.storage.get([TUNNEL_KEY, USAGE_KEY]);
		const record = stored.get(TUNNEL_KEY) as TunnelRecord | undefined;
		if (!record) {
			return;
		}
		const tier = record.tier ?? "free";
		const limits: TunnelLimits = { ...limitsForTier(tier), ...record.limits };
		this.state = { createdAt: record.createdAt, tier, limits };
		this.usage = new Usage(limits, stored.get(USAGE_KEY) as Partial<UsageCounters> | undefined);
		for (const ws of this.ctx.getWebSockets("client")) {
			this.restoreUsage(attachmentOf(ws));
		}
	}

	private restoreUsage(attachment: Attachment | null): void {
		if (attachment?.kind === "client") {
			this.usage.restore(attachment.usage);
		}
	}

	private currentLimits(): TunnelLimits {
		return this.state?.limits ?? FREE_LIMITS;
	}

	private durationLimitBreach(): string | null {
		const state = this.state;
		if (!state || state.limits.maxDurationMs === null) {
			return null;
		}
		if (Date.now() < state.createdAt + state.limits.maxDurationMs) {
			return null;
		}
		return durationLimitReason(state.limits.maxDurationMs);
	}

	private nextAlarmAt(baseDelayMs: number): number {
		const candidate = Date.now() + baseDelayMs;
		const state = this.state;
		if (!state || state.limits.maxDurationMs === null) {
			return candidate;
		}
		return Math.min(candidate, state.createdAt + state.limits.maxDurationMs);
	}

	/**
	 * Keeps usage accurate across hibernation via client socket attachment (zero storage cost)
	 * and checkpoints to storage in coarse batches so reconnects cannot reset counters.
	 */
	private syncUsage(): void {
		if (!this.state || this.terminating) {
			return;
		}
		const client = this.client();
		const usage = client && this.usage.forAttachment();
		if (usage) {
			const attachment = attachmentOf(client);
			if (attachment?.kind === "client") {
				client.serializeAttachment({ ...attachment, usage } satisfies ClientAttachment);
			}
		}
		const stored = this.usage.forStorage();
		if (stored) {
			void this.ctx.storage.put(USAGE_KEY, stored);
		}
	}

	/** Ends the tunnel if `error` says it reached a limit. Throws any other error again. */
	private async endOnLimit(error: unknown): Promise<void> {
		if (!(error instanceof LimitReached)) {
			throw error;
		}
		await this.terminateLimit(error.message);
	}

	private async terminateLimit(reason: string): Promise<void> {
		if (this.terminating || !this.state) {
			return;
		}
		this.terminating = true;
		console.warn(
			JSON.stringify({
				event: "tunnel_limit_reached",
				tier: this.state.tier,
				reason,
				durationMs: Date.now() - this.state.createdAt,
				usage: this.usage.counters,
			}),
		);
		this.recordError("Limit reached", reason);
		const client = this.client();
		if (client) {
			this.retire(client, CLOSE_LIMIT_REACHED, reason);
		}
		await this.expire();
	}

	private missingResponse(request: Request, isConnect: boolean): Response {
		const response = isConnect
			? Response.json({ error: "Tunnel not found" }, { status: 404 })
			: errorResponse(request, pages.notFound);
		response.headers.set(TUNNEL_MISSING_HEADER, "1");
		return response;
	}

	private refuseLimit(request: Request, websocket: boolean): Response {
		const response = websocket
			? new Response(pages.limitReached.title, { status: pages.limitReached.status })
			: errorResponse(request, pages.limitReached);
		response.headers.set(TUNNEL_MISSING_HEADER, "1");
		return response;
	}

	private async socketGone(ws: WebSocket, code: number, reason: string): Promise<void> {
		// Complete the close handshake; hibernatable sockets are left in CLOSING otherwise.
		safeClose(ws, code, reason);
		const attachment = attachmentOf(ws);
		if (attachment?.kind === "public") {
			this.usage.forgetRate(attachment.stream);
			this.sendFrame(attachment.stream, { case: "close", value: { code, reason } });
			this.wakeWaiting();
			return;
		}
		if (attachment?.kind === "client" && !attachment.retired) {
			// If this very event woke the object, the socket was no longer among those of `loadState`.
			this.restoreUsage(attachment);
			this.currentClient = undefined;
			ws.serializeAttachment({ ...attachment, retired: true } satisfies ClientAttachment);
			await this.clientGone(code);
		}
	}

	// ---------------------------------------------------------------------------
	// Client connection

	private async acceptClient(): Promise<Response> {
		for (const old of this.ctx.getWebSockets("client")) {
			this.retire(old, CLOSE_REPLACED, "replaced by a new connection");
		}
		this.failAll();

		const [client, server] = Object.values(new WebSocketPair()) as [WebSocket, WebSocket];
		this.ctx.acceptWebSocket(server, ["client"]);
		server.serializeAttachment({
			kind: "client",
			since: Date.now(),
			usage: this.usage.counters,
		} satisfies ClientAttachment);
		await this.ctx.storage.setAlarm(this.nextAlarmAt(RECONNECT_GRACE_MS));
		return new Response(null, { status: 101, webSocket: client });
	}

	/** The current client socket, if any. */
	private client(): WebSocket | undefined {
		// Every frame asks for it, and reading attachments to find it costs more than the frame itself.
		if (this.currentClient?.readyState !== WebSocket.OPEN) {
			this.currentClient = this.findClient();
		}
		return this.currentClient;
	}

	private findClient(): WebSocket | undefined {
		return this.ctx.getWebSockets("client").find((ws) => {
			const attachment = attachmentOf(ws);
			return attachment?.kind === "client" && !attachment.retired && ws.readyState === WebSocket.OPEN;
		});
	}

	/** The current client, unless it has stopped answering heartbeats. */
	private async liveClient(): Promise<WebSocket | undefined> {
		const client = this.client();
		if (client && isStale(this.ctx, client)) {
			this.retire(client, 1001, "heartbeat timeout");
			await this.clientGone(1001);
			return undefined;
		}
		return client;
	}

	/** Marks a client socket as no longer current, then closes it. Its later events are ignored. */
	private retire(ws: WebSocket, code: number, reason: string): void {
		const attachment = attachmentOf(ws);
		if (attachment?.kind === "client") {
			this.currentClient = undefined;
			ws.serializeAttachment({ ...attachment, retired: true } satisfies ClientAttachment);
		}
		safeClose(ws, code, reason);
	}

	private async clientGone(code: number): Promise<void> {
		this.failAll();
		if (code === CLOSE_SHUTDOWN) {
			await this.expire();
			return;
		}
		if (this.state) {
			await this.ctx.storage.put(USAGE_KEY, this.usage.forStorage(true));
			await this.ctx.storage.setAlarm(this.nextAlarmAt(RECONNECT_GRACE_MS));
		}
	}

	private async expire(): Promise<void> {
		for (const ws of this.ctx.getWebSockets()) {
			this.retire(ws, 1001, "tunnel expired");
		}
		this.failAll();
		this.state = null;
		this.usage = new Usage(FREE_LIMITS);
		this.terminating = false;
		// Also deletes the alarm (compatibility date >= 2026-02-24).
		await this.ctx.storage.deleteAll();
	}

	/** Ends every stream. The client's local sockets and requests are gone with its connection. */
	private failAll(): void {
		for (const stream of this.http.values()) {
			stream.fail(pages.offline);
		}
		for (const [id, pending] of this.pendingWebSockets) {
			this.forgetPending(id);
			pending.settle(this.refuseWebSocket(pages.offline));
		}
		for (const ws of this.ctx.getWebSockets("public")) {
			safeClose(ws, 1001, "tunnel disconnected");
		}
	}

	private fromClient({ streamId: id, kind }: Frame): void {
		if (kind.case === "open") {
			throw new ProtocolError("open is server-to-client only");
		}
		const http = this.http.get(id);
		if (http) {
			http.receive(kind);
			return;
		}
		// A WebSocket, or a stream that has ended.
		switch (kind.case) {
			case "head":
				this.settleWebSocket(id, kind.value);
				return;
			case "text":
			case "binary": {
				const visitor = this.publicSocket(id);
				if (visitor?.readyState === WebSocket.OPEN) {
					this.usage.addPublicMessage(messageBytes(kind.value));
					if (this.usage.isFlooding(id)) {
						this.closeFlooding(visitor, id);
						return;
					}
					visitor.send(kind.value);
				}
				return;
			}
			case "close":
				this.closePublic(id, kind.value.code, kind.value.reason);
				return;
			case "reset": {
				const pending = this.pendingWebSockets.get(id);
				if (pending) {
					this.forgetPending(id);
					pending.settle(new Response("Local WebSocket unavailable", { status: 502 }));
					return;
				}
				this.closePublic(id, 1011, kind.value.reason);
			}
		}
	}

	private closeFlooding(ws: WebSocket, id: number): void {
		safeClose(ws, 1008, "too many messages");
		this.sendFrame(id, { case: "close", value: { code: 1008, reason: "too many messages" } });
	}

	private closePublic(id: number, code: number, reason: string): void {
		const visitor = this.publicSocket(id);
		if (visitor) {
			safeClose(visitor, code, reason);
		}
	}

	private sendFrame(id: number, kind: FrameKind): void {
		this.client()?.send(encodeFrame(id, kind));
	}

	private openPublicWebSockets(): WebSocket[] {
		return this.ctx.getWebSockets("public").filter((ws) => ws.readyState === WebSocket.OPEN);
	}

	private publicWebSocketCount(): number {
		return this.pendingWebSockets.size + this.openPublicWebSockets().length;
	}

	private streamCount(): number {
		// A public socket we are closing no longer carries a stream, and its waiters were already woken.
		return this.http.size + this.publicWebSocketCount();
	}

	/**
	 * Waits until the tunnel has a free stream. False when too many requests already wait, none frees
	 * up in time, or the visitor leaves. Bursts of module requests then wait instead of failing a page.
	 */
	private async freeStream(signal: AbortSignal): Promise<boolean> {
		if (signal.aborted || !this.state) {
			return false;
		}
		const { maxStreams, maxWaiting } = this.currentLimits();
		// Requests already waiting go first; this one goes too if a stream is left over.
		const leftOver = maxStreams - this.streamCount() - this.waiting.length;
		this.wakeWaiting();
		if (leftOver > 0) {
			return true;
		}
		if (this.waiting.length >= maxWaiting) {
			return false;
		}
		const deadline = Date.now() + RESPONSE_TIMEOUT_MS;
		let first = false;
		for (;;) {
			if (signal.aborted || !this.state) {
				return false;
			}
			const free = await new Promise<boolean>((resolve) => {
				const timer = setTimeout(() => settle(false), deadline - Date.now());
				const onAbort = () => settle(false);
				const settle = (value: boolean) => {
					clearTimeout(timer);
					signal.removeEventListener("abort", onAbort);
					const index = this.waiting.indexOf(settle);
					if (index >= 0) {
						this.waiting.splice(index, 1);
					}
					resolve(value);
				};
				signal.addEventListener("abort", onAbort, { once: true });
				// Woken but still full: keep its place at the front.
				if (first) {
					this.waiting.unshift(settle);
				} else {
					this.waiting.push(settle);
				}
			});
			if (!free || !this.state) {
				return false;
			}
			if (this.streamCount() < this.currentLimits().maxStreams) {
				return true;
			}
			first = true;
		}
	}

	/** Lets as many waiting requests go as there are free streams. They check again when they run. */
	private wakeWaiting(): void {
		const free = this.currentLimits().maxStreams - this.streamCount();
		if (free > 0 && this.waiting.length > 0) {
			for (const settle of this.waiting.slice(0, free)) {
				settle(true);
			}
		}
	}

	private forgetPending(id: number): void {
		if (this.pendingWebSockets.delete(id)) {
			this.wakeWaiting();
		}
	}

	// ---------------------------------------------------------------------------
	// Public HTTP

	private async proxyHttp(request: Request): Promise<Response> {
		if (!(await this.liveClient())) {
			return this.refuse(request, pages.offline);
		}
		if (!(await this.freeStream(request.signal))) {
			return this.state ? this.refuse(request, pages.busy) : this.missingResponse(request, false);
		}
		// The client or tunnel may have gone while the request waited.
		if (!this.state) {
			return this.missingResponse(request, false);
		}
		if (!this.client()) {
			return this.refuse(request, pages.offline);
		}

		if (request.signal.aborted) {
			return new Response(null, { status: 499 });
		}
		const id = this.usage.addRequest();
		this.syncUsage();
		const stream = new HttpStream(this.httpContext, id, request);
		this.http.set(id, stream);
		const answer = await stream.answer;
		return answer instanceof Response ? answer : this.refuse(request, answer);
	}

	private readonly httpContext: HttpStreamContext = {
		send: (id, kind) => this.sendFrame(id, kind),
		addBytes: (bytes) => {
			this.usage.addBytes(bytes);
			this.syncUsage();
		},
		uploadRefused: (error) => void this.endOnLimit(error),
		failedLate: (page) => this.countError(page),
		closed: (id) => {
			this.http.delete(id);
			this.wakeWaiting();
		},
		windowBudget: this.windowBudget,
	};

	/** Answers a request hostc could not serve. */
	private refuse(request: Request, page: PageOptions): Response {
		this.countError(page);
		return errorResponse(request, page);
	}

	private refuseWebSocket(page: PageOptions): Response {
		this.countError(page);
		return new Response(page.title, { status: page.status });
	}

	/** Without this, nobody learns that visitors get errors. Only the kind is kept: no URL, address or tunnel. */
	private countError(page: PageOptions): void {
		this.recordError(page.title);
	}

	private recordError(kind: string, detail?: string): void {
		try {
			this.env.ERRORS.writeDataPoint({
				blobs: detail ? [kind, detail] : [kind],
				indexes: [kind],
			});
		} catch {
			// Analytics Engine write limits must never fail a request.
		}
	}

	// ---------------------------------------------------------------------------
	// Public WebSockets

	private async proxyWebSocket(request: Request): Promise<Response> {
		const offered = parseSubprotocols(request.headers.get("sec-websocket-protocol"));
		if (!offered) {
			return new Response("Invalid Sec-WebSocket-Protocol header", { status: 400 });
		}
		if (!(await this.liveClient())) {
			return this.refuseWebSocket(pages.offline);
		}
		if (this.publicWebSocketCount() >= this.currentLimits().maxPublicWebSockets) {
			return this.refuseWebSocket(pages.tooManyWebSockets);
		}
		if (!(await this.freeStream(request.signal))) {
			return this.state ? this.refuseWebSocket(pages.busy) : this.missingResponse(request, false);
		}
		if (!this.state) {
			return this.missingResponse(request, false);
		}
		if (!this.client()) {
			return this.refuseWebSocket(pages.offline);
		}
		if (this.publicWebSocketCount() >= this.currentLimits().maxPublicWebSockets) {
			// It doesn't take the place it waited for.
			this.wakeWaiting();
			return this.refuseWebSocket(pages.tooManyWebSockets);
		}

		if (request.signal.aborted) {
			return new Response(null, { status: 499 });
		}
		const id = this.usage.addRequest();
		this.syncUsage();
		const accepted = new Promise<Response>((settle) => {
			this.pendingWebSockets.set(id, { offered, settle });
		});

		const url = new URL(request.url);
		this.sendFrame(id, {
			case: "open",
			value: {
				method: request.method,
				path: url.pathname + url.search,
				headers: toFrameHeaders(stripWebSocketHandshake(forwardedRequestHeaders(request.headers))),
				websocket: { protocols: offered },
			},
		});

		const onAbort = () => {
			const pending = this.pendingWebSockets.get(id);
			if (!pending) {
				return;
			}
			this.forgetPending(id);
			this.sendFrame(id, resetKind(ResetCode.CANCELLED, "public client went away"));
			pending.settle(new Response(null, { status: 499 }));
		};
		request.signal.addEventListener("abort", onAbort, { once: true });
		try {
			const response = await withTimeout(accepted, RESPONSE_TIMEOUT_MS);
			if (response) {
				return response;
			}
			this.forgetPending(id);
			this.sendFrame(id, resetKind(ResetCode.TIMEOUT, "response timeout"));
			return this.refuseWebSocket(pages.timeout);
		} finally {
			request.signal.removeEventListener("abort", onAbort);
		}
	}

	/**
	 * Runs inside the HEAD frame handler, so the public socket is accepted before
	 * any following DATA frame for this stream is processed.
	 */
	private settleWebSocket(id: number, head: Head): void {
		const pending = this.pendingWebSockets.get(id);
		if (!pending) {
			return;
		}
		// Becomes a public socket, or frees its stream.
		this.forgetPending(id);

		let headers: Headers;
		try {
			// Built here because the runtime rejects header names and values it cannot send.
			headers = publicResponseHeaders(stripWebSocketHandshake(fromFrameHeaders(head.headers)));
			if (!isValidStatus(head.status)) {
				throw new Error("invalid status");
			}
		} catch {
			this.sendFrame(id, resetKind(ResetCode.INVALID_RESPONSE, "invalid response head"));
			pending.settle(new Response("Invalid response from local server", { status: 502 }));
			return;
		}

		if (head.status !== 101) {
			const status = responseHasBody("GET", head.status) ? head.status : 502;
			pending.settle(new Response(null, { status, headers }));
			return;
		}
		if (head.websocketProtocol && !pending.offered.includes(head.websocketProtocol)) {
			this.sendFrame(id, resetKind(ResetCode.INVALID_RESPONSE, "server selected a subprotocol that was not offered"));
			pending.settle(new Response("Invalid WebSocket subprotocol", { status: 502 }));
			return;
		}

		try {
			// Only now: pages of a local server that is down keep trying, and that must not use up the tunnel.
			this.usage.addPublicWebSocket();
		} catch (error) {
			pending.settle(new Response(pages.limitReached.title, { status: pages.limitReached.status }));
			throw error;
		}
		const [client, server] = Object.values(new WebSocketPair()) as [WebSocket, WebSocket];
		this.ctx.acceptWebSocket(server, ["public", `s:${id}`]);
		server.serializeAttachment({ kind: "public", stream: id } satisfies PublicAttachment);
		if (head.websocketProtocol) {
			headers.set("sec-websocket-protocol", head.websocketProtocol);
		}
		pending.settle(new Response(null, { status: 101, webSocket: client, headers }));
	}

	private fromPublic(ws: WebSocket, id: number, message: string | ArrayBuffer): void {
		if (ws.readyState !== WebSocket.OPEN) {
			// We have closed it, and this was on its way.
			return;
		}
		if (!this.client()) {
			safeClose(ws, 1001, "tunnel disconnected");
			return;
		}
		const bytes = messageBytes(message);
		if (bytes > MAX_WEBSOCKET_MESSAGE_BYTES) {
			safeClose(ws, 1009, "message too big");
			this.sendFrame(id, { case: "close", value: { code: 1009, reason: "message too big" } });
			return;
		}
		this.usage.addPublicMessage(bytes);
		if (this.usage.isFlooding(id)) {
			this.closeFlooding(ws, id);
			return;
		}
		this.sendFrame(
			id,
			typeof message === "string"
				? { case: "text", value: message }
				: { case: "binary", value: new Uint8Array(message) },
		);
	}

	private publicSocket(id: number): WebSocket | undefined {
		return this.ctx.getWebSockets(`s:${id}`)[0];
	}
}

const utf8Encoder = new TextEncoder();

/** The size of a WebSocket message on the wire. */
function messageBytes(message: string | ArrayBuffer | Uint8Array): number {
	return typeof message === "string" ? utf8Encoder.encode(message).byteLength : message.byteLength;
}

function attachmentOf(ws: WebSocket): Attachment | null {
	return ws.deserializeAttachment() as Attachment | null;
}

function durationLimitReason(ms: number): string {
	if (ms >= 3_600_000 && ms % 3_600_000 === 0) {
		const hours = ms / 3_600_000;
		return `Tunnel ${hours}-hour duration limit reached.`;
	}
	return "Tunnel duration limit reached.";
}

function isStale(ctx: DurableObjectState, client: WebSocket): boolean {
	const attachment = attachmentOf(client);
	const lastSeen =
		ctx.getWebSocketAutoResponseTimestamp(client)?.getTime() ?? (attachment?.kind === "client" ? attachment.since : 0);
	return Date.now() - lastSeen > CLIENT_STALE_MS;
}

function safeClose(ws: WebSocket, code: number, reason: string): void {
	try {
		ws.close(sendableCloseCode(code), sendableCloseReason(reason));
	} catch {
		// Already closing or closed.
	}
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T | undefined> {
	return new Promise((resolve, reject) => {
		const timer = setTimeout(() => resolve(undefined), ms);
		promise.then(
			(value) => {
				clearTimeout(timer);
				resolve(value);
			},
			(error: unknown) => {
				clearTimeout(timer);
				reject(error);
			},
		);
	});
}
