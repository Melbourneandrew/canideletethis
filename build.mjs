import { rm } from "node:fs/promises";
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
