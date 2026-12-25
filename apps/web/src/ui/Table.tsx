import type { JSX } from "@solidjs/web";
import * as stylex from "@stylexjs/stylex";
import { For } from "solid-js";

import { color, frame, line, media, space, text, weight } from "./tokens.stylex.ts";

const styles = stylex.create({
	table: {
		display: { default: "table", [media.narrow]: "block" },
		width: "100%",
		marginBlockEnd: { default: 0, [media.narrow]: space.md },
		borderCollapse: "collapse",
		fontSize: text.ui,
		lineHeight: line.ui,
	},
	group: { display: { default: "table-row-group", [media.narrow]: "grid" }, gap: space.lg },
	head: { display: { default: "table-header-group", [media.narrow]: "block" } },
	// Each value says what it is on a phone, so the heads are only for a screen reader there.
	unseen: {
		position: { default: "static", [media.narrow]: "absolute" },
		opacity: { default: 1, [media.narrow]: 0 },
		pointerEvents: "none",
	},
	row: { display: { default: "table-row", [media.narrow]: "block" } },
	cell: {
		display: { default: "table-cell", [media.narrow]: "grid" },
		gridTemplateColumns: `${frame.term} minmax(0, 1fr)`,
		columnGap: space.md,
		paddingBlock: { default: space.capsule, [media.narrow]: space.xs },
		paddingInline: { default: `0 ${space.lg}`, [media.narrow]: 0 },
		fontWeight: weight.regular,
		textAlign: "start",
		verticalAlign: "top",
		"::before": {
			content: "attr(data-label)",
			display: { default: "none", [media.narrow]: "block" },
			color: color.muted,
		},
	},
	muted: { color: color.muted },
	name: {
		display: { default: "table-cell", [media.narrow]: "block" },
		fontWeight: weight.semibold,
		"::before": { content: "none" },
	},
});

/**
 * Rows are told apart by the space between them. On a phone each row becomes a short list under its name, so that
 * nothing is cut off or scrolls sideways. The roles are written out because `display` takes them away.
 */
export function Table(props: { columns: JSX.Element[]; children: JSX.Element }) {
	return (
		<table role="table" {...stylex.attrs(styles.table)}>
			<thead role="rowgroup" {...stylex.attrs(styles.head, styles.unseen)}>
				<tr role="row">
					<td role="cell" />
					<For each={props.columns}>
						{(column) => (
							<th role="columnheader" scope="col" {...stylex.attrs(styles.cell, styles.name)}>
								{column}
							</th>
						)}
					</For>
				</tr>
			</thead>
			<tbody role="rowgroup" {...stylex.attrs(styles.group)}>
				{props.children}
			</tbody>
		</table>
	);
}

export function TableRow(props: { name: JSX.Element; children: JSX.Element }) {
	return (
		<tr role="row" {...stylex.attrs(styles.row)}>
			<th role="rowheader" scope="row" {...stylex.attrs(styles.cell, styles.name)}>
				{props.name}
			</th>
			{props.children}
		</tr>
	);
}

/** `label` is the head of its column, shown beside it on a phone. */
export function Cell(props: { label: string; children: JSX.Element; muted?: boolean }) {
	return (
		<td role="cell" data-label={props.label} {...stylex.attrs(styles.cell, props.muted && styles.muted)}>
			<span>{props.children}</span>
		</td>
	);
}
