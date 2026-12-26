// Fails when packages/protocol/src/gen is not what `pnpm gen` writes for proto/. Compares the description of the
// messages inside the generated code, so it needs no network: the plugin itself runs on buf.build.
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import path from "node:path";
import { pathToFileURL } from "node:url";

const root = path.resolve(import.meta.dirname, "..");
const { resolve } = createRequire(path.join(root, "packages/protocol/package.json"));
const load = (name) => import(pathToFileURL(resolve(name)).href);
const { fromBinary, toJson } = await load("@bufbuild/protobuf");
const { FileDescriptorProtoSchema, FileDescriptorSetSchema } = await load("@bufbuild/protobuf/wkt");

/** The description as text. JSON names follow from the field names, and only one side writes them down. */
const describe = (proto) =>
	JSON.stringify(toJson(FileDescriptorProtoSchema, proto), (key, value) => (key === "jsonName" ? undefined : value));

const image = execFileSync("pnpm", ["exec", "buf", "build", "--exclude-source-info", "-o", "-#format=binpb"], {
	cwd: root,
});
for (const file of fromBinary(FileDescriptorSetSchema, image).file) {
	const generated = path.join(root, "packages/protocol/src/gen", file.name.replace(/\.proto$/, "_pb.js"));
	const exported = Object.values(await import(pathToFileURL(generated).href)).find(({ kind }) => kind === "file");
	if (describe(exported.proto) !== describe(file)) {
		console.error(`${file.name} changed without its generated code. Run \`pnpm gen\` and commit the result.`);
		process.exit(1);
	}
}
console.log("Generated code matches proto/.");
