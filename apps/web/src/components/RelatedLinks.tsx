import * as stylex from "@stylexjs/stylex";
import { For } from "solid-js";

import { base } from "../ui/base.ts";
import { line, size, space, text, weight } from "../ui/tokens.stylex.ts";

const styles = stylex.create({
	section: { marginBlockStart: space.block },
	title: {
		marginBlock: `0 ${space.sm}`,
		fontSize: text.subtitle,
		fontWeight: weight.semibold,
		lineHeight: line.subtitle,
	},
	list: { margin: 0, padding: 0, listStyleType: "none" },
	item: { display: "flex", alignItems: "center", minHeight: size.row },
});

export function RelatedLinks(props: { title: string; links: { href: string; label: string }[] }) {
	return (
		<section {...stylex.attrs(styles.section)}>
			<h2 {...stylex.attrs(styles.title)}>{props.title}</h2>
			<ul {...stylex.attrs(styles.list)}>
				<For each={props.links}>
					{(link) => (
						<li {...stylex.attrs(styles.item)}>
							<a href={link.href} {...stylex.attrs(base.textLink, base.focusRing)}>
								{link.label}
							</a>
						</li>
					)}
				</For>
			</ul>
		</section>
	);
}
