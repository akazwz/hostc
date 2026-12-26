import { API_TUNNELS_PATH, PROTOCOL_HEADER } from "@hostc/protocol";

/**
 * Stands in front of the tunnel servers, one Worker per protocol version, so that old clients keep working while a
 * new version is live. It passes requests on as they are and knows nothing else about a version: a server that is
 * frozen must never need a change because of this Worker.
 */
type Version = {
	protocol: string;
	server: (env: Env) => Fetcher;
	/** Visitors send no protocol version, so the id in the host has to tell. */
	ownsTunnel: (id: string) => boolean;
};

/** Newest first: it answers whatever names no version we have, such as a client that has to upgrade. */
const VERSIONS: [Version, ...Version[]] = [
	{ protocol: "7", server: (env) => env.V7, ownsTunnel: (id) => id.length === 16 },
];

export default {
	async fetch(request, env): Promise<Response> {
		const { host, pathname } = new URL(request.url);
		const suffix = `.${env.TUNNEL_DOMAIN.toLowerCase()}`;
		if (host.endsWith(suffix)) {
			const id = host.slice(0, -suffix.length);
			return (VERSIONS.find((version) => version.ownsTunnel(id)) ?? VERSIONS[0]).server(env).fetch(request);
		}
		const protocol = request.headers.get(PROTOCOL_HEADER);
		const version = VERSIONS.find((candidate) => candidate.protocol === protocol) ?? VERSIONS[0];
		const response = await version.server(env).fetch(request);
		if (pathname.startsWith(API_TUNNELS_PATH) && (response.status === 201 || response.status === 101)) {
			recordUse(env, version.protocol, response.status === 201 ? "create" : "connect");
		}
		return response;
	},
} satisfies ExportedHandler<Env>;

/** Tells when nobody uses a version any more. Counts tunnels, because scanners never stop sending requests. */
function recordUse(env: Env, protocol: string, action: "create" | "connect"): void {
	try {
		env.PROTOCOLS.writeDataPoint({ blobs: [protocol, action], indexes: [protocol] });
	} catch {
		// Counting must not fail a tunnel.
	}
}
