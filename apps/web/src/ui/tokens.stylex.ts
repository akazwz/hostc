import * as stylex from "@stylexjs/stylex";

// The design in numbers, and the only file with colors, sizes and durations in it (`pnpm lint:design`).
// It is the landing-page half of the design system in client-template: all grey, one main action in ink,
// surfaces told apart by tone with no borders and no shadows, five sizes of type.

// `narrow` is the one breakpoint, 767 pixels at the usual type size; in em, so a reader who sets larger type
// gets the phone layout sooner. `hover` is a pointer that can hover, outside forced colors; `coarse` is a
// finger; `forcedColors` is a high-contrast theme that replaces the page's colors with the system's.
export const media = stylex.defineConsts({
	narrow: "@media (max-width: 47.9375em)",
	hover: "@media (hover: hover) and (forced-colors: none)",
	coarse: "@media (pointer: coarse)",
	reducedMotion: "@media (prefers-reduced-motion: reduce)",
	forcedColors: "@media (forced-colors: active)",
});

export const weight = stylex.defineConsts({
	regular: 400,
	medium: 500,
	semibold: 600,
});

// Each color is `light-dark(light, dark)` and follows the system's appearance. The sheet is what is read, the
// whitest or the darkest surface; the others step from it towards the middle grey: the floor under every
// other section, a well sunk into a sheet. Words need 4.5:1: ink is 17.6 / 15.5 on the sheet, muted 7.0 / 8.6
// there and 6.1 or more on the floor and in a well.
export const color = stylex.defineVars({
	sheet: "light-dark(#ffffff, #161616)",
	floor: "light-dark(#f0f0f0, #222222)",
	well: "light-dark(#f2f2f2, #242424)",
	ink: "light-dark(#191919, #ededed)",
	muted: "light-dark(#595959, #b3b3b3)",
	// Words on a fill of ink, and that fill under the pointer.
	onInk: "light-dark(#ffffff, #161616)",
	inkHover: "light-dark(#383838, #ffffff)",
	// States of a neutral surface, laid over whatever is under them.
	hover: "light-dark(rgba(0, 0, 0, 0.05), rgba(255, 255, 255, 0.07))",
	active: "light-dark(rgba(0, 0, 0, 0.09), rgba(255, 255, 255, 0.11))",
	pressed: "light-dark(rgba(0, 0, 0, 0.13), rgba(255, 255, 255, 0.16))",
	// Things drawn in the picture on the home page: the side in the light, the side in the shade, the inside.
	object: "light-dark(#d2d2d2, #5c5c5c)",
	objectShade: "light-dark(#bdbdbd, #494949)",
	// A phone is black in the light and a lighter grey than what it lies over in the dark.
	phone: "light-dark(#191919, #4a4a4a)",
	objectInside: "light-dark(#a8a8a8, #333333)",
	// A request that went through, in the green the command line prints it in: 7.4 / 10.1 on the sheet.
	added: "light-dark(#28612b, #9ccf94)",
});

// The ink fill held down: moved towards the words on it.
export const fill = stylex.defineConsts({
	inkPressed: `color-mix(in oklch, ${color.ink} 78%, ${color.onInk})`,
});

export const font = stylex.defineConsts({
	body: 'system-ui, -apple-system, BlinkMacSystemFont, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif',
	mono: 'ui-monospace, "SF Mono", Menlo, Consolas, "Liberation Mono", monospace',
});

// Five sizes of type, each meaning one thing:
// - `headline`: the one sentence the home page is about.
// - `title`: the title of a page, or of a section of the home page.
// - `subtitle`: between a title and the words: the line under the headline, a feature, a heading in an article.
// - `body`: what is read, and the main action.
// - `ui`: the way around, the small print, code in a block and in the demonstration.
export const text = stylex.defineVars({
	headline: "clamp(2.25rem, 1rem + 5vw, 4.5rem)",
	title: { default: "2rem", [media.narrow]: "1.5rem" },
	subtitle: { default: "1.25rem", [media.narrow]: "1.0625rem" },
	body: { default: "1.0625rem", [media.narrow]: "0.9375rem" },
	ui: { default: "0.8125rem", [media.coarse]: "0.9375rem" },
});

// The line each size sits on, in rem so that it lands on whole pixels; the headline is fluid, so a ratio.
export const line = stylex.defineVars({
	headline: "1.08",
	title: { default: "2.5rem", [media.narrow]: "2rem" },
	subtitle: { default: "1.875rem", [media.narrow]: "1.625rem" },
	body: { default: "1.75rem", [media.narrow]: "1.625rem" },
	ui: "1.25rem",
});

// Large type looks loose at the spacing made for small type.
export const tracking = stylex.defineConsts({ headline: "-0.03em", title: "-0.02em" });

// Each step twice the last, on to `block` between a section's title and its content and `section` around a
// section. `inset` is between a box and the capsule in it, `capsule` from the end of a capsule to its words.
export const space = stylex.defineVars({
	xs: "0.25rem",
	sm: "0.5rem",
	md: "1rem",
	lg: "2rem",
	block: { default: "4rem", [media.narrow]: "2rem" },
	section: { default: "8rem", [media.narrow]: "4rem" },
	inset: "0.375rem",
	capsule: "0.75rem",
});

export const size = stylex.defineVars({
	// The one height of what can be pressed. A finger needs more than a pointer.
	row: { default: "2rem", [media.coarse]: "2.75rem" },
});

export const ring = stylex.defineVars({ width: "2px", offset: "2px" });

// What stands alone is a capsule. A box around something adds its inset to the corner inside it, so that both
// turn around one center.
export const radius = stylex.defineVars({
	text: "0.375rem",
	row: "0.625rem",
	panel: "1rem",
	frame: "1.5rem",
	control: `calc(${size.row} / 2)`,
	box: `calc(${size.row} / 2 + ${space.inset})`,
	// A drawn phone, and its screen inside it: outer = inner + inset, like the rest.
	phone: { default: "2rem", [media.narrow]: "1.5rem" },
	screen: { default: "1.625rem", [media.narrow]: "1.125rem" },
});

// One frame for every page, header and footer included, so that going from page to page moves nothing: `page`.
// In it, `reading` is the column of an article, a line of about 70 Latin or 40 Chinese characters, and `rail`
// the column beside it. `label` is a narrow column of dates or versions. `gutter` is the least beside the frame.
export const frame = stylex.defineVars({
	page: "64rem",
	reading: "42.5rem",
	rail: "15rem",
	label: "9rem",
	gutter: { default: "2rem", [media.narrow]: "1rem" },
});

export const motion = stylex.defineVars({
	quick: { default: "110ms", [media.reducedMotion]: "0s" },
});

export const layer = stylex.defineConsts({ cover: 1 });
