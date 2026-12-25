import * as stylex from "@stylexjs/stylex";
import { For } from "solid-js";

import { type Alternative, HOSTC, ROW_LABELS, type Row } from "../content/alternatives.ts";
import { currentLocale, localized } from "../i18n.ts";
import { base } from "../ui/base.ts";
import { Cell, HeadCell, RowHead, Table } from "../ui/Table.tsx";

/** hostc and other tools, one to a row. A tool's name leads to its own comparison. */
export function CompareTable(props: { tools: Alternative[]; columns: Row[] }) {
	const locale = currentLocale();
	return (
		<Table wide>
			<thead>
				<tr>
					<HeadCell />
					<For each={props.columns}>{(column) => <HeadCell>{ROW_LABELS[column][locale]}</HeadCell>}</For>
				</tr>
			</thead>
			<tbody>
				<tr>
					<RowHead strong>hostc</RowHead>
					<For each={props.columns}>{(column) => <Cell>{HOSTC[column][locale]}</Cell>}</For>
				</tr>
				<For each={props.tools}>
					{(tool) => (
						<tr>
							<RowHead strong>
								<a
									href={localized(locale, `/alternatives/${tool.slug}`)}
									{...stylex.attrs(base.textLink, base.focusRing)}
								>
									{tool.name}
								</a>
							</RowHead>
							<For each={props.columns}>{(column) => <Cell muted>{tool.rows[column][locale]}</Cell>}</For>
						</tr>
					)}
				</For>
			</tbody>
		</Table>
	);
}
