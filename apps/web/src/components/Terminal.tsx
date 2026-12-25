import type { JSX } from "@solidjs/web";
import * as stylex from "@stylexjs/stylex";

import { color, font, weight } from "../ui/tokens.stylex.ts";

const styles = stylex.create({
	code: { margin: 0, fontFamily: font.mono, fontSize: "inherit", whiteSpace: "pre-wrap", overflowWrap: "anywhere" },
	dim: { color: color.muted },
	url: { fontWeight: weight.semibold },
	ok: { color: color.added },
	// Goes to the next line in one piece.
	whole: { display: "inline-block" },
	gone: { color: color.muted, textDecorationLine: "line-through" },
});

function Dim(props: { children: JSX.Element }) {
	return <span {...stylex.attrs(styles.dim)}>{props.children}</span>;
}

function Request(props: { time: string; method: string; status: string; path: string; duration?: string }) {
	return (
		<>
			<Dim>{props.time}</Dim>
			{`  ${props.method.padEnd(7)}`}
			<span {...stylex.attrs(styles.ok)}>{props.status}</span>
			{`  ${props.path}`}
			{props.duration && <Dim>{` ${props.duration}`}</Dim>}
			{"\n"}
		</>
	);
}

/** What hostc prints, line for line: keep it in step with apps/cli/src/main.ts. */
export function Terminal() {
	return (
		<pre {...stylex.attrs(styles.code)}>
			<Dim>{"$ "}</Dim>
			{"npx hostc@latest 3000\n\n"}
			<span {...stylex.attrs(styles.url)}>https://k7m2xq9pa4dnw3hs.hostc.app</span>
			{"  "}
			<span {...stylex.attrs(styles.dim, styles.whole)}>→ http://localhost:3000</span>
			{"\n\n"}
			<Request time="10:42:07" method="GET" status="200" path="/" duration="12ms" />
			<Request time="10:42:07" method="WS" status="101" path="/" />
			<Request time="10:42:15" method="POST" status="200" path="/webhooks/stripe" duration="48ms" />
		</pre>
	);
}

/**
 * A line of a page being changed. The tags are strings of their own: Solid renders a template literal with a tag
 * in it as that tag.
 */
export function Edit(props: { before: string; after: string }) {
	return (
		<pre {...stylex.attrs(styles.code)}>
			<Dim>{"index.html\n\n<main>\n"}</Dim>
			{"  "}
			<span {...stylex.attrs(styles.gone)}>
				{"<h1>"}
				{props.before}
				{"</h1>"}
			</span>
			{"\n  "}
			<span {...stylex.attrs(styles.url)}>
				{"<h1>"}
				{props.after}
				{"</h1>"}
			</span>
			<Dim>{"\n</main>"}</Dim>
		</pre>
	);
}
