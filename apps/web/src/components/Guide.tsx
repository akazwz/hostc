import { GUIDES, type GuideContent } from "../content/guides.ts";
import { currentLocale, localized, UI } from "../i18n.ts";
import { Markdown, sections } from "../ui/Markdown.tsx";
import { Article, Page, PageHead } from "../ui/Page.tsx";
import { Head } from "./Head.tsx";

const MORE = { en: "Other guides", zh: "其他指南" };

/** A page answering one question, in one language or the other. */
export function Guide(props: { guide: GuideContent }) {
	const locale = currentLocale();
	const copy = props.guide[locale];
	return (
		<Page>
			<Head title={`${copy.title} · hostc`} description={copy.description} path={props.guide.path} />
			<PageHead parent={{ label: UI[locale].guides, path: "/guides" }} title={copy.title} lead={copy.lead} />
			<Article
				sections={sections(copy.body)}
				related={{
					title: MORE[locale],
					links: GUIDES.filter((guide) => guide !== props.guide).map((guide) => ({
						href: localized(locale, guide.path),
						label: guide[locale].title,
					})),
				}}
			>
				<Markdown source={copy.body} />
			</Article>
		</Page>
	);
}
