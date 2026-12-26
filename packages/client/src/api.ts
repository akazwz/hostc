import {
	API_TUNNELS_PATH,
	type CreateTunnelResponse,
	isCreateTunnelResponse,
	PROTOCOL_HEADER,
	PROTOCOL_VERSION,
} from "@hostc/protocol";

export type TunnelErrorCode =
	| "upgrade_required"
	| "rate_limited"
	| "limit_reached"
	| "tunnel_gone"
	| "replaced"
	| "unauthorized"
	| "server_error"
	| "network_error";

export class TunnelError extends Error {
	override name = "TunnelError";
	readonly code: TunnelErrorCode;

	constructor(code: TunnelErrorCode, message: string, options?: ErrorOptions) {
		super(message, options);
		this.code = code;
	}
}

export function apiHeaders(userAgent?: string): Record<string, string> {
	return { [PROTOCOL_HEADER]: String(PROTOCOL_VERSION), ...(userAgent && { "user-agent": userAgent }) };
}

const CREATE_TIMEOUT_MS = 15_000;

export async function createTunnel(server: string, userAgent?: string): Promise<CreateTunnelResponse> {
	// The deadline covers both response headers and the complete JSON body.
	const signal = AbortSignal.timeout(CREATE_TIMEOUT_MS);
	try {
		const response = await fetch(new URL(API_TUNNELS_PATH, server), {
			method: "POST",
			headers: apiHeaders(userAgent),
			signal,
		});
		if (response.status !== 201) {
			throw errorFromResponse(response.status, await response.text());
		}
		const body: unknown = await response.json();
		if (!isCreateTunnelResponse(body)) {
			throw new TunnelError("server_error", "The server returned an invalid tunnel");
		}
		return body;
	} catch (error) {
		if (error instanceof TunnelError) {
			throw error;
		}
		if (signal.aborted) {
			throw new TunnelError("network_error", `Creating a tunnel at ${server} timed out after 15 seconds. Try again.`, {
				cause: error,
			});
		}
		if (error instanceof SyntaxError) {
			throw new TunnelError("server_error", "The server returned an invalid tunnel", { cause: error });
		}
		throw new TunnelError("network_error", `Could not reach ${server}`, { cause: error });
	}
}

export function errorFromResponse(status: number, text: string): TunnelError {
	const message = errorMessage(text);
	switch (status) {
		case 426:
			return new TunnelError("upgrade_required", message ?? "This hostc version is not supported by the server.");
		case 429:
			return new TunnelError("rate_limited", message ?? "Too many requests. Try again in a minute.");
		case 401:
			return new TunnelError("unauthorized", message ?? "Invalid tunnel token");
		case 404:
			return new TunnelError("tunnel_gone", message ?? "Tunnel not found");
		default:
			return new TunnelError("server_error", `Server responded ${status}${message ? `: ${message}` : ""}`);
	}
}

/** What the server says went wrong. Anything but its own JSON, such as the HTML page of a proxy, helps nobody. */
function errorMessage(text: string): string | undefined {
	try {
		const { error } = JSON.parse(text) as { error?: unknown };
		return typeof error === "string" ? printable(error) : undefined;
	} catch {
		return undefined;
	}
}

/** Text of the server is printed in a terminal, where control characters are commands. */
export function printable(text: string): string {
	// oxlint-disable-next-line no-control-regex
	return text.replace(/[\u0000-\u001f\u007f-\u009f]+/g, " ").trim();
}
