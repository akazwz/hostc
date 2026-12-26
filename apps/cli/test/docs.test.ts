import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { FREE_LIMITS } from "../../server/src/limits.ts";
import { USAGE } from "../src/args.ts";

const ROOT = path.resolve(import.meta.dirname, "../../..");
const read = (file: string) => readFileSync(path.join(ROOT, file), "utf8");

// People and agents read these instead of --help, and nothing else keeps them in step with the CLI.
describe.each(["README.md", "README.zh-CN.md", "apps/cli/README.md"])("%s", (file) => {
	const text = read(file);

	it.each(USAGE.match(/--[a-z]+/g) ?? [])("documents %s", (flag) => {
		expect(text).toContain(flag);
	});
});

const HOUR_MS = 60 * 60_000;

describe("limits of a free tunnel", () => {
	const { maxStreams, maxWaiting, maxDurationMs, maxPublicWebSockets, maxRequests, maxPublicWebSocketMessages } =
		FREE_LIMITS;
	const hours = `${Number(maxDurationMs) / HOUR_MS}`;
	const all = [maxStreams, maxWaiting, maxPublicWebSockets, maxRequests, maxPublicWebSocketMessages].map((limit) =>
		Number(limit).toLocaleString("en-US"),
	);

	it.each(["README.md", "README.zh-CN.md", "apps/web/public/llms.txt"])("are in %s", (file) => {
		const text = read(file);
		for (const limit of [...all, hours]) {
			expect(text).toMatch(new RegExp(`\\b${limit}\\b`));
		}
	});

	it("are in the comparison with others", () => {
		const text = read("apps/web/src/content/alternatives.ts");
		expect(text).toContain(`${maxStreams} requests at once, ${hours} hours`);
		expect(text).toContain(`同时 ${maxStreams} 个请求，每条隧道 ${hours} 小时`);
	});
});
