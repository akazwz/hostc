import type { JSX } from "@solidjs/web";
import * as stylex from "@stylexjs/stylex";
import { For } from "solid-js";

import { base } from "./base.ts";
import { color, line, media, radius, space, text, weight } from "./tokens.stylex.ts";

const styles = stylex.create({
	list: { display: "grid", gap: space.lg, margin: 0, padding: 0, listStyleType: "none" },
	link: {
		borderRadius: radius.text,
		color: color.ink,
		fontWeight: weight.semibold,
		textDecorationLine: { default: "none", [media.hover]: { default: "none", ":hover": "underline" } },
		textDecorationThickness: "from-font",
		textUnderlineOffset: "0.22em",
	},
	detail: { margin: 0, color: color.muted },
	date: { color: color.muted, fontSize: text.ui, lineHeight: line.ui },
});

export type PageListItem = { href: string; title: JSX.Element; detail: string; date?: string };

/** A list of pages: each a title with a line about it. Space alone tells the rows apart. */
export function PageList(props: { items: PageListItem[] }) {
	return (
		<ul {...stylex.attrs(styles.list)}>
			<For each={props.items}>
				{(item) => (
					<li>
						<a href={item.href} {...stylex.attrs(styles.link, base.focusRing)}>
							{item.title}
						</a>
						<p {...stylex.attrs(styles.detail)}>{item.detail}</p>
						{item.date && (
							<time datetime={item.date} {...stylex.attrs(styles.date)}>
								{item.date}
							</time>
						)}
					</li>
				)}
			</For>
		</ul>
	);
}
