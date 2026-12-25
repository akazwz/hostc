import { defineFileRoute } from "@solidjs/router/fs";
import type { JSX } from "@solidjs/web";
import * as stylex from "@stylexjs/stylex";
import { For } from "solid-js";

import { Command } from "../../components/Command.tsx";
import { Demo } from "../../components/Demo.tsx";
import { Head } from "../../components/Head.tsx";
import { JsonLd } from "../../components/JsonLd.tsx";
import { ALTERNATIVES } from "../../content/alternatives.ts";
import { GUIDES } from "../../content/guides.ts";
import { currentLocale, localized } from "../../i18n.ts";
import { site } from "../../site.ts";
import { base } from "../../ui/base.ts";
import { color, line, media, motion, radius, space, text, tracking, weight } from "../../ui/tokens.stylex.ts";

export const route = defineFileRoute("/:lang?", { matchFilters: { lang: ["zh"] } });

const styles = stylex.create({
	// Sections fill the width and alternate between two tones, so no line is needed between them.
	hero: {
		paddingBlock: { default: `${space.block} ${space.section}`, [media.narrow]: `${space.lg} ${space.section}` },
	},
	section: { paddingBlock: space.section },
	floor: { backgroundColor: color.floor },
	headline: {
		margin: 0,
		fontSize: text.headline,
		fontWeight: weight.semibold,
		lineHeight: line.headline,
		letterSpacing: tracking.headline,
		textWrap: "balance",
	},
	lead: {
		maxWidth: "34em",
		marginBlock: `${space.md} ${space.lg}`,
		color: color.muted,
		fontSize: text.subtitle,
		lineHeight: line.subtitle,
		textWrap: "pretty",
	},
	note: { marginBlock: `0 ${space.block}`, color: color.muted },
	title: {
		marginBlock: `0 ${space.block}`,
		fontSize: text.title,
		fontWeight: weight.semibold,
		lineHeight: line.title,
		letterSpacing: tracking.title,
	},
	grid: {
		display: "grid",
		gridTemplateColumns: { default: "repeat(3, minmax(0, 1fr))", [media.narrow]: "minmax(0, 1fr)" },
		columnGap: space.lg,
		rowGap: { default: space.block, [media.narrow]: space.lg },
		margin: 0,
		padding: 0,
		listStyleType: "none",
	},
	halves: { gridTemplateColumns: { default: "repeat(2, minmax(0, 1fr))", [media.narrow]: "minmax(0, 1fr)" } },
	cards: { gap: space.md },
	name: { fontSize: text.subtitle, fontWeight: weight.semibold, lineHeight: line.subtitle },
	detail: { margin: 0, marginBlockStart: space.xs, color: color.muted, textWrap: "pretty" },
	card: {
		display: "block",
		height: "100%",
		padding: { default: space.lg, [media.narrow]: space.md },
		borderRadius: radius.frame,
		backgroundColor: {
			default: color.well,
			":active": color.active,
			[media.hover]: { default: color.well, ":hover": color.active, ":active": color.pressed },
		},
		color: color.ink,
		textDecorationLine: "none",
		transitionDuration: motion.quick,
		transitionProperty: "background-color",
	},
	chips: { display: "flex", flexWrap: "wrap", gap: space.sm, margin: 0, padding: 0, listStyleType: "none" },
	chip: { display: "flex", alignItems: "center" },
});

function Section(props: { title?: string; floor?: boolean; children: JSX.Element }) {
	return (
		<section {...stylex.attrs(styles.section, props.floor && styles.floor)}>
			<div {...stylex.attrs(base.wide)}>
				{props.title && <h2 {...stylex.attrs(styles.title)}>{props.title}</h2>}
				{props.children}
			</div>
		</section>
	);
}

function Feature(props: { title: string; children: JSX.Element }) {
	return (
		<div>
			<dt {...stylex.attrs(styles.name)}>{props.title}</dt>
			<dd {...stylex.attrs(styles.detail)}>{props.children}</dd>
		</div>
	);
}

function Chip(props: { href: string; children: string }) {
	return (
		<li>
			<a href={props.href} {...stylex.attrs(base.forcedEdge, base.capsule, base.soft, styles.chip, base.focusRing)}>
				{props.children}
			</a>
		</li>
	);
}

