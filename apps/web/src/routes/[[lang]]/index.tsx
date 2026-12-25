import { defineFileRoute } from "@solidjs/router/fs";
import type { JSX } from "@solidjs/web";
import * as stylex from "@stylexjs/stylex";
import { For } from "solid-js";

import { Command } from "../../components/Command.tsx";
import { CompareTable } from "../../components/CompareTable.tsx";
import { Head } from "../../components/Head.tsx";
import { JsonLd } from "../../components/JsonLd.tsx";
import { Terminal } from "../../components/Terminal.tsx";
import { ALTERNATIVES } from "../../content/alternatives.ts";
import { GUIDES } from "../../content/guides.ts";
import { currentLocale, localized } from "../../i18n.ts";
import { site } from "../../site.ts";
import { base } from "../../ui/base.ts";
import { Note } from "../../ui/Note.tsx";
import { color, line, media, motion, radius, space, text, tracking, weight } from "../../ui/tokens.stylex.ts";

export const route = defineFileRoute("/:lang?", { matchFilters: { lang: ["zh"] } });

const styles = stylex.create({
	// Sections fill the width and alternate between two tones, so no line is needed between them.
	hero: { paddingBlock: { default: space.section, [media.narrow]: `${space.lg} ${space.section}` } },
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
	note: { margin: 0, color: color.muted },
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
		rowGap: space.lg,
		margin: 0,
		padding: 0,
		listStyleType: "none",
	},
	cards: { columnGap: space.md, rowGap: space.md },
	name: { margin: 0, fontSize: text.subtitle, fontWeight: weight.semibold, lineHeight: line.subtitle },
	detail: { margin: 0, marginBlockStart: space.xs, color: color.muted, textWrap: "pretty" },
	card: {
		display: "block",
		height: "100%",
		padding: { default: space.lg, [media.narrow]: space.md },
		borderRadius: radius.frame,
		backgroundColor: {
			default: color.sheet,
			":active": color.active,
			[media.hover]: { default: color.sheet, ":hover": color.hover, ":active": color.active },
		},
		color: color.ink,
		textDecorationLine: "none",
		transitionDuration: motion.quick,
		transitionProperty: "background-color",
	},
	// The steps, and beside them what the second one prints.
	how: {
		display: "grid",
		gridTemplateColumns: { default: "repeat(2, minmax(0, 1fr))", [media.narrow]: "minmax(0, 1fr)" },
		gap: { default: space.block, [media.narrow]: space.lg },
		alignItems: "start",
	},
	steps: { display: "grid", gap: space.lg, margin: 0, padding: 0, listStyleType: "none" },
	step: { display: "grid", gridTemplateColumns: "auto minmax(0, 1fr)", columnGap: space.md },
	number: {
		fontVariantNumeric: "tabular-nums",
		color: color.muted,
		fontSize: text.subtitle,
		fontWeight: weight.semibold,
		lineHeight: line.subtitle,
	},
	// On the floor, a panel goes back to the sheet.
	panel: {
		padding: { default: space.lg, [media.narrow]: space.md },
		borderRadius: radius.frame,
		backgroundColor: color.sheet,
		fontSize: text.ui,
		lineHeight: line.body,
	},
	all: { display: "flex", alignItems: "center", width: "fit-content", marginBlockStart: space.lg },
});

