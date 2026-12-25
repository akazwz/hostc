import { defineFileRoute } from "@solidjs/router/fs";
import { For } from "solid-js";

import { Head } from "../../../components/Head.tsx";
import { posts } from "../../../content/blog.ts";
import { currentLocale, localized } from "../../../i18n.ts";
import { Page, PageHead, PageLink, Row, Rows } from "../../../ui/Page.tsx";

export const route = defineFileRoute("/:lang?/blog", { matchFilters: { lang: ["zh"] } });

const COPY = {
	en: {
		title: "Blog",
		lead: "How tunnels work, and what we learn building hostc.",
		description: "Notes on localhost tunnels and on building hostc.",
	},
	zh: {
		title: "博客",
		lead: "隧道的工作原理，以及开发 hostc 时学到的东西。",
		description: "关于内网穿透和 hostc 开发的文章。",
	},
};

export default function Blog() {
	const locale = currentLocale();
	const copy = COPY[locale];
	return (
		<Page>
			<Head title={`${copy.title} · hostc`} description={copy.description} path="/blog" />
			<PageHead title={copy.title} lead={copy.lead} />
			<Rows tight>
				<For each={posts(locale)}>
					{(post) => (
						<Row label={<time datetime={post.date}>{post.date}</time>}>
							<PageLink href={localized(locale, `/blog/${post.slug}`)} title={post.title} detail={post.description} />
						</Row>
					)}
				</For>
			</Rows>
		</Page>
	);
}