const COPY = {
	en: {
		title: "hostc · Share localhost with a public URL, hot reload included",
		socialTitle: "hostc · Localhost, anywhere",
		description:
			"One command gives your dev server a public HTTPS URL. WebSockets and hot reload work through it. Free, open source, no account.",
		headline: "Localhost, anywhere.",
		lead: "A free, open source tunnel. One command turns the app running on your computer into a public link, and the page updates as you save.",
		note: "Needs Node.js 22.1 or later.",
		featuresTitle: "What it does",
		features: [
			[
				"Updates as you save",
				"Save a file and every open device refreshes by itself, because WebSockets pass straight through.",
			],
			[
				"No config changes",
				"Requests reach your dev server addressed to localhost, so Vite and Next.js accept them as they are.",
			],
			[
				"Everything gets through",
				"Pages, APIs, forms and uploads work, and so do streaming responses and Server-Sent Events.",
			],
			[
				"The URL stays put",
				"After a network drop or a server restart, hostc reconnects and the link you sent keeps working.",
			],
			["No warning page", "Visitors land straight on your app, with no notice to read and no button to click first."],
			["Nothing to set up", "No sign-up, no auth token, no binary to download. Press Ctrl+C and the URL is gone."],
		],
		guides: [
			"Stripe, GitHub and Slack can only call a public URL. Give them one that reaches your code.",
			"Scan a QR code and open your site over HTTPS on a real device, on any network.",
			"Send a link to your running dev server, and the other side sees each change as you save.",
		],
		guidesTitle: "Use it to",
		compareTitle: "Coming from another tool?",
		compareAll: "All comparisons",
		safetyTitle: "The URL is public",
		safetyBody: "Anyone who has it reaches your server. Share only what you mean to, never anything holding secrets.",
		openTitle: "Free and open source",
		open: [
			"The server is open source too, and you can ",
			"run your own",
			". If hostc helps you, ",
			"a star on GitHub",
			" helps others find it.",
		],
	},
	zh: {
		title: "hostc · 免费内网穿透，一条命令分享 localhost",
		socialTitle: "hostc · localhost，随处可达",
		description:
			"一条命令给你的开发服务器一个公网 HTTPS 地址，支持 WebSocket 和热更新。免费、开源、不用注册的内网穿透工具。",
		headline: "localhost，随处可达。",
		lead: "免费开源的内网穿透工具。一条命令，把你电脑上正在开发的网站变成公网链接，改完代码页面自动更新。",
		note: "需要 Node.js 22.1 或更高版本。",
		featuresTitle: "功能",
		features: [
			["保存后自动更新", "代码一保存，所有打开着的设备都会自动刷新，热更新照常工作。"],
			["不用改配置", "请求到达时的地址就是 localhost，Vite 和 Next.js 直接接受。"],
			["各种请求都能过", "页面、接口、表单和上传都支持，流式响应和 Server-Sent Events 也可以。"],
			["地址不会变", "断网或服务端重启后，hostc 会自己重连，发出去的链接继续有效。"],
			["没有警告页", "访客打开链接直接看到你的应用，不用先读提示、先点按钮。"],
			["不用准备什么", "不用注册、不用 token、不用下载二进制，按 Ctrl+C 地址就没了。"],
		],
		guides: [
			"Stripe、GitHub、Slack 只能调用公网地址，给它们一个直达你代码的。",
			"扫一下二维码，就能在真机上打开网站，走 HTTPS，不限网络。",
			"把正在跑的开发服务发给别人，你一保存，对方就能看到。",
		],
		guidesTitle: "适合用来",
		compareTitle: "在用别的工具？",
		compareAll: "全部对比",
		safetyTitle: "地址是公开的",
		safetyBody: "拿到地址的人都能访问你的服务。只分享你打算公开的东西，不要暴露任何含有密钥的服务。",
		openTitle: "免费、开源",
		open: [
			"服务端也是开源的，你可以",
			"自己部署",
			"。如果 hostc 帮到了你，",
			"在 GitHub 上点个 Star",
			"能让更多人发现它。",
		],
	},
};

export default function Home() {
	const locale = currentLocale();
	const copy = COPY[locale];
	const to = (path: string) => localized(locale, path);
	const textLink = stylex.attrs(base.textLink, base.focusRing);
	return (
		<main>
			<Head title={copy.title} socialTitle={copy.socialTitle} description={copy.description} path="/" />
			<JsonLd
				data={{
					"@type": "SoftwareApplication",
					name: site.name,
					url: site.origin,
					applicationCategory: "DeveloperApplication",
					operatingSystem: "Windows, macOS, Linux",
					description: copy.description,
					license: "https://www.apache.org/licenses/LICENSE-2.0",
					offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
				}}
			/>
			<div {...stylex.attrs(base.wide, styles.hero)}>
				<h1 {...stylex.attrs(styles.headline)}>{copy.headline}</h1>
				<p {...stylex.attrs(styles.lead)}>{copy.lead}</p>
				<Command primary>npx hostc@latest 3000</Command>
				<p {...stylex.attrs(styles.note)}>{copy.note}</p>
				<Demo />
			</div>

			<Section title={copy.featuresTitle} floor>
				<dl {...stylex.attrs(styles.grid)}>
					<For each={copy.features}>{(feature) => <Feature title={feature[0] as string}>{feature[1]}</Feature>}</For>
				</dl>
			</Section>

			<Section title={copy.guidesTitle}>
				<ul {...stylex.attrs(styles.grid, styles.cards)}>
					<For each={GUIDES}>
						{(guide, index) => (
							<li>
								<a href={to(guide.path)} {...stylex.attrs(base.forcedEdge, styles.card, base.focusRing)}>
									<div {...stylex.attrs(styles.name)}>{guide[locale].title}</div>
									<p {...stylex.attrs(styles.detail)}>{copy.guides[index()]}</p>
								</a>
							</li>
						)}
					</For>
				</ul>
			</Section>

			<Section title={copy.compareTitle} floor>
				<ul {...stylex.attrs(styles.chips)}>
					<For each={ALTERNATIVES}>{(item) => <Chip href={to(`/alternatives/${item.slug}`)}>{item.name}</Chip>}</For>
					<Chip href={to("/alternatives")}>{copy.compareAll}</Chip>
				</ul>
			</Section>

			<Section>
				<dl {...stylex.attrs(styles.grid, styles.halves)}>
					<Feature title={copy.safetyTitle}>{copy.safetyBody}</Feature>
					<Feature title={copy.openTitle}>
						{copy.open[0]}
						<a href={`${site.github}#self-hosting`} {...textLink}>
							{copy.open[1]}
						</a>
						{copy.open[2]}
						<a href={site.github} {...textLink}>
							{copy.open[3]}
						</a>
						{copy.open[4]}
					</Feature>
				</dl>
			</Section>
		</main>
	);
}
