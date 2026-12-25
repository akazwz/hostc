import * as stylex from "@stylexjs/stylex";
import { For } from "solid-js";

import { currentLocale } from "../i18n.ts";
import { base } from "../ui/base.ts";
import { color, line, media, radius, space, text, tracking, weight } from "../ui/tokens.stylex.ts";

const styles = stylex.create({
	// The window runs off the lower edge, as if the page went on.
	stage: {
		position: "relative",
		overflow: "hidden",
		height: { default: "35rem", [media.narrow]: "23rem" },
		paddingBlockStart: { default: space.lg, [media.narrow]: space.md },
		paddingInlineStart: { default: space.lg, [media.narrow]: space.md },
		borderRadius: radius.frame,
		backgroundColor: color.well,
		fontSize: text.ui,
		lineHeight: line.ui,
	},
	window: {
		overflow: "hidden",
		// The phone lies over its edge.
		width: { default: "calc(100% - 8rem)", [media.narrow]: "calc(100% - 3rem)" },
		height: "100%",
		borderStartStartRadius: radius.panel,
		borderStartEndRadius: radius.panel,
		backgroundColor: color.sheet,
	},
	bar: { display: "flex", justifyContent: "center", padding: space.sm },
	address: {
		width: "18rem",
		maxWidth: "70%",
		paddingBlock: space.xs,
		borderRadius: radius.control,
		backgroundColor: color.well,
		textAlign: "center",
	},
	site: { padding: { default: space.lg, [media.narrow]: space.md } },
	siteBar: { display: "flex", alignItems: "center", gap: space.md, color: color.muted },
	brand: { color: color.ink, fontWeight: weight.semibold },
	links: { display: { default: "flex", [media.narrow]: "none" }, gap: space.md },
	siteTitle: {
		maxWidth: { default: "none", [media.narrow]: "9.5rem" },
		marginBlock: { default: `${space.lg} ${space.xs}`, [media.narrow]: `${space.md} ${space.xs}` },
		fontSize: { default: text.title, [media.narrow]: text.subtitle },
		fontWeight: weight.semibold,
		lineHeight: { default: line.title, [media.narrow]: line.subtitle },
		letterSpacing: tracking.title,
	},
	small: { fontSize: text.subtitle, lineHeight: line.subtitle },
	quiet: { color: color.muted },
	shelf: {
		display: "grid",
		gridTemplateColumns: { default: "repeat(3, minmax(0, 1fr))", [media.narrow]: "repeat(2, minmax(0, 1fr))" },
		gap: space.md,
		marginBlockStart: { default: space.lg, [media.narrow]: space.md },
	},
	one: { gridTemplateColumns: "minmax(0, 1fr)", marginBlockStart: space.md },
	tile: {
		display: "grid",
		placeItems: "center",
		aspectRatio: "1",
		borderRadius: radius.row,
		backgroundColor: color.well,
	},
	drawing: { width: "62%", height: "auto" },
	light: { fill: color.object },
	shade: { fill: color.objectShade },
	inside: { fill: color.objectInside },
	caption: { display: "flex", justifyContent: "space-between", marginBlockStart: space.sm },
	// A phone in ink, so that it stands out from the window it lies over.
	phone: {
		position: "absolute",
		insetInlineEnd: { default: space.lg, [media.narrow]: space.md },
		insetBlockEnd: { default: space.lg, [media.narrow]: space.md },
		width: { default: "13.5rem", [media.narrow]: "8.5rem" },
		height: { default: "27rem", [media.narrow]: "17rem" },
		padding: space.inset,
		borderRadius: radius.phone,
		backgroundColor: color.phone,
	},
	screen: {
		overflow: "hidden",
		height: "100%",
		padding: { default: space.md, [media.narrow]: space.capsule },
		paddingBlockStart: { default: space.lg, [media.narrow]: space.md },
		borderRadius: radius.screen,
		backgroundColor: color.sheet,
	},
});

