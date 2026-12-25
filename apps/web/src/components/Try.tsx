import * as stylex from "@stylexjs/stylex";

import { line, space, text, weight } from "../ui/tokens.stylex.ts";
import { Command } from "./Command.tsx";

const styles = stylex.create({
	try: { marginBlockStart: space.block },
	title: {
		marginBlock: `0 ${space.md}`,
		fontSize: text.subtitle,
		fontWeight: weight.semibold,
		lineHeight: line.subtitle,
	},
});

/** The end of an article: the command, for someone who has read enough. */
export function Try(props: { title: string }) {
	return (
		<section {...stylex.attrs(styles.try)}>
			<h2 {...stylex.attrs(styles.title)}>{props.title}</h2>
			<Command>npx hostc@latest 3000</Command>
		</section>
	);
}
