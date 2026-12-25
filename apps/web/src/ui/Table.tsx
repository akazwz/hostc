import type { JSX } from "@solidjs/web";
import * as stylex from "@stylexjs/stylex";

import { color, line, media, space, text, weight } from "./tokens.stylex.ts";

const styles = stylex.create({
	box: { marginBlockEnd: space.md, overflowX: "auto" },
	table: {
		width: "100%",
		minWidth: { default: 0, [media.narrow]: "34rem" },
		borderCollapse: "collapse",
		fontSize: text.ui,
		lineHeight: line.ui,
	},
	cell: {
		paddingBlock: space.sm,
		paddingInline: `0 ${space.lg}`,
		fontWeight: weight.regular,
		textAlign: "start",
		verticalAlign: "top",
	},
	head: { fontWeight: weight.semibold },
	row: { color: color.muted, whiteSpace: "nowrap" },
});

/** Rows are told apart by the space between them. On a phone a wide table scrolls by itself. */
export function Table(props: { children: JSX.Element }) {
	return (
		<div {...stylex.attrs(styles.box)}>
			<table {...stylex.attrs(styles.table)}>{props.children}</table>
		</div>
	);
}

export function Cell(props: { children: JSX.Element }) {
	return <td {...stylex.attrs(styles.cell)}>{props.children}</td>;
}

export function HeadCell(props: { children?: JSX.Element }) {
	return <th {...stylex.attrs(styles.cell, styles.head)}>{props.children}</th>;
}

export function RowHead(props: { children: JSX.Element }) {
	return (
		<th scope="row" {...stylex.attrs(styles.cell, styles.row)}>
			{props.children}
		</th>
	);
}
