import type { JSX } from "@solidjs/web";
import * as stylex from "@stylexjs/stylex";
import { marked, type Token, type Tokens } from "marked";
import { For } from "solid-js";

import { Command } from "../components/Command.tsx";
import { base } from "./base.ts";
import { Cell, Table, TableRow } from "./Table.tsx";
import { color, font, line, radius, space, text, tracking, weight } from "./tokens.stylex.ts";

const styles = stylex.create({
	h2: {
		// The first thing on a page starts at its top.
		marginBlockStart: { default: space.block, ":first-child": 0 },
		marginBlockEnd: space.sm,
		fontSize: text.subtitle,
		fontWeight: weight.semibold,
		lineHeight: line.subtitle,
		letterSpacing: tracking.title,
	},
	h3: { marginBlock: `${space.lg} ${space.xs}`, fontSize: text.body, fontWeight: weight.semibold },
	p: { marginBlock: `0 ${space.md}` },
	list: { marginBlock: `0 ${space.md}`, paddingInlineStart: space.lg },
	item: { marginBlockEnd: space.sm },
	code: {
		paddingInline: space.xs,
		borderRadius: radius.text,
		backgroundColor: color.well,
		fontFamily: font.mono,
		fontSize: "0.88em",
		overflowWrap: "anywhere",
	},
	pre: {
		marginBlock: `0 ${space.md}`,
		padding: space.md,
		overflowX: "auto",
		borderRadius: radius.panel,
		backgroundColor: color.well,
		fontFamily: font.mono,
		fontSize: text.ui,
		lineHeight: line.ui,
		tabSize: 2,
	},
	// `pre` alone sets the font of what is in it.
	plain: { fontFamily: "inherit" },
});

export function H2(props: { children: JSX.Element; id?: string }) {
	return (
		<h2 id={props.id} {...stylex.attrs(styles.h2)}>
			{props.children}
		</h2>
	);
}

export function Paragraph(props: { children: JSX.Element }) {
	return <p {...stylex.attrs(styles.p)}>{props.children}</p>;
}

export function List(props: { children: JSX.Element }) {
	return <ul {...stylex.attrs(styles.list)}>{props.children}</ul>;
}

export function Item(props: { children: JSX.Element }) {
	return <li {...stylex.attrs(styles.item)}>{props.children}</li>;
}

export function Prose(props: { children: JSX.Element; lang?: string }) {
	return <div lang={props.lang}>{props.children}</div>;
}

/** The address of a heading within its page, in either language. */
function headingId(words: string): string {
	return words
		.toLowerCase()
		.replaceAll(/[^\p{L}\p{N}]+/gu, "-")
		.replaceAll(/^-|-$/g, "");
}

/** The sections of a Markdown document, for the list beside it. */
export function sections(source: string): { id: string; label: string }[] {
	return marked
		.lexer(source)
		.filter((token): token is Tokens.Heading => token.type === "heading" && token.depth === 2)
		.map((heading) => ({ id: headingId(heading.text), label: heading.text.replaceAll("`", "") }));
}

function inline(tokens: Token[] | undefined): JSX.Element {
	return (tokens ?? []).map((token) => {
		switch (token.type) {
			case "strong":
				return <strong>{inline((token as Tokens.Strong).tokens)}</strong>;
			case "em":
				return <em>{inline((token as Tokens.Em).tokens)}</em>;
			case "codespan":
				return <code {...stylex.attrs(styles.code)}>{(token as Tokens.Codespan).text}</code>;
			case "link":
				return (
					<a href={(token as Tokens.Link).href} {...stylex.attrs(base.textLink, base.focusRing)}>
						{inline((token as Tokens.Link).tokens)}
					</a>
				);
			case "text": {
				const nested = (token as Tokens.Text).tokens;
				return nested ? inline(nested) : (token as Tokens.Text).text;
			}
			case "escape":
				return (token as Tokens.Escape).text;
			case "br":
				return <br />;
			default:
				throw new Error(`Unsupported inline Markdown: ${token.type}`);
		}
	});
}

function block(token: Token): JSX.Element {
	switch (token.type) {
		case "heading": {
			const heading = token as Tokens.Heading;
			if (heading.depth === 2) {
				return <H2 id={headingId(heading.text)}>{inline(heading.tokens)}</H2>;
			}
			return <h3 {...stylex.attrs(styles.h3)}>{inline(heading.tokens)}</h3>;
		}
		case "paragraph":
			return <Paragraph>{inline((token as Tokens.Paragraph).tokens)}</Paragraph>;
		case "text":
			return inline((token as Tokens.Text).tokens);
		case "list": {
			const list = token as Tokens.List;
			const items = list.items.map((item) => <Item>{item.tokens.map(block)}</Item>);
			return list.ordered ? (
				<ol {...stylex.attrs(styles.list)}>{items}</ol>
			) : (
				<ul {...stylex.attrs(styles.list)}>{items}</ul>
			);
		}
		case "code": {
			const code = token as Tokens.Code;
			// A single shell command gets a copy button; anything else is just shown.
			if (code.lang === "sh" && !code.text.includes("\n")) {
				return <Command>{code.text}</Command>;
			}
			return (
				<pre {...stylex.attrs(base.forcedEdge, styles.pre)}>
					<code {...stylex.attrs(styles.plain)}>{code.text}</code>
				</pre>
			);
		}
		case "table": {
			const table = token as Tokens.Table;
			return (
				<Table columns={table.header.slice(1).map((cell) => inline(cell.tokens))}>
					<For each={table.rows}>
						{([name, ...cells]) => (
							<TableRow name={name && inline(name.tokens)}>
								<For each={cells}>
									{(cell, index) => <Cell label={table.header[index() + 1]?.text ?? ""}>{inline(cell.tokens)}</Cell>}
								</For>
							</TableRow>
						)}
					</For>
				</Table>
			);
		}
		case "space":
			return null;
		default:
			throw new Error(`Unsupported Markdown: ${token.type}`);
	}
}

/** Renders Markdown as components, so its text uses the same styles as everything else. */
export function Markdown(props: { source: string; lang?: string }) {
	return <Prose {...(props.lang ? { lang: props.lang } : {})}>{marked.lexer(props.source).map(block)}</Prose>;
}
