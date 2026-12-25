// Fails when a style writes a design value of its own instead of reading a token
// (src/ui/tokens.stylex.ts of each web app): a color, a weight, a line height, a font size, a
// corner, a space, a duration, an easing curve, a media query, or a
// `:hover` outside `[media.hover]`. Any border or shadow fails too.
// The size and place of one particular thing (its width, its height, its offset) are its own and
// may be written where it is styled; so may a length in `em`, which follows the text around it.
// Reads every `stylex.create`, `createTheme`, `keyframes`, `viewTransitionClass` and
// `positionTry` in src as syntax, so a value is found wherever it is written. The two files that
// define the design (the tokens and src/ui/base.ts) are where literals belong.
//
// Run by `pnpm check` with the apps to read. Prints `file:line: what` and exits with 1.
import { globSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

import { parseSync } from "oxc-parser";

const LENGTH = /(?<![\w-])-?\d*\.?\d+(px|rem|ch|ex|lh|rlh|cap|pt|cm|mm|in)\b/;
const TIME = /(?<![\w.-])\d*\.?\d+m?s\b/;
const COLOR_FUNCTION = /#[0-9a-fA-F]{3,8}\b|\b(rgba?|hsla?|hwb|lab|lch|oklab|oklch|color|color-mix|light-dark)\(/;
const EASING = /\b(cubic-bezier|steps|linear)\(/;
// The named colors of CSS Color 4. System colors (`Canvas`, `Highlight`) and `transparent`
// and `currentColor` are not among them: those are allowed.
const NAMED_COLOR = new RegExp(
	`(?<![\\w-])(${[
		"aliceblue antiquewhite aqua aquamarine azure beige bisque black blanchedalmond blue",
		"blueviolet brown burlywood cadetblue chartreuse chocolate coral cornflowerblue cornsilk",
		"crimson cyan darkblue darkcyan darkgoldenrod darkgray darkgreen darkgrey darkkhaki",
		"darkmagenta darkolivegreen darkorange darkorchid darkred darksalmon darkseagreen",
		"darkslateblue darkslategray darkslategrey darkturquoise darkviolet deeppink deepskyblue",
		"dimgray dimgrey dodgerblue firebrick floralwhite forestgreen fuchsia gainsboro ghostwhite",
		"gold goldenrod gray green greenyellow grey honeydew hotpink indianred indigo ivory khaki",
		"lavender lavenderblush lawngreen lemonchiffon lightblue lightcoral lightcyan",
		"lightgoldenrodyellow lightgray lightgreen lightgrey lightpink lightsalmon lightseagreen",
		"lightskyblue lightslategray lightslategrey lightsteelblue lightyellow lime limegreen linen",
		"magenta maroon mediumaquamarine mediumblue mediumorchid mediumpurple mediumseagreen",
		"mediumslateblue mediumspringgreen mediumturquoise mediumvioletred midnightblue mintcream",
		"mistyrose moccasin navajowhite navy oldlace olive olivedrab orange orangered orchid",
		"palegoldenrod palegreen paleturquoise palevioletred papayawhip peachpuff peru pink plum",
		"powderblue purple rebeccapurple red rosybrown royalblue saddlebrown salmon sandybrown",
		"seagreen seashell sienna silver skyblue slateblue slategray slategrey snow springgreen",
		"steelblue tan teal thistle tomato turquoise violet wheat white whitesmoke yellow",
		"yellowgreen",
	]
		.join(" ")
		.split(" ")
		.join("|")})(?![\\w-])`,
	"i",
);
// Surfaces are told apart by tone: any border or shadow fails, tokens included. The edge that forced colors
// need is `base.forcedEdge`.
const EDGE = /^(box|text)Shadow$|^border(Top|Right|Bottom|Left|Block|Inline)?(Start|End)?(Width|Style|Color)?$/;

// The size and place of one thing, as opposed to what things share.
const OWN_SIZE =
	/^(min|max)?(width|height)$|^(min|max)?(inline|block)Size$|^(top|right|bottom|left)$|^inset|^gridTemplate|^(transform|translate|containIntrinsicSize|maskImage)$/i;
// In a mask, black and white say how much shows through, not what color it is.
const MASK = /^mask/;

// Numbers that are not lengths.
const UNITLESS = new Set([
	"opacity",
	"zIndex",
	"flexGrow",
	"flexShrink",
	"order",
	"WebkitLineClamp",
	"lineClamp",
	"aspectRatio",
	"scale",
	"flex",
	"gridColumnStart",
	"gridColumnEnd",
	"gridRowStart",
	"gridRowEnd",
	"animationIterationCount",
	"fillOpacity",
	"strokeOpacity",
	"tabSize",
]);
const NOTHING = new Set(["0", "0s", "0ms"]);

// The files that define what the rest uses. Their literals are the design.
const defining = new Set(["src/ui/tokens.stylex.ts", "src/ui/base.ts"]);

const styling = /^stylex\.(create|createTheme|keyframes|viewTransitionClass|positionTry)$/;

let failed = 0;
let source = "";
let file = "";

const fail = (node, message) => {
	const line = source.slice(0, node.start).split("\n").length;
	const code = source.slice(node.start, node.end).split("\n")[0].trim();
	console.error(`${file}:${line}: ${message}\n  ${code}`);
	failed += 1;
};

const keyOf = (property) => {
	const { key } = property;
	if (property.computed) return `[${source.slice(key.start, key.end)}]`;
	return key.type === "Identifier" ? key.name : String(key.value);
};

// The literal text of a value, with the expressions of a template literal left out: those
// are tokens.
const textOf = (node) => {
	if (node.type === "Literal" && typeof node.value === "string") return node.value;
	if (node.type === "TemplateLiteral") return node.quasis.map((part) => part.value.cooked).join(" ");
	return undefined;
};

// The property a value belongs to: the conditions and pseudo-classes in between do not count.
const propertyOf = (path) => path.findLast((key) => !/^[:@[]/.test(key) && key !== "default") ?? "";

function checkValue(node, path) {
	const name = propertyOf(path);
	if (EDGE.test(name)) {
		if (!["0", "none"].includes(String(node.value)))
			fail(node, "surfaces are told apart by tone, not by a line or a shadow");
		return;
	}
	if (node.type === "Literal" && typeof node.value === "number") {
		if (name === "fontWeight") fail(node, "weights come from `weight`");
		else if (name === "lineHeight") fail(node, "line heights come from `line`");
		else if (node.value !== 0 && !UNITLESS.has(name) && !OWN_SIZE.test(name))
			fail(node, `lengths come from tokens: ${name}`);
		return;
	}
	const text = textOf(node);
	if (text === undefined || NOTHING.has(text.trim())) return;
	if (name === "fontWeight" && text !== "inherit") fail(node, "weights come from `weight`");
	else if (name === "lineHeight" && /\d/.test(text)) fail(node, "line heights come from `line`");
	else if (COLOR_FUNCTION.test(text) || (!MASK.test(name) && NAMED_COLOR.test(text))) {
		fail(node, "colors come from `color`");
	} else if (!OWN_SIZE.test(name) && LENGTH.test(text)) fail(node, `lengths come from tokens: ${name}`);
	else if (EASING.test(text)) fail(node, "easing curves come from tokens");
	else if (/(Duration|Delay)$/i.test(name) && TIME.test(text.replace(/(?<![\w.-])0m?s\b/g, ""))) {
		fail(node, "durations come from `motion`");
	}
}

function walkStyle(node, path) {
	switch (node.type) {
		case "ObjectExpression":
			for (const property of node.properties) {
				if (property.type !== "Property") continue;
				const key = keyOf(property);
				if (/^@media\b/.test(key)) fail(property.key, "media queries come from `media`");
				if (key === ":hover" && !path.includes("[media.hover]")) {
					fail(property.key, "hover is written inside `[media.hover]`");
				}
				walkStyle(property.value, [...path, key]);
			}
			return;
		// A dynamic style: `(width) => ({ width })`.
		case "ArrowFunctionExpression":
			walkStyle(node.body, path);
			return;
		case "ParenthesizedExpression":
		case "TSAsExpression":
		case "TSSatisfiesExpression":
			walkStyle(node.expression, path);
			return;
		case "ConditionalExpression":
			walkStyle(node.consequent, path);
			walkStyle(node.alternate, path);
			return;
		case "ArrayExpression":
			for (const element of node.elements) if (element) walkStyle(element, path);
			return;
		default:
			checkValue(node, path);
	}
}

function visit(node) {
	if (node === null || typeof node !== "object") return;
	if (Array.isArray(node)) {
		node.forEach(visit);
		return;
	}
	if (node.type === "CallExpression") {
		const callee = source.slice(node.callee.start, node.callee.end);
		if (styling.test(callee)) for (const argument of node.arguments) walkStyle(argument, []);
	}
	for (const value of Object.values(node)) visit(value);
}

for (const app of process.argv.slice(2)) {
	for (const path of globSync("src/**/*.{ts,tsx}", { cwd: app }).toSorted()) {
		if (path.endsWith(".d.ts") || defining.has(path)) continue;
		file = `${app}/${path}`;
		source = readFileSync(resolve(app, path), "utf8");
		const { program, errors } = parseSync(file, source);
		if (errors.length > 0) {
			console.error(`${file}: could not be read: ${errors[0].message}`);
			failed += 1;
			continue;
		}
		visit(program);
	}
}
process.exit(failed > 0 ? 1 : 0);