const COPY = {
	en: {
		label: "A pottery shop's website open on a computer at localhost:3000, and the same website open on a phone.",
		brand: "Kiln",
		links: ["Shop", "Studio", "Visit"],
		title: "Made by hand, fired twice.",
		detail: "New pieces every Friday.",
		names: ["Bottle", "Bowl", "Vase"],
		prices: ["$64", "$38", "$52"],
	},
	zh: {
		label: "一家陶器店的网站，在电脑上以 localhost:3000 打开，同一个网站也在手机上打开。",
		brand: "一窑",
		links: ["作品", "工作室", "到店"],
		title: "手工拉坯，两次入窑。",
		detail: "每周五上新。",
		names: ["长颈瓶", "碗", "花瓶"],
		prices: ["¥420", "¥260", "¥360"],
	},
};

/** Each piece: its outline, its half in the shade, and its opening. */
const PIECES = [
	{
		whole: "M42 14h16v26c0 9 19 15 19 39 0 20-11 29-27 29s-27-9-27-29c0-24 19-30 19-39z",
		half: "M50 14h8v26c0 9 19 15 19 39 0 20-11 29-27 29z",
		top: { cy: 14, rx: 8, ry: 2.5 },
	},
	{
		whole: "M12 54h76c0 28-15 46-28 48v5H40v-5C27 100 12 82 12 54z",
		half: "M50 54h38c0 28-15 46-28 48v5H50z",
		top: { cy: 54, rx: 38, ry: 7 },
	},
	{
		whole: "M30 24h40c-2 12 8 22 8 42 0 24-10 42-28 42S22 90 22 66c0-20 10-30 8-42z",
		half: "M50 24h20c-2 12 8 22 8 42 0 24-10 42-28 42z",
		top: { cy: 24, rx: 20, ry: 5 },
	},
];

function Piece(props: { index: number }) {
	const copy = COPY[currentLocale()];
	const piece = PIECES[props.index] as (typeof PIECES)[number];
	return (
		<div>
			<div {...stylex.attrs(styles.tile)}>
				<svg viewBox="0 0 100 120" {...stylex.attrs(styles.drawing)}>
					<path d={piece.whole} {...stylex.attrs(styles.light)} />
					<path d={piece.half} {...stylex.attrs(styles.shade)} />
					<ellipse cx="50" {...piece.top} {...stylex.attrs(styles.inside)} />
				</svg>
			</div>
			<div {...stylex.attrs(styles.caption)}>
				<span>{copy.names[props.index]}</span>
				<span {...stylex.attrs(styles.quiet)}>{copy.prices[props.index]}</span>
			</div>
		</div>
	);
}

/**
 * What hostc is for, in one look: a site in development on a computer, and the same site on a phone. Drawn in
 * HTML with the page's own colors, and one picture to a screen reader.
 */
export function Everywhere() {
	const copy = COPY[currentLocale()];
	return (
		<div role="img" aria-label={copy.label} {...stylex.attrs(base.forcedEdge, styles.stage)}>
			<div {...stylex.attrs(base.forcedEdge, styles.window)}>
				<div {...stylex.attrs(styles.bar)}>
					<div {...stylex.attrs(styles.address)}>localhost:3000</div>
				</div>
				<div {...stylex.attrs(styles.site)}>
					<div {...stylex.attrs(styles.siteBar)}>
						<span {...stylex.attrs(styles.brand)}>{copy.brand}</span>
						<span {...stylex.attrs(styles.links)}>
							<For each={copy.links}>{(link) => <span>{link}</span>}</For>
						</span>
					</div>
					<div {...stylex.attrs(styles.siteTitle)}>{copy.title}</div>
					<div {...stylex.attrs(styles.quiet)}>{copy.detail}</div>
					<div {...stylex.attrs(styles.shelf)}>
						<For each={PIECES}>{(_, index) => <Piece index={index()} />}</For>
					</div>
				</div>
			</div>
			<div {...stylex.attrs(base.forcedEdge, styles.phone)}>
				<div {...stylex.attrs(styles.screen)}>
					<div {...stylex.attrs(styles.brand)}>{copy.brand}</div>
					<div {...stylex.attrs(styles.siteTitle, styles.small)}>{copy.title}</div>
					<div {...stylex.attrs(styles.quiet)}>{copy.detail}</div>
					<div {...stylex.attrs(styles.shelf, styles.one)}>
						<Piece index={0} />
						<Piece index={1} />
					</div>
				</div>
			</div>
		</div>
	);
}
