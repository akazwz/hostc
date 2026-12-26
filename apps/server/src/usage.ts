import type { TunnelLimits } from "./limits.ts";

const RATE_WINDOW_MS = 10_000;

type Rate = { windowStart: number; previous: number; current: number };

const NOTHING = {
	/** HTTP requests and WebSocket handshakes. Also the id of the newest stream. */
	requests: 0,
	/** Messages that woke the object, from the client and from visitors. */
	totalFrames: 0,
	totalBytes: 0,
	publicWsConnections: 0,
	publicWsMessages: 0,
	publicWsBytes: 0,
};

export type UsageCounters = typeof NOTHING;

const COUNTERS = Object.keys(NOTHING) as (keyof UsageCounters)[];

/** How much may be lost when the object hibernates: what the client's attachment doesn't know yet. */
const ATTACHMENT_CHECKPOINT: Partial<UsageCounters> = {
	requests: 1,
	publicWsConnections: 1,
	publicWsMessages: 1,
	totalFrames: 16,
	totalBytes: 256 * 1024,
};

/** How much may be lost when the object is moved or crashes. Storage writes are billed, so these are coarse. */
const STORAGE_CHECKPOINT: Partial<UsageCounters> = {
	requests: 100,
	publicWsConnections: 10,
	publicWsMessages: 250,
	totalFrames: 1_000,
	totalBytes: 8 * 1024 * 1024,
};

/** The tunnel used up one of its limits and has to end. The message is for the person who runs the CLI. */
export class LimitReached extends Error {
	override name = "LimitReached";
}

/** What a tunnel has used, and where it was last written down. Each `add…` throws `LimitReached` over a limit. */
export class Usage {
	readonly counters: UsageCounters;
	private readonly limits: TunnelLimits;
	private stored: UsageCounters;
	private attached: UsageCounters;
	/** Messages of each public WebSocket in this 10 s window and the one before. Forgotten in hibernation. */
	private readonly rates = new Map<number, Rate>();

	constructor(limits: TunnelLimits, stored?: Partial<UsageCounters>) {
		this.limits = limits;
		this.stored = { ...NOTHING, ...stored };
		this.counters = { ...this.stored };
		this.attached = { ...this.stored };
	}

	/** Takes over what a client's attachment says, which may be ahead of storage after hibernation. */
	restore(attached: Partial<UsageCounters> | undefined): void {
		for (const key of COUNTERS) {
			this.counters[key] = Math.max(this.counters[key], attached?.[key] ?? 0);
			this.attached[key] = this.counters[key];
		}
	}

	/**
	 * Counts a request and returns the id of its stream. Ids only ever increase for the lifetime of the tunnel,
	 * including across hibernation, so a late frame can never be mistaken for a newer stream.
	 */
	addRequest(): number {
		this.add("requests", 1, this.limits.maxRequests, "Tunnel request limit reached.");
		return this.counters.requests;
	}

	addMessage(): void {
		this.add("totalFrames", 1, this.limits.maxTotalFrames, "Tunnel frame limit reached.");
	}

	addBytes(bytes: number): void {
		this.add("totalBytes", bytes, this.limits.maxBytes, "Tunnel transfer limit reached.");
	}

	addPublicWebSocket(): void {
		const { maxPublicWebSocketConnections } = this.limits;
		this.add("publicWsConnections", 1, maxPublicWebSocketConnections, "Tunnel WebSocket connection limit reached.");
	}

	addPublicMessage(bytes: number): void {
		const { maxPublicWebSocketMessages, maxPublicWebSocketBytes } = this.limits;
		this.addBytes(bytes);
		this.add("publicWsMessages", 1, maxPublicWebSocketMessages, "Tunnel WebSocket message limit reached.");
		this.add("publicWsBytes", bytes, maxPublicWebSocketBytes, "Tunnel WebSocket transfer limit reached.");
	}

	/**
	 * Counts a message of one public WebSocket, in either direction, and says whether it sends too many. That costs
	 * only the visitor their connection: a stranger must not be able to end the tunnel by flooding it.
	 */
	isFlooding(streamId: number, now = Date.now()): boolean {
		const limit = this.limits.maxPublicWebSocketMessagesPer10s;
		if (limit === null) {
			return false;
		}
		let rate = this.rates.get(streamId);
		if (!rate || now - rate.windowStart >= RATE_WINDOW_MS * 2) {
			rate = { windowStart: now, previous: 0, current: 0 };
			this.rates.set(streamId, rate);
		} else if (now - rate.windowStart >= RATE_WINDOW_MS) {
			rate.windowStart += RATE_WINDOW_MS;
			rate.previous = rate.current;
			rate.current = 0;
		}
		rate.current += 1;
		const intoWindow = Math.min(Math.max(now - rate.windowStart, 0), RATE_WINDOW_MS);
		return rate.previous * (1 - intoWindow / RATE_WINDOW_MS) + rate.current > limit;
	}

	/** The WebSocket has closed. */
	forgetRate(streamId: number): void {
		this.rates.delete(streamId);
	}

	/** The counters, if the client's attachment should have them now. */
	forAttachment(): UsageCounters | null {
		if (!isDue(this.counters, this.attached, ATTACHMENT_CHECKPOINT)) {
			return null;
		}
		this.attached = { ...this.counters };
		return this.attached;
	}

	/** The counters, if storage should have them now. */
	forStorage(force = false): UsageCounters | null {
		if (!force && !isDue(this.counters, this.stored, STORAGE_CHECKPOINT)) {
			return null;
		}
		this.stored = { ...this.counters };
		return this.stored;
	}

	private add(key: keyof UsageCounters, amount: number, limit: number | null, reason: string): void {
		this.counters[key] += amount;
		if (limit !== null && this.counters[key] > limit) {
			throw new LimitReached(reason);
		}
	}
}

function isDue(now: UsageCounters, before: UsageCounters, checkpoint: Partial<UsageCounters>): boolean {
	return COUNTERS.some((key) => now[key] - before[key] >= (checkpoint[key] ?? Number.POSITIVE_INFINITY));
}
