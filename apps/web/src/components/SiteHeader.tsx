import * as stylex from "@stylexjs/stylex";
import { For } from "solid-js";

import { GUIDES } from "../content/guides.ts";
import { currentLocale, currentPath, localized, UI } from "../i18n.ts";
import { site } from "../site.ts";
import { base } from "../ui/base.ts";
import { color, layer, line, media, space, text, weight } from "../ui/tokens.stylex.ts";

const styles = stylex.create({
	// It stays in view on the sheet's own color: a section passing under it is told apart by tone.
	header: { position: "sticky", top: 0, zIndex: layer.cover, backgroundColor: color.sheet },
	inner: {
		display: "flex",
		alignItems: "center",
		justifyContent: "space-between",
		gap: space.md,
		paddingBlock: space.sm,
		fontSize: text.ui,
		lineHeight: line.ui,
	},
	brand: { gap: space.sm, color: color.ink, fontSize: text.body, fontWeight: weight.semibold },
	logo: { display: "block", width: "1.5rem", height: "1.5rem" },
	nav: {
		display: "flex",
		alignItems: "center",
		gap: { default: space.md, [media.narrow]: space.capsule },
		color: color.muted,
		whiteSpace: "nowrap",
	},
	// The part of the site the page is in.
	current: { color: color.ink },
	// Left out on a phone, where the footer has it.
	roomy: { display: { default: "flex", [media.narrow]: "none" } },
	icon: { justifyContent: "flex-end", minWidth: "1.5rem" },
	mark: { width: "1.125rem", height: "1.125rem" },
});

const SECTIONS = [
	{ path: "/guides", label: "guides", roomy: false },
	{ path: "/alternatives", label: "alternatives", roomy: true },
	{ path: "/blog", label: "blog", roomy: false },
	{ path: "/changelog", label: "changelog", roomy: true },
] as const;

export function SiteHeader() {
	const locale = currentLocale();
	const ui = UI[locale];
	const other = locale === "en" ? "zh" : "en";
	// The 404 page has no counterpart at its own address.
	const path = currentPath();
	const translation = localized(other, path === "/404" ? "/" : path);
	// Guides keep the short addresses they have always had, outside /guides.
	const section = GUIDES.some((guide) => guide.path === path) ? "/guides" : path;
	const link = stylex.attrs(base.rowLink, base.focusRing);
	return (
		<header {...stylex.attrs(styles.header)}>
			<div {...stylex.attrs(base.frame, styles.inner)}>
				<a href={localized(locale, "/")} {...stylex.attrs(base.rowLink, styles.brand, base.focusRing)}>
					<img src="/favicon.svg" alt="" width="24" height="24" {...stylex.attrs(styles.logo)} />
					hostc
				</a>
				<nav aria-label="Site" {...stylex.attrs(styles.nav)}>
					<For each={SECTIONS}>
						{(item) => {
							const here = section === item.path || section.startsWith(`${item.path}/`);
							return (
								<a
									href={localized(locale, item.path)}
									aria-current={here ? "page" : undefined}
									{...stylex.attrs(base.rowLink, here && styles.current, item.roomy && styles.roomy, base.focusRing)}
								>
									{ui[item.label]}
								</a>
							);
						}}
					</For>
					<a href={translation} lang={other === "zh" ? "zh-CN" : "en"} aria-label={ui.otherLanguageLabel} {...link}>
						{ui.otherLanguage}
					</a>
					<a
						href={site.github}
						aria-label="GitHub"
						title="GitHub"
						{...stylex.attrs(base.rowLink, styles.icon, base.focusRing)}
					>
						<svg {...stylex.attrs(styles.mark)} viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
							<path d="M8 0c4.42 0 8 3.58 8 8a8.013 8.013 0 0 1-5.45 7.59c-.4.08-.55-.17-.55-.38 0-.27.01-1.13.01-2.2 0-.75-.25-1.23-.54-1.48 1.78-.2 3.65-.88 3.65-3.95 0-.88-.31-1.59-.82-2.15.08-.2.36-1.02-.08-2.12 0 0-.67-.22-2.2.82-.64-.18-1.32-.27-2-.27-.68 0-1.36.09-2 .27-1.53-1.03-2.2-.82-2.2-.82-.44 1.1-.16 1.92-.08 2.12-.51.56-.82 1.28-.82 2.15 0 3.06 1.86 3.75 3.64 3.95-.23.2-.44.55-.51 1.07-.46.21-1.61.55-2.33-.66-.15-.24-.6-.83-1.23-.82-.67.01-.27.38.01.53.34.19.73.9.82 1.13.16.45.68 1.31 2.69.94 0 .67.01 1.3.01 1.49 0 .21-.15.45-.55.38A7.995 7.995 0 0 1 0 8c0-4.42 3.58-8 8-8Z" />
						</svg>
					</a>
				</nav>
			</div>
		</header>
	);
}
