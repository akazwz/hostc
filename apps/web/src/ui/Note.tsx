import type { JSX } from "@solidjs/web";
import * as stylex from "@stylexjs/stylex";

import { color, line, space, text } from "./tokens.stylex.ts";

const styles = stylex.create({
	note: { marginBlock: `${space.md} ${space.lg}`, color: color.muted, fontSize: text.ui, lineHeight: line.ui },
});

/** Small print about what is above it. */
export function Note(props: { children: JSX.Element }) {
	return <p {...stylex.attrs(styles.note)}>{props.children}</p>;
}
