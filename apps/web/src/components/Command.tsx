import * as stylex from "@stylexjs/stylex";

import { currentLocale, UI } from "../i18n.ts";
import { base } from "../ui/base.ts";
import { color, font, line, radius, space, text } from "../ui/tokens.stylex.ts";

const styles = stylex.create({
	box: {
		display: "flex",
		alignItems: "center",
		width: "fit-content",
		maxWidth: "100%",
		gap: space.md,
		marginBlockEnd: space.md,
		paddingBlock: space.inset,
		paddingInline: `${space.md} ${space.inset}`,
		borderRadius: radius.box,
		backgroundColor: color.well,
	},
	command: {
		flexGrow: 1,
		minWidth: 0,
		fontFamily: font.mono,
		fontSize: text.ui,
		lineHeight: line.body,
		// A command too long for a phone goes on to the next line, so that no part of it is cut off.
		overflowWrap: "anywhere",
	},
	large: { fontSize: text.body },
	prompt: { color: color.muted, userSelect: "none" },
	code: { fontFamily: "inherit", userSelect: "all" },
	// Wide enough for both of its words, so that the box keeps its width when they change. No `display` here:
	// copy.js reveals the button by clearing `hidden`.
	button: { flexShrink: 0, minWidth: "4.75rem" },
});

/**
 * A command to run, with a button that copies it. public/copy.js shows and wires the button. `primary` is for
 * the home page, where running it is what the page is for.
 */
export function Command(props: { children: string; primary?: boolean }) {
	const ui = UI[currentLocale()];
	return (
		<div {...stylex.attrs(base.forcedEdge, styles.box)}>
			<div {...stylex.attrs(styles.command, props.primary && styles.large)}>
				<span aria-hidden="true" {...stylex.attrs(styles.prompt)}>
					{"$ "}
				</span>
				<code {...stylex.attrs(styles.code)}>{props.children}</code>
			</div>
			<button
				type="button"
				hidden
				data-copy={props.children}
				data-copied={ui.copied}
				{...stylex.attrs(
					base.forcedEdge,
					base.capsule,
					props.primary ? base.primary : base.soft,
					styles.button,
					base.focusRing,
				)}
			>
				{ui.copy}
			</button>
		</div>
	);
}
