import * as stylex from "@stylexjs/stylex";

import { color, fill, frame, media, motion, radius, ring, size, space, text, weight } from "./tokens.stylex.ts";

/** Styles several components share. Like the tokens, this file defines the design, so `lint:design` skips it. */
export const base = stylex.create({
	// The column of the home page, and the narrower one of a page that is read.
	wide: { boxSizing: "content-box", maxWidth: frame.page, marginInline: "auto", paddingInline: frame.gutter },
	reading: { boxSizing: "content-box", maxWidth: frame.reading, marginInline: "auto", paddingInline: frame.gutter },
	// A link in running words. There is no link color: it has the ink of the words around it, and its underline
	// says what it is.
	textLink: {
		borderRadius: radius.text,
		color: "inherit",
		textDecorationColor: { default: color.muted, [media.hover]: { default: color.muted, ":hover": "currentColor" } },
		textDecorationLine: "underline",
		textDecorationThickness: "1px",
		textUnderlineOffset: "0.22em",
		transitionDuration: motion.quick,
		transitionProperty: "text-decoration-color",
	},
	// A link whose place already says what it is: the way around, a list of pages. A row high, so it is easy to hit.
	rowLink: {
		display: "flex",
		alignItems: "center",
		minHeight: size.row,
		borderRadius: radius.text,
		color: { default: "inherit", [media.hover]: { default: "inherit", ":hover": color.ink } },
		textDecorationLine: "none",
		transitionDuration: motion.quick,
		transitionProperty: "color",
	},
	// A capsule to press. `soft` fits any surface; `primary` is the one main action of a page.
	capsule: {
		minHeight: size.row,
		paddingBlock: 0,
		paddingInline: space.md,
		borderRadius: radius.control,
		cursor: "pointer",
		fontFamily: "inherit",
		fontSize: text.ui,
		fontWeight: weight.medium,
		textDecorationLine: "none",
		whiteSpace: "nowrap",
		transitionDuration: motion.quick,
		transitionProperty: "background-color",
	},
	soft: {
		backgroundColor: {
			default: color.hover,
			":active": color.pressed,
			[media.hover]: { default: color.hover, ":hover": color.active, ":active": color.pressed },
		},
		color: color.ink,
	},
	primary: {
		backgroundColor: {
			default: color.ink,
			":active": fill.inkPressed,
			[media.hover]: { default: color.ink, ":hover": color.inkHover, ":active": fill.inkPressed },
		},
		color: color.onInk,
	},
	// An edge that only exists under forced colors, where a fill is gone and the shape would be too.
	forcedEdge: {
		borderColor: { default: "transparent", [media.forcedColors]: "CanvasText" },
		borderStyle: { default: "none", [media.forcedColors]: "solid" },
		borderWidth: { default: 0, [media.forcedColors]: "1px" },
	},
	// The ring around what the keyboard is on, with air inside it so that it reads around a fill of ink too.
	focusRing: {
		outlineColor: { default: color.ink, [media.forcedColors]: "Highlight" },
		outlineOffset: ring.offset,
		outlineStyle: { default: "none", ":focus-visible": "solid" },
		outlineWidth: ring.width,
	},
});
