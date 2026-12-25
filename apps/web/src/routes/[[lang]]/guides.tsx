import { defineFileRoute } from "@solidjs/router/fs";
import { For } from "solid-js";

import { Head } from "../../components/Head.tsx";
import { GUIDES } from "../../content/guides.ts";
import { currentLocale, localized } from "../../i18n.ts";
import { Page, PageHead, PageLink, Row, Rows } from "../../ui/Page.tsx";

export const route = defineFileRoute("/:lang?/guides", { matchFilters: { lang: ["zh"] } });

const COPY = {
	en: {
		title: "Guides",
		lead: "What people use hostc for, step by step.",
		description: "Step by step: test webhooks on localhost, open localhost on a phone, share a dev server.",
		labels: ["Webhooks", "Phones", "Dev servers"],
	},
	zh: {
		title: "指南",
		lead: "大家用 hostc 做什么，一步步怎么做。",
		description: "一步步来：在本地调试 Webhook，在手机上打开 localhost，分享开发服务。",
		labels: ["Webhook", "手机", "开发服务"],
	},
};

export default function Guides() {
	const locale = currentLocale();
	const copy = COPY[locale];
	return (
		<Page>
			<Head title={`${copy.title} · hostc`} description={copy.description} path="/guides" />
			<PageHead title={copy.title} lead={copy.lead} />
			<Rows tight>
				<For each={GUIDES}>
					{(guide, index) => (
						<Row label={copy.labels[index()]}>
							<PageLink href={localized(locale, guide.path)} title={guide[locale].title} detail={guide[locale].lead} />
						</Row>
					)}
				</For>
			</Rows>
		</Page>
	);
}
