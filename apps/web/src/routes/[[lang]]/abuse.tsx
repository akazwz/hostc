import { defineFileRoute } from "@solidjs/router/fs";

import { Head } from "../../components/Head.tsx";
import { ABUSE } from "../../content/guides.ts";
import { currentLocale } from "../../i18n.ts";
import { Markdown, sections } from "../../ui/Markdown.tsx";
import { Article, Page, PageHead } from "../../ui/Page.tsx";

export const route = defineFileRoute("/:lang?/abuse", { matchFilters: { lang: ["zh"] } });

const CONTACT = { en: "Contact", zh: "联系方式" };

export default function Abuse() {
	const locale = currentLocale();
	const copy = ABUSE[locale];
	return (
		<Page>
			<Head title={`${copy.title} · hostc`} description={copy.description} path={ABUSE.path} />
			<PageHead title={copy.title} lead={copy.lead} />
			<Article
				sections={sections(copy.body)}
				related={{
					title: CONTACT[locale],
					links: [
						{ href: "mailto:abuse@hostc.app", label: "abuse@hostc.app" },
						{ href: "mailto:security@hostc.app", label: "security@hostc.app" },
					],
				}}
			>
				<Markdown source={copy.body} />
			</Article>
		</Page>
	);
}
