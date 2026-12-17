import { rm, copyFile, readFile, writeFile } from "node:fs/promises";
await rm("public/assets", { recursive: true, force: true });
import { build } from "esbuild";
const { metafile } = await build({
  entryPoints: ["src/app.tsx", "src/actions.ts", "src/style.css"],
  entryNames: "[name]-[hash]",
  external: ["/runtime/*", "/assets/*"],
  metafile: true,
  outdir: "public/assets",
  bundle: true,
  splitting: true,
  format: "esm",
  target: "es2022",
  minify: true,
  define: { "process.env.NODE_ENV": '"production"' },
});
await copyFile(
  "node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2",
  "public/assets/inter.woff2",
);
await copyFile(
  "node_modules/@fontsource-variable/inter/LICENSE",
  "public/assets/inter-license.txt",
);

// The page and bridge must load the same inventory module. Keep the
// protocol's stable action URL while fingerprinting application assets.
function asset(source) {
  const match = Object.entries(metafile.outputs).find(
    ([, output]) => output.entryPoint === source,
  );
  if (!match) throw new Error("Missing build entry for " + source);
  return match[0].slice("public".length);
}
const template = await readFile("templates/index.html", "utf8");
await writeFile(
  "public/index.html",
  template
    .replace("{{style}}", asset("src/style.css"))
    .replace("{{app}}", asset("src/app.tsx")),
);
await writeFile(
  "public/assets/actions.js",
  "export * from " + JSON.stringify(asset("src/actions.ts")) + ";\n",
);
