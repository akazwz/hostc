import * as stylex from "@stylexjs/stylex";
import { For } from "solid-js";

import { type Alternative, HOSTC, ROW_LABELS, type Row } from "../content/alternatives.ts";
import { currentLocale, localized } from "../i18n.ts";
import { base } from "../ui/base.ts";
import { Cell, Table, TableRow } from "../ui/Table.tsx";

/** hostc and other tools, one to a row. A tool's name leads to its own comparison. */
export function CompareTable(props: { tools: Alternative[]; columns: Row[] }) {
	const locale = currentLocale();
	return (
		<Table columns={props.columns.map((column) => ROW_LABELS[column][locale])}>
			<TableRow name="hostc">
				<For each={props.columns}>
					{(column) => <Cell label={ROW_LABELS[column][locale]}>{HOSTC[column][locale]}</Cell>}
				</For>
			</TableRow>
			<For each={props.tools}>
				{(tool) => (
					<TableRow
						name={
							<a
								href={localized(locale, `/alternatives/${tool.slug}`)}
								{...stylex.attrs(base.textLink, base.focusRing)}
							>
								{tool.name}
							</a>
						}
					>
						<For each={props.columns}>
							{(column) => (
								<Cell label={ROW_LABELS[column][locale]} muted>
									{tool.rows[column][locale]}
								</Cell>
							)}
						</For>
					</TableRow>
				)}
			</For>
		</Table>
	);
}
