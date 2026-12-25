import type { JSX } from "@solidjs/web";
import * as stylex from "@stylexjs/stylex";

import { currentLocale } from "../i18n.ts";
import { base } from "../ui/base.ts";
import { color, font, line, media, motion, radius, space, text, tracking, weight } from "../ui/tokens.stylex.ts";

const appear = stylex.keyframes({ from: { opacity: 0 } });
const vanish = stylex.keyframes({ from: { opacity: 1 } });

const styles = stylex.create({
	stage: {
		display: "grid",
		gridTemplateColumns: { default: "minmax(0, 1.12fr) minmax(0, 1fr)", [media.narrow]: "minmax(0, 1fr)" },
		gap: { default: space.lg, [media.narrow]: space.md },
		padding: { default: space.lg, [media.narrow]: space.md },
		borderRadius: radius.frame,
		backgroundColor: color.well,
		fontSize: text.ui,
		lineHeight: line.ui,
	},
	side: { display: "flex", flexDirection: "column", gap: space.md, minWidth: 0 },
	label: { color: color.muted },
	card: { overflow: "hidden", padding: space.md, borderRadius: radius.panel, backgroundColor: color.sheet },
	file: { marginBlockEnd: space.sm, color: color.muted },
	code: { fontFamily: font.mono, whiteSpace: "pre-wrap", overflowWrap: "anywhere" },
	grow: { flexGrow: 1 },
	dim: { color: color.muted },
	url: { fontWeight: weight.semibold },
	ok: { color: color.added },
	screens: { display: "flex", flexGrow: 1, alignItems: "stretch", gap: space.md },
	browser: { display: "flex", flexGrow: 1, flexDirection: "column", minWidth: 0, minHeight: "18rem" },
	phone: {
		display: "flex",
		flexShrink: 0,
		flexDirection: "column",
		alignSelf: "center",
		width: { default: "10rem", [media.narrow]: "7.5rem" },
		height: { default: "19rem", [media.narrow]: "15rem" },
		borderRadius: radius.frame,
	},
	address: {
		overflow: "hidden",
		paddingBlock: space.xs,
		paddingInline: space.capsule,
		borderRadius: radius.control,
		backgroundColor: color.well,
		color: color.muted,
		textAlign: "center",
		textOverflow: "ellipsis",
		whiteSpace: "nowrap",
	},
	page: { display: "flex", flexGrow: 1, flexDirection: "column", justifyContent: "center", gap: space.sm },
	centered: { textAlign: "center" },
	heading: { fontSize: text.title, fontWeight: weight.semibold, lineHeight: line.title, letterSpacing: tracking.title },
	small: { fontSize: text.subtitle, lineHeight: line.subtitle },
	// Both wordings lie in one cell, which is as wide as the longer one, so nothing moves when they change.
	swap: { display: "inline-grid" },
	word: { gridArea: "1 / 1" },
	before: {
		opacity: 0,
		animationName: vanish,
		animationDuration: motion.move,
		animationFillMode: "backwards",
	},
	after: { animationName: appear, animationDuration: motion.move, animationFillMode: "backwards" },
	edited: { animationDelay: motion.edit },
	arrived: { animationDelay: motion.arrive },
});

const COPY = {
	en: {
		label:
			"hostc running next to a dev server. A heading is edited on your computer, and the browser and the phone that have the public link open show the new heading.",
		here: "Your computer",
		there: "Anyone with the link",
		shop: "Corner Bakery",
		before: "Opening soon",
		after: "Now open",
		detail: "Fresh bread every morning.",
	},
	zh: {
		label: "hostc 运行在开发服务旁边。在你的电脑上改了标题，打开着公网链接的浏览器和手机随即显示新标题。",
		here: "你的电脑",
		there: "拿到链接的人",
		shop: "街角面包店",
		before: "即将开业",
		after: "正式营业",
		detail: "每天早上现烤。",
	},
};

/** A wording that is replaced once: `edited` where it is typed, `arrived` where it is shown. */
function Swap(props: { before: JSX.Element; after: JSX.Element; when: "edited" | "arrived" }) {
	return (
		<span {...stylex.attrs(styles.swap)}>
			<span {...stylex.attrs(styles.word, styles.before, styles[props.when])}>{props.before}</span>
			<span {...stylex.attrs(styles.word, styles.after, styles[props.when])}>{props.after}</span>
		</span>
	);
}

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

/**
 * What hostc does, drawn with the page's own colors: one picture to a screen reader. The terminal says what the
 * command prints, line for line: keep it in step with apps/cli/src/main.ts.
 */
export function Demo() {
	const copy = COPY[currentLocale()];
	const card = stylex.attrs(base.forcedEdge, styles.card);
	return (
		<div role="img" aria-label={copy.label} {...stylex.attrs(base.forcedEdge, styles.stage)}>
			<div {...stylex.attrs(styles.side)}>
				<div {...stylex.attrs(styles.label)}>{copy.here}</div>
				<div {...card}>
					<div {...stylex.attrs(styles.file)}>index.html</div>
					<div {...stylex.attrs(styles.code)}>
						<Dim>{"<h1>"}</Dim>
						<Swap
							before={
								<>
									{copy.before}
									<Dim>{"</h1>"}</Dim>
								</>
							}
							after={
								<>
									{copy.after}
									<Dim>{"</h1>"}</Dim>
								</>
							}
							when="edited"
						/>
					</div>
				</div>
				<div {...stylex.attrs(base.forcedEdge, styles.card, styles.code, styles.grow)}>
					<Dim>{"$ "}</Dim>
					{"npx hostc@latest 3000\n\n"}
					<span {...stylex.attrs(styles.url)}>https://k7m2xq9pa4dnw3hs.hostc.app</span>
					<Dim>{"  → http://localhost:3000\n\n"}</Dim>
					<Dim>{"Anyone with this URL can reach your local server. Press Ctrl+C to stop.\n\n"}</Dim>
					<Request time="10:42:07" method="GET" status="200" path="/" duration="12ms" />
					<Request time="10:42:07" method="WS" status="101" path="/" />
					<Request time="10:42:09" method="GET" status="200" path="/" duration="9ms" />
					<Request time="10:42:09" method="WS" status="101" path="/" />
				</div>
			</div>
			<div {...stylex.attrs(styles.side)}>
				<div {...stylex.attrs(styles.label)}>{copy.there}</div>
				<div {...stylex.attrs(styles.screens)}>
					<div {...stylex.attrs(base.forcedEdge, styles.card, styles.browser)}>
						<div {...stylex.attrs(styles.address)}>k7m2xq9pa4dnw3hs.hostc.app</div>
						<div {...stylex.attrs(styles.page)}>
							<Dim>{copy.shop}</Dim>
							<div {...stylex.attrs(styles.heading)}>
								<Swap before={copy.before} after={copy.after} when="arrived" />
							</div>
							<div>{copy.detail}</div>
						</div>
					</div>
					<div {...stylex.attrs(base.forcedEdge, styles.card, styles.phone)}>
						<div {...stylex.attrs(styles.page, styles.centered)}>
							<Dim>{copy.shop}</Dim>
							<div {...stylex.attrs(styles.heading, styles.small)}>
								<Swap before={copy.before} after={copy.after} when="arrived" />
							</div>
							<div>{copy.detail}</div>
						</div>
						<div {...stylex.attrs(styles.address)}>k7m2xq9pa4dnw3hs.hostc.app</div>
					</div>
				</div>
			</div>
		</div>
	);
}