function Section(props: { title?: string; floor?: boolean; children: JSX.Element }) {
	return (
		<section {...stylex.attrs(styles.section, props.floor && styles.floor)}>
			<div {...stylex.attrs(base.frame)}>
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

const COPY = {
	en: {
		title: "hostc · Share localhost with a public URL, hot reload included",
		socialTitle: "hostc · Localhost, anywhere",
		description:
			"One command gives your dev server a public HTTPS URL. WebSockets and hot reload work through it. Free, open source, no account.",
		headline: "Localhost, anywhere.",
		lead: "A free, open source tunnel. One command turns the app running on your computer into a public link, and the page updates as you save.",
		note: "Needs Node.js 22.1 or later.",
		howTitle: "How it works",
		steps: [
			["Start your app", "Run it the way you always do, and note its port, such as 3000."],
			["Run hostc", "In another terminal, run the command above with your own port. It prints a public link."],
			["Open the link anywhere", "On your phone, or on someone else's computer. They see your app, live."],
		],
		safety: "Anyone with the link reaches your app, so share only what you mean to. Ctrl+C turns it off.",
		featuresTitle: "What you get",
		features: [
			["Nothing to set up", "No sign-up, no auth token, no binary to download. Node.js is all it needs."],
			["Updates as you save", "Save a file and every open device refreshes by itself. Hot reload works as usual."],
			[
				"No config changes",
				"Vite and Next.js accept the requests as they are, because they arrive addressed to localhost.",
			],
			["Everything gets through", "Pages, APIs, uploads and WebSockets work, and so do streaming responses."],
			[
				"The URL stays put",
				"After a network drop or a server restart, hostc reconnects by itself under the same address.",
			],
		],
		openTitle: "Free and open source",
		open: ["No paid plan and no monthly quota. The server is open source too, so you can ", "run your own", "."],
		guides: [
			"Stripe, GitHub and Slack can only call a public URL. Give them one that reaches your code.",
			"Scan a QR code and open your site over HTTPS on a real device, on any network.",
			"Send a link to your running dev server, and the other side sees each change as you save.",
		],
		guidesTitle: "Use it to",
		compareTitle: "Coming from another tool?",
		compareAll: "Compare all six",
	},
	zh: {
		title: "hostc · 免费内网穿透，一条命令分享 localhost",
		socialTitle: "hostc · localhost，随处可达",
		description:
			"一条命令给你的开发服务器一个公网 HTTPS 地址，支持 WebSocket 和热更新。免费、开源、不用注册的内网穿透工具。",
		headline: "localhost，随处可达。",
		lead: "免费开源的内网穿透工具。一条命令，把你电脑上正在开发的网站变成公网链接，改完代码页面自动更新。",
		note: "需要 Node.js 22.1 或更高版本。",
		howTitle: "怎么用",
		steps: [
			["启动你的项目", "像平时一样运行，记下端口，比如 3000。"],
			["运行 hostc", "另开一个终端，运行上面的命令，换成你的端口。它会给你一个公网链接。"],
			["在哪都能打开", "用手机打开，或者发给别人，看到的就是你电脑上正在跑的网站。"],
		],
		safety: "拿到链接的人都能访问，只分享你打算公开的内容。按 Ctrl+C 链接就失效。",
		featuresTitle: "好在哪",
		features: [
			["不用准备什么", "不用注册、不用 token、不用下载安装包，有 Node.js 就行。"],
			["保存后自动更新", "代码一保存，所有打开着的设备都会自动刷新，热更新照常工作。"],
			["不用改配置", "请求到达时的地址就是 localhost，Vite 和 Next.js 直接接受。"],
			["各种请求都能过", "页面、接口、上传和 WebSocket 都支持，流式响应也可以。"],
			["断线不换地址", "断网或服务端重启后，hostc 会自己重连，地址不变。"],
		],
		openTitle: "免费、开源",
		open: ["没有付费版，也没有月度额度。服务端同样开源，你可以", "自己部署", "。"],
		guides: [
			"Stripe、GitHub、Slack 只能调用公网地址，给它们一个直达你代码的。",
			"扫一下二维码，就能在真机上打开网站，走 HTTPS，不限网络。",
			"把正在跑的开发服务发给别人，你一保存，对方就能看到。",
		],
		guidesTitle: "适合用来",
		compareTitle: "在用别的工具？",
		compareAll: "看全部六个工具的对比",
	},
};

export default function Home() {
	const locale = currentLocale();
	const copy = COPY[locale];
	const to = (path: string) => localized(locale, path);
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
			<div {...stylex.attrs(base.frame, styles.hero)}>
				<h1 {...stylex.attrs(styles.headline)}>{copy.headline}</h1>
				<p {...stylex.attrs(styles.lead)}>{copy.lead}</p>
				<Command primary>npx hostc@latest 3000</Command>
				<p {...stylex.attrs(styles.note)}>{copy.note}</p>
			</div>

			<Section title={copy.howTitle} floor>
				<div {...stylex.attrs(styles.how)}>
					<ol {...stylex.attrs(styles.steps)}>
						<For each={copy.steps}>
							{(step, index) => (
								<li {...stylex.attrs(styles.step)}>
									<span aria-hidden="true" {...stylex.attrs(styles.number)}>
										{index() + 1}
									</span>
									<div>
										<h3 {...stylex.attrs(styles.name)}>{step[0]}</h3>
										<p {...stylex.attrs(styles.detail)}>{step[1]}</p>
									</div>
								</li>
							)}
						</For>
					</ol>
					<div>
						<div {...stylex.attrs(base.forcedEdge, styles.panel)}>
							<Terminal />
						</div>
						<Note>{copy.safety}</Note>
					</div>
				</div>
			</Section>

			<Section title={copy.featuresTitle}>
				<dl {...stylex.attrs(styles.grid)}>
					<For each={copy.features}>{(feature) => <Feature title={feature[0] as string}>{feature[1]}</Feature>}</For>
					<Feature title={copy.openTitle}>
						{copy.open[0]}
						<a href={`${site.github}#self-hosting`} {...stylex.attrs(base.textLink, base.focusRing)}>
							{copy.open[1]}
						</a>
						{copy.open[2]}
					</Feature>
				</dl>
			</Section>

			<Section title={copy.guidesTitle} floor>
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

			<Section title={copy.compareTitle}>
				<CompareTable tools={ALTERNATIVES.slice(0, 3)} columns={["account", "url", "visitors"]} />
				<a
					href={to("/alternatives")}
					{...stylex.attrs(base.forcedEdge, base.capsule, base.soft, styles.all, base.focusRing)}
				>
					{copy.compareAll}
				</a>
			</Section>
		</main>
	);
}
