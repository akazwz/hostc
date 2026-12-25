import solidV2 from "eslint-plugin-solid/configs/v2";
import { defineConfig } from "oxlint";

export default defineConfig({
	plugins: ["typescript", "unicorn", "oxc", "import"],
	options: { typeAware: true },
	categories: {
		correctness: "error",
		suspicious: "warn",
	},
	rules: {
		"typescript/no-explicit-any": "error",
		"typescript/no-floating-promises": "error",
		// `flagUnions: "strict"` also catches a condition on a `Promise<T> | T` value.
		"typescript/no-misused-promises": [
			"error",
			{ checksConditionals: { flagUnions: "strict" }, checksVoidReturn: { arguments: false } },
		],
		// Wire messages and test fixtures are narrowed by assertion on purpose, and TypeScript already
		// checks that every path of a function returns.
		"typescript/no-unsafe-type-assertion": "off",
		"typescript/consistent-return": "off",
		// Also reports assertions that inference depends on, and its fix then breaks the types.
		"typescript/no-unnecessary-type-assertion": "off",
		// `void new Notification(…)` says that the object is not wanted.
		"typescript/no-meaningless-void-operator": "off",
		"import/no-cycle": "error",
		"eslint/no-underscore-dangle": ["warn", { allow: ["__HOSTC_VERSION__", "__HOSTC_DEFAULT_SERVER__"] }],
	},
	overrides: [
		{
			// `String(data)` of a `ws` message: always a Buffer here, since `binaryType` is never changed.
			files: ["apps/cli/**", "packages/client/test/**"],
			rules: {
				"typescript/no-base-to-string": "off",
				"typescript/restrict-template-expressions": "off",
				// Header objects in the tests, typed by Node.js as possibly an array.
				"typescript/no-misused-spread": "off",
			},
		},
		{
			files: ["apps/web/**"],
			// Solid's own rules: they catch what TypeScript cannot, such as destructured props.
			jsPlugins: ["eslint-plugin-solid"],
			rules: {
				...solidV2.rules,
				// Off in every preset of the plugin. In an `action`, code after an `await` runs outside
				// the action's transaction until a bare `yield`; this asks for that `yield` before writes.
				"solid/action-yield-after-await": "error",
				// Takes the harness's async methods and handlers for tracked scopes. Reads that are really untracked
				// are reported while running, by Solid's own diagnostics.
				"solid/reactivity": "off",
				"import/no-unassigned-import": "off",
				"import/no-named-as-default-member": "off",
			},
		},
	],
	settings: solidV2.settings,
	env: { builtin: true },
	ignorePatterns: ["**/.cloudflare/**", "**/dist/**", "apps/web/file-routes.d.ts"],
});
