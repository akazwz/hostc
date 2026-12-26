import { describe, expect, it } from "vitest";

import gateway from "../src/index.ts";

type Handler = (request: Request, env: unknown) => Promise<Response>;

function setup(status = 200) {
	const forwarded: Request[] = [];
	const points: unknown[] = [];
	const env = {
		TUNNEL_DOMAIN: "tunnel.test",
		V7: {
			fetch: (request: Request) => {
				forwarded.push(request);
				return Promise.resolve(new Response("v7", { status }));
			},
		},
		PROTOCOLS: { writeDataPoint: (point: unknown) => points.push(point) },
	};
	const send = (url: string, init?: RequestInit) => {
		const request = new Request(url, init);
		return { request, response: (gateway.fetch as unknown as Handler)(request, env) };
	};
	return { send, forwarded, points };
}

describe("gateway", () => {
	it("passes a visitor's request on untouched and doesn't count it", async () => {
		const { send, forwarded, points } = setup(201);
		const { request, response } = send("https://abcdefghijkmnpqr.tunnel.test/api/tunnels");
		expect(await (await response).text()).toBe("v7");
		expect(forwarded[0]).toBe(request);
		expect(points).toEqual([]);
	});

	it("counts tunnels by protocol", async () => {
		const { send, points } = setup(201);
		await send("https://api.test/api/tunnels", { method: "POST", headers: { "hostc-protocol": "7" } }).response;
		expect(points).toEqual([{ blobs: ["7", "create"], indexes: ["7"] }]);
	});

	it.each([undefined, "6", "99", "constructor"])("lets the newest server answer protocol %s", async (protocol) => {
		const { send, forwarded, points } = setup(426);
		const headers: Record<string, string> = protocol ? { "hostc-protocol": protocol } : {};
		const { response } = send("https://api.test/api/tunnels", { method: "POST", headers });
		expect((await response).status).toBe(426);
		expect(forwarded).toHaveLength(1);
		expect(points).toEqual([]);
	});
});
