import { env } from "node:process";

import { bindings, defineConfig, triggers } from "cf/config";

import * as entrypoint from "./src/index.ts" with { type: "cf-worker" };

export default defineConfig(({ mode }) => {
	const production = mode === "production";
	const apiDomain = production ? required("API_DOMAIN") : undefined;
	const tunnelDomain = production ? required("TUNNEL_DOMAIN") : (env.TUNNEL_DOMAIN ?? "localhost:8787");

	return {
		worker: {
			name: "hostc-gateway",
			entrypoint,
			compatibilityDate: "2026-11-27",
			workersDev: false,
			env: {
				TUNNEL_DOMAIN: bindings.text(tunnelDomain),
				// By name: the server of an old protocol is no longer in this repository's main branch.
				V7: bindings.worker({ worker: "hostc-tunnel" }),
				PROTOCOLS: bindings.analyticsEngineDataset({ name: "hostc_protocols" }),
			},
			// Explicit zones are required by accounts with SSL for SaaS.
			// NO_ROUTES is for the first deploy, while another Worker still has them; see docs/gateway.md.
			triggers:
				apiDomain && !env.NO_ROUTES
					? [
							triggers.fetch({ pattern: `${apiDomain}/api/*`, zone: env.API_ZONE ?? apiDomain }),
							triggers.fetch({ pattern: `*.${tunnelDomain}/*`, zone: env.TUNNEL_ZONE ?? tunnelDomain }),
						]
					: [],
			observability: {
				enabled: true,
				logs: { enabled: true, invocationLogs: false, persist: true, headSamplingRate: 1 },
				traces: { enabled: false },
				issues: { enabled: true },
			},
		},
	};
});

function required(name: string): string {
	const value = env[name];
	if (!value) {
		throw new Error(`${name} is required in production mode.`);
	}
	return value;
}
