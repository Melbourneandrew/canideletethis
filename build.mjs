import { rm, copyFile } from "node:fs/promises";
await rm("public/assets", { recursive: true, force: true });
import { build } from "esbuild";
await build({
  entryPoints: ["src/app.tsx", "src/actions.ts"],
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
