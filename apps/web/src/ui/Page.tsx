import type { JSX } from "@solidjs/web";
import * as stylex from "@stylexjs/stylex";
import { For, Show } from "solid-js";

import { currentLocale, localized, UI } from "../i18n.ts";
import { base } from "./base.ts";
import { color, frame, line, media, space, text, tracking, weight } from "./tokens.stylex.ts";

const styles = stylex.create({
	page: { paddingBlock: `${space.block} ${space.section}` },
	head: { maxWidth: frame.reading, marginBlockEnd: space.block },
	parent: { width: "fit-content", color: color.muted, fontSize: text.ui, lineHeight: line.ui },
	title: {
		margin: 0,
		fontSize: text.title,
		fontWeight: weight.semibold,
		lineHeight: line.title,
		letterSpacing: tracking.title,
		textWrap: "balance",
	},
	lead: { margin: 0, marginBlockStart: space.sm, color: color.muted, textWrap: "pretty" },
	// An article and what stands beside it. On a phone the one follows the other.
	article: {
		display: "grid",
		gridTemplateColumns: {
			default: `minmax(0, ${frame.reading}) ${frame.rail}`,
			[media.narrow]: "minmax(0, 1fr)",
		},
		justifyContent: "space-between",
		gap: { default: space.lg, [media.narrow]: space.block },
	},
	// It stays in view beside a long article, under the header.
	rail: {
		position: { default: "sticky", [media.narrow]: "static" },
		insetBlockStart: "6rem",
		display: "grid",
		gap: space.lg,
		alignSelf: "start",
		fontSize: text.ui,
		lineHeight: line.ui,
	},
	wideOnly: { display: { default: "block", [media.narrow]: "none" } },
	railTitle: { marginBlock: `0 ${space.xs}`, fontSize: text.ui, fontWeight: weight.semibold },
	list: { margin: 0, padding: 0, listStyleType: "none", color: color.muted },
	// Rows of a page's index: a narrow column that sorts them, then what each is.
	rows: {
		display: "grid",
		gap: { default: space.block, [media.narrow]: space.lg },
		margin: 0,
		padding: 0,
		listStyleType: "none",
	},
	tight: { gap: space.lg },
	row: {
		display: "grid",
		gridTemplateColumns: {
			default: `${frame.label} minmax(0, ${frame.reading})`,
			[media.narrow]: "minmax(0, 1fr)",
		},
		columnGap: space.lg,
		rowGap: space.xs,
		alignItems: "baseline",
	},
	label: { color: color.muted, fontSize: text.ui, lineHeight: line.ui },
	rowTitle: { fontSize: text.subtitle, fontWeight: weight.semibold, lineHeight: line.subtitle },
	rowLink: {
		color: color.ink,
		textDecorationLine: { default: "none", [media.hover]: { default: "none", ":hover": "underline" } },
		textDecorationThickness: "from-font",
		textUnderlineOffset: "0.22em",
	},
});

/** Every page but the home page: in the frame of the site, with its title in the same place. */
export function Page(props: { children: JSX.Element }) {
	return <main {...stylex.attrs(base.frame, styles.page)}>{props.children}</main>;
}

type PageHeadProps = {
	/** The list the page is in. */
	parent?: { label: string; path: string };
	title: string;
	lead?: JSX.Element;
};

export function PageHead(props: PageHeadProps) {
	return (
		<header {...stylex.attrs(styles.head)}>
			<Show when={props.parent}>
				{(parent) => (
					<a
						href={localized(currentLocale(), parent().path)}
						{...stylex.attrs(base.rowLink, styles.parent, base.focusRing)}
					>
						{parent().label}
					</a>
				)}
			</Show>
			<h1 {...stylex.attrs(styles.title)}>{props.title}</h1>
			<Show when={props.lead}>
				<p {...stylex.attrs(styles.lead)}>{props.lead}</p>
			</Show>
		</header>
	);
}

type ArticleProps = {
	children: JSX.Element;
	sections?: { id: string; label: string }[];
	related: { title: string; links: { href: string; label: string }[] };
};

/** What is read, with its sections and related pages beside it. */
export function Article(props: ArticleProps) {
	return (
		<div {...stylex.attrs(styles.article)}>
			<article>{props.children}</article>
			<aside {...stylex.attrs(styles.rail)}>
				<Show when={props.sections}>
					{(sections) => (
						<div {...stylex.attrs(styles.wideOnly)}>
							<RailList
								title={UI[currentLocale()].onThisPage}
								links={sections().map(({ id, label }) => ({ href: `#${id}`, label }))}
							/>
						</div>
					)}
				</Show>
				<RailList {...props.related} />
			</aside>
		</div>
	);
}

function RailList(props: { title: string; links: { href: string; label: string }[] }) {
	return (
		<nav aria-label={props.title}>
			<h2 {...stylex.attrs(styles.railTitle)}>{props.title}</h2>
			<ul {...stylex.attrs(styles.list)}>
				<For each={props.links}>
					{(link) => (
						<li>
							<a href={link.href} {...stylex.attrs(base.rowLink, base.focusRing)}>
								{link.label}
							</a>
						</li>
					)}
				</For>
			</ul>
		</nav>
	);
}

/** The rows of an index. `tight` is for rows of a line or two. */
export function Rows(props: { children: JSX.Element; tight?: boolean }) {
	return <ul {...stylex.attrs(styles.rows, props.tight && styles.tight)}>{props.children}</ul>;
}

export function Row(props: { label: JSX.Element; children: JSX.Element }) {
	return (
		<li {...stylex.attrs(styles.row)}>
			<div {...stylex.attrs(styles.label)}>{props.label}</div>
			<div>{props.children}</div>
		</li>
	);
}

/** A page in an index: its title, and a line about it. */
export function PageLink(props: { href: string; title: string; detail: string }) {
	return (
		<>
			<a href={props.href} {...stylex.attrs(styles.rowTitle, styles.rowLink, base.focusRing)}>
				{props.title}
			</a>
			<p {...stylex.attrs(styles.lead)}>{props.detail}</p>
		</>
	);
}
