import type { JSX } from "@solidjs/web";
import * as stylex from "@stylexjs/stylex";

import { color, line, media, space, text, weight } from "./tokens.stylex.ts";

const styles = stylex.create({
	box: { overflowX: "auto" },
	table: {
		width: "100%",
		minWidth: { default: 0, [media.narrow]: "34rem" },
		borderCollapse: "collapse",
		fontSize: text.ui,
		lineHeight: line.ui,
	},
	wide: { minWidth: "44rem" },
	cell: {
		paddingBlock: space.capsule,
		paddingInline: `0 ${space.lg}`,
		fontWeight: weight.regular,
		textAlign: "start",
		verticalAlign: "top",
	},
	muted: { color: color.muted },
	head: { fontWeight: weight.semibold },
	// It stays while the rest scrolls sideways, so a row can always be told. Always on the sheet.
	row: {
		position: "sticky",
		insetInlineStart: 0,
		minWidth: "7rem",
		paddingInlineEnd: space.md,
		backgroundColor: color.sheet,
		color: color.muted,
	},
	strong: { color: color.ink, fontWeight: weight.semibold },
});

/** Rows are told apart by the space between them. What doesn't fit scrolls inside the table's own box. */
export function Table(props: { children: JSX.Element; wide?: boolean }) {
	return (
		<div {...stylex.attrs(styles.box)}>
			<table {...stylex.attrs(styles.table, props.wide && styles.wide)}>{props.children}</table>
		</div>
	);
}

export function Cell(props: { children: JSX.Element; muted?: boolean }) {
	return <td {...stylex.attrs(styles.cell, props.muted && styles.muted)}>{props.children}</td>;
}

export function HeadCell(props: { children?: JSX.Element }) {
	return <th {...stylex.attrs(styles.cell, styles.head)}>{props.children}</th>;
}

export function RowHead(props: { children: JSX.Element; strong?: boolean }) {
	return (
		<th scope="row" {...stylex.attrs(styles.cell, styles.row, props.strong && styles.strong)}>
			{props.children}
		</th>
	);
}
