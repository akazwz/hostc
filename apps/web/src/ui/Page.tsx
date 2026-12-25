import type { JSX } from "@solidjs/web";
import * as stylex from "@stylexjs/stylex";

import { base } from "./base.ts";
import { color, line, space, text, tracking, weight } from "./tokens.stylex.ts";

const styles = stylex.create({
	page: { paddingBlock: `${space.lg} ${space.section}` },
	title: {
		margin: 0,
		fontSize: text.title,
		fontWeight: weight.semibold,
		lineHeight: line.title,
		letterSpacing: tracking.title,
		textWrap: "balance",
	},
	lead: { marginBlock: `${space.md} ${space.block}`, color: color.muted, textWrap: "pretty" },
	note: { marginBlock: `${space.md} ${space.lg}`, color: color.muted, fontSize: text.ui, lineHeight: line.ui },
});

/** The frame of every page but the home page: one column to read. */
export function Page(props: { children: JSX.Element }) {
	return <main {...stylex.attrs(base.reading, styles.page)}>{props.children}</main>;
}

export function PageTitle(props: { children: JSX.Element }) {
	return <h1 {...stylex.attrs(styles.title)}>{props.children}</h1>;
}

export function Lead(props: { children: JSX.Element }) {
	return <p {...stylex.attrs(styles.lead)}>{props.children}</p>;
}

export function Note(props: { children: JSX.Element }) {
	return <p {...stylex.attrs(styles.note)}>{props.children}</p>;
}
