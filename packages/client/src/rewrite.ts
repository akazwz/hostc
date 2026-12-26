import type { HeaderList, Open } from "@hostc/protocol";

/**
 * Makes a public request look like it was made to the local server directly,
 * so dev servers that check Host or Origin (Vite, Next.js) accept it.
 */
export function toLocalRequestHeaders(headers: HeaderList, publicOrigin: string, target: URL): HeaderList {
	const result: HeaderList = [["host", target.host]];
	for (const [name, value] of headers) {
		const lower = name.toLowerCase();
		if (lower === "host") {
			continue;
		}
		if (lower === "origin" && value === publicOrigin) {
			result.push([name, target.origin]);
			continue;
		}
		if (lower === "referer" && (value === publicOrigin || value.startsWith(`${publicOrigin}/`))) {
			result.push([name, target.origin + value.slice(publicOrigin.length)]);
			continue;
		}
		result.push([name, value]);
	}
	return result;
}

/**
 * Says where the body of a request ends. Node doesn't for a DELETE, GET or OPTIONS without a length, and the
 * local server would then read the body as the next request on that connection.
 */
export function frameBody(headers: HeaderList, hasBody: boolean): HeaderList {
	if (!hasBody) {
		// A length without a body would make the local server wait for the next request as if it were the body.
		return headers.filter((header) => !isLength(header) || header[1] === "0");
	}
	return headers.some(isLength) ? headers : [...headers, ["transfer-encoding", "chunked"]];
}

function isLength([name]: HeaderList[number]): boolean {
	return name.toLowerCase() === "content-length";
}

/** Points redirects at the local server back at the public URL. */
export function toPublicResponseHeaders(headers: HeaderList, publicOrigin: string, target: URL): HeaderList {
	const localOrigins = localOriginsFor(target);
	return headers.map(([name, value]) => {
		if (name.toLowerCase() !== "location") {
			return [name, value];
		}
		// Parsed as browsers do, so only the origin changes and `http://localhost:3000@evil.example` is not local.
		const authority = LOCATION_AUTHORITY.exec(value)?.[0];
		const origin = authority && URL.parse(value, target.href)?.origin;
		if (authority && origin && localOrigins.includes(origin)) {
			return [name, publicOrigin + value.slice(authority.length)];
		}
		return [name, value];
	});
}

/** The start of a Location that names a host: `http://host`, `//host`. Browsers read `\\` as `/` here. */
const LOCATION_AUTHORITY = /^(?:[a-z][a-z0-9+.-]*:)?[\\/]{2,}[^\\/?#]*/i;

/** `http://localhost:3000` is also reachable as 127.0.0.1 and [::1]; apps redirect to any of them. */
function localOriginsFor(target: URL): string[] {
	const origins = new Set([target.origin]);
	const loopback = ["localhost", "127.0.0.1", "[::1]"];
	if (loopback.includes(target.hostname)) {
		for (const host of loopback) {
			origins.add(`${target.protocol}//${host}${target.port ? `:${target.port}` : ""}`);
		}
	}
	return [...origins];
}

/** Node's rawHeaders format: `[name, value, name, value, ...]`. */
export function fromRawHeaders(raw: string[]): HeaderList {
	const result: HeaderList = [];
	for (let index = 0; index + 1 < raw.length; index += 2) {
		result.push([raw[index] as string, raw[index + 1] as string]);
	}
	return result;
}

export function toRawHeaders(headers: HeaderList): string[] {
	return headers.flat();
}

/** Node keeps a header's bytes as one character each, whatever their encoding, so nothing is lost either way. */
export function fromFrameHeaders(headers: Open["headers"]): HeaderList {
	return headers.map(({ name, value }) => [name, Buffer.from(value).toString("latin1")]);
}

export function toFrameHeaders(headers: HeaderList): { name: string; value: Uint8Array<ArrayBuffer> }[] {
	return headers.map(([name, value]) => ({ name, value: Buffer.from(value, "latin1") }));
}
