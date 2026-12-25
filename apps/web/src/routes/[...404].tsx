import * as stylex from "@stylexjs/stylex";

import { Head } from "../components/Head.tsx";
import { currentLocale, localized, UI } from "../i18n.ts";
import { base } from "../ui/base.ts";
import { Page, PageHead } from "../ui/Page.tsx";

/**
 * Built as 404.html and zh/404.html. Cloudflare serves the nearest one with a 404 status for any
 * address with no file.
 */
export default function NotFound() {
	const locale = currentLocale();
	const ui = UI[locale];
	return (
		<Page>
			<Head title={`${ui.notFoundTitle} · hostc`} description={ui.notFoundBody} />
			<PageHead title={ui.notFoundTitle} lead={ui.notFoundBody} />
			<p>
				<a href={localized(locale, "/")} {...stylex.attrs(base.textLink, base.focusRing)}>
					{ui.notFoundLink}
				</a>
			</p>
		</Page>
	);
}
