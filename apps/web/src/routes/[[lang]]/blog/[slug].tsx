import { defineFileRoute } from "@solidjs/router/fs";

import { Head } from "../../../components/Head.tsx";
import { JsonLd } from "../../../components/JsonLd.tsx";
import { Try } from "../../../components/Try.tsx";
import { posts } from "../../../content/blog.ts";
import { currentLocale, currentPath, LANGUAGE_TAGS, localized, UI } from "../../../i18n.ts";
import { site } from "../../../site.ts";
import { Markdown, sections } from "../../../ui/Markdown.tsx";
import { Article, Page, PageHead } from "../../../ui/Page.tsx";

export const route = defineFileRoute("/:lang?/blog/:slug", { matchFilters: { lang: ["zh"] } });

const TRY = {
	en: "Give localhost a public URL, free and with no account",
	zh: "一条命令拿到公网地址，免费，不用注册",
};
const MORE = { en: "More from the blog", zh: "更多文章" };

export default function Post() {
	const locale = currentLocale();
	const slug = currentPath().split("/").pop();
	const all = posts(locale);
	const post = all.find((each) => each.slug === slug);
	if (!post) {
		throw new Error(`No post called ${slug}.`);
	}
	return (
		<Page>
			<Head title={`${post.title} · hostc`} description={post.description} path={`/blog/${post.slug}`} />
			<JsonLd
				data={{
					"@type": "BlogPosting",
					headline: post.title,
					description: post.description,
					datePublished: post.date,
					inLanguage: LANGUAGE_TAGS[locale],
					author: { "@type": "Organization", name: site.name, url: site.origin },
				}}
			/>
			<PageHead
				parent={{ label: UI[locale].blog, path: "/blog" }}
				title={post.title}
				lead={<time datetime={post.date}>{post.date}</time>}
			/>
			<Article
				sections={sections(post.body)}
				related={{
					title: MORE[locale],
					links: all
						.filter((each) => each !== post)
						.slice(0, 5)
						.map((each) => ({ href: localized(locale, `/blog/${each.slug}`), label: each.title })),
				}}
			>
				<Markdown source={post.body} />
				<Try title={TRY[locale]} />
			</Article>
		</Page>
	);
}
