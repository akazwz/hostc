/** Header names and values as text, for working on them. Each side turns them to and from the bytes of a frame. */
export type HeaderList = [name: string, value: string][];

const encoder = new TextEncoder();

/**
 * Close codes that may be sent in a close frame by an application.
 * Reserved codes (1005, 1006, 1015) and out-of-range values become 1000.
 */
export function sendableCloseCode(code: number | undefined): number {
	if (code === undefined) {
		return 1000;
	}
	// Same rule as the `ws` library: 1004, 1005, 1006 and 1015 are reserved.
	if (code >= 1000 && code <= 1014 && code !== 1004 && code !== 1005 && code !== 1006) {
		return code;
	}
	if (code >= 3000 && code <= 4999) {
		return code;
	}
	return 1000;
}

/** Close reasons are limited to 123 bytes of UTF-8. */
export function sendableCloseReason(reason: string | undefined): string {
	if (!reason) {
		return "";
	}
	let result = reason;
	while (encoder.encode(result).byteLength > 123) {
		result = result.slice(0, -1);
	}
	return result;
}

/** Whether a response to `method` with `status` carries a body (RFC 9110 §6.4.1). */
export function responseHasBody(method: string, status: number): boolean {
	return method !== "HEAD" && status >= 200 && status !== 204 && status !== 205 && status !== 304;
}

/**
 * Parses a Sec-WebSocket-Protocol header. Returns null when it is malformed:
 * subprotocols must be unique HTTP tokens (RFC 6455 §4.1).
 */
export function parseSubprotocols(header: string | null): string[] | null {
	if (!header) {
		return [];
	}
	const protocols = header.split(",").map((protocol) => protocol.trim());
	const valid = protocols.every((protocol) => /^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/.test(protocol));
	return valid && new Set(protocols).size === protocols.length ? protocols : null;
}
