# hostc website

hostc.dev is Solid 2 with file routes in `src/routes`, rendered to static HTML at build time by
`prerender-crawler`. Solid only runs during the build: `vite.config.ts` removes its scripts from the
output, because pages are text and links and hydrating them would only cost download time. Styles are
StyleX. No component library, no web fonts. Solid 2 is not React or Solid 1: read
`node_modules/solid-js/CHEATSHEET.md` before writing components.

The site exists to explain hostc and to be found by people searching for what it does.

## Design

The look is the landing-page half of the owner's `client-template` design system: quiet, all grey, one
main action in ink. Every value is in `src/ui/tokens.stylex.ts`; `pnpm lint:design` fails on a literal, and
on any border or shadow. When a value is missing, change the tokens instead of making an exception.

- No brand hue. The orange stays in the logo. Green marks a request that went through, in the terminal on the home page only.
- Surfaces are told apart by tone. Sections of the home page fill the width and alternate between `sheet`
  and `floor`; the footer is `floor`, so the last section is `sheet`. Tables and lists use space, not lines.
- Five sizes of type, each meaning one thing (see `text`). Don't pick an in-between size.
- Every page, header and footer included, sits in the one frame `base.frame`, and its title starts at the frame's
  left edge, so going from page to page moves nothing. Never give a page a width of its own: narrow what is inside.
- Pages are built from `src/ui/Page.tsx`: `PageHead` for every title, `Article` for what is read (its sections and
  related pages stand beside it), `Rows` for an index. The header marks the part of the site a page is in.
- Items side by side are about as long as each other: a short name and one sentence, 12 to 18 English
  words or 20 to 35 Chinese characters. Say a thing in one place only.
- One `primary` button per page, and only the home page has one: copying the command.
- The home page explains itself in words and real output: the slogan, the command, three steps, and what the CLI
  prints (`src/components/Terminal.tsx`, line for line). No invented websites, device mock-ups or before-and-after
  code: visitors didn't know what they were looking at.
- Nothing is cut off or scrolls sideways on a phone, code blocks aside. `src/ui/Table.tsx` turns each row into a list there.
- Forced colors take fills away: anything told apart by its fill also gets `base.forcedEdge`.

## Rules

- A page sets its head through `src/components/Head.tsx`. A page nothing links to is not built, so
  link it from the footer or a list.
- Markdown renders through `src/ui/Markdown.tsx`, node by node, so it uses StyleX too. It throws on a
  node type it doesn't know: add the type there. Guides are Markdown in `content/guides`.
- `/changelog` renders `apps/cli/CHANGELOG.md`. Blog posts are Markdown in `content/blog`, Chinese in
  `content/blog/zh`, with `title`, `description` and `date`. Write a post only when it has something
  to teach, and never to fill a schedule.
- Comparisons live in `src/content/alternatives.ts`. Be fair: each page says when the other product
  is the better choice, and links its sources.
- Check both schemes, a 390px and a 320px phone, forced colors and reduced motion after changes.
- After a change, run `WEB_DOMAIN=hostc.dev pnpm -F web build` and open the built pages in a browser. A build can succeed with
  pages that look wrong.
- Statements about other products come from their documentation. Update `CHECKED_ON` in
  `src/content/alternatives.ts` when you recheck them, and write that a thing is not stated rather
  than guess.
- English and Chinese pages say the same thing: change both.
- Every statement about hostc must match the code; check the server, client and CLI before writing it.
- The social card is brand first: the logo mark, the `hostc` wordmark in a bold serif, the slogan and
  one small line, with color only in the mark. The user preferred it over busier redesigns (gradient
  text, glows, a command box); keep it and change only its words.
- The social card `og-image.png` (1200×630) is `og-image.svg` rendered by Chrome, which has the
  system font the SVG names:
  `"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless=new --user-data-dir=/tmp/og-profile --hide-scrollbars --window-size=1200,630 --screenshot=og-image.png "file://$PWD/og-image.svg"`
  (it may not exit; stop it once the file exists). GitHub's social preview wants 1280×640: widen the
  `viewBox` and the background rectangles instead of padding the PNG, or the glow shows a seam.
- `llms.txt` is the guide for coding agents; keep it in step with the CLI's behaviour and messages.
- Merging to `main` deploys the site (Workers Builds). By hand: `WEB_DOMAIN=hostc.dev pnpm deploy:web`
  from the repository root.
