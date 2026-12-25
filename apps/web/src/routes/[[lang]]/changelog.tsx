import { defineFileRoute } from "@solidjs/router/fs";
import * as stylex from "@stylexjs/stylex";
import { For } from "solid-js";

import CHANGELOG from "../../../../cli/CHANGELOG.md?raw";
import { Head } from "../../components/Head.tsx";
import { currentLocale } from "../../i18n.ts";
import { Markdown } from "../../ui/Markdown.tsx";
import { Page, PageHead, Row, Rows } from "../../ui/Page.tsx";
import { color, line, text, weight } from "../../ui/tokens.stylex.ts";

export const route = defineFileRoute("/:lang?/changelog", { matchFilters: { lang: ["zh"] } });

const styles = stylex.create({
	version: {
		margin: 0,
		color: color.ink,
		fontSize: text.subtitle,
		fontWeight: weight.semibold,
		lineHeight: line.subtitle,
	},
});

/** The file is a title, then `## <version>` and its notes, newest first. */
const RELEASES = CHANGELOG.split(/^## /m)
	.slice(1)
	.map((part) => {
		const end = part.indexOf("\n");
		return { version: part.slice(0, end).trim(), notes: part.slice(end + 1) };
	});

const COPY = {
	en: {
		title: "Changelog",
		lead: "What changed in each release of the hostc CLI.",
		description: "Release notes for the hostc CLI.",
	},
	zh: {
		title: "更新日志",
		lead: "hostc CLI 每个版本的改动。更新日志只有英文版。",
		description: "hostc CLI 的版本更新记录。",
	},
};

export default function Changelog() {
	const copy = COPY[currentLocale()];
	return (
		<Page>
			<Head title={`${copy.title} · hostc`} description={copy.description} path="/changelog" />
			<PageHead title={copy.title} lead={copy.lead} />
			<Rows>
				<For each={RELEASES}>
					{(release) => (
						<Row label={<h2 {...stylex.attrs(styles.version)}>{release.version}</h2>}>
							<Markdown source={release.notes} lang="en" />
						</Row>
					)}
				</For>
			</Rows>
		</Page>
	);
}
