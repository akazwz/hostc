import { defineFileRoute } from "@solidjs/router/fs";

import { CompareTable } from "../../../components/CompareTable.tsx";
import { Head } from "../../../components/Head.tsx";
import { ALTERNATIVES, CHECKED_ON } from "../../../content/alternatives.ts";
import { currentLocale } from "../../../i18n.ts";
import { Note } from "../../../ui/Note.tsx";
import { Page, PageHead } from "../../../ui/Page.tsx";

export const route = defineFileRoute("/:lang?/alternatives", { matchFilters: { lang: ["zh"] } });

const COPY = {
	en: {
		title: "Alternatives to ngrok, Cloudflare Tunnel and others",
		lead: "How hostc compares with other ways to give localhost a public URL, and when each of them is the better choice.",
		description:
			"hostc compared with ngrok, Cloudflare Tunnel, localtunnel, frp, Tailscale Funnel and Microsoft dev tunnels.",
		checked: `From each product's documentation on ${CHECKED_ON}. Open a name for the details and sources.`,
	},
	zh: {
		title: "ngrok、Cloudflare Tunnel 等内网穿透工具的替代方案",
		lead: "hostc 和其他内网穿透工具的对比，以及各自更适合什么场景。",
		description: "hostc 与 ngrok、Cloudflare Tunnel、localtunnel、frp、Tailscale Funnel、微软 dev tunnels 的对比。",
		checked: `内容来自各产品 ${CHECKED_ON} 的文档。点开名字看详细对比和来源。`,
	},
};

export default function Alternatives() {
	const locale = currentLocale();
	const copy = COPY[locale];
	return (
		<Page>
			<Head title={`${copy.title} · hostc`} description={copy.description} path="/alternatives" />
			<PageHead title={copy.title} lead={copy.lead} />
			<CompareTable tools={ALTERNATIVES} columns={["install", "account", "url", "visitors", "traffic"]} />
			<Note>{copy.checked}</Note>
		</Page>
	);
}
