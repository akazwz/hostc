import * as stylex from "@stylexjs/stylex";
import { Loading, type ParentProps } from "solid-js";

import { SiteFooter } from "./components/SiteFooter.tsx";
import { SiteHeader } from "./components/SiteHeader.tsx";
import { currentPath } from "./i18n.ts";
import { Router } from "./router.ts";
import { color, font, line, text } from "./ui/tokens.stylex.ts";

import "./global.css";

const styles = stylex.create({
	site: {
		display: "flex",
		flexDirection: "column",
		minHeight: "100dvh",
		backgroundColor: color.sheet,
		color: color.ink,
		fontFamily: font.body,
		fontSize: text.body,
		lineHeight: line.body,
		overflowWrap: "break-word",
		// Chinese and the Latin words next to it stand a little apart, where the browser knows how.
		textAutospace: "normal",
	},
	content: { flexGrow: 1 },
});

function Shell(props: ParentProps) {
	// The home page spreads; every other page is one column to read, header and footer included.
	const wide = currentPath() === "/";
	return (
		<div {...stylex.attrs(styles.site)}>
			<SiteHeader wide={wide} />
			<div {...stylex.attrs(styles.content)}>
				<Loading>{props.children}</Loading>
			</div>
			<SiteFooter wide={wide} />
		</div>
	);
}

export default function App() {
	return <Router>{(props) => <Shell>{props.children}</Shell>}</Router>;
}
