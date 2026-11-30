import { build } from "esbuild";
import { cp, mkdir, mkdtemp, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";

await mkdir("dist", { recursive: true });
const staging = await mkdtemp("dist/ui-build-");
const output = "dist/public";

try {
  const bundle = await build({
    entryPoints: ["web/main.tsx"],
    outdir: path.join(staging, "ui"),
    entryNames: "app-[hash]",
    chunkNames: "chunk-[hash]",
    assetNames: "asset-[hash]",
    bundle: true,
    splitting: true,
    minify: true,
    metafile: true,
    format: "esm",
    target: "es2022",
    jsx: "automatic",
    external: ["../fonts/*"],
    define: { "process.env.NODE_ENV": '"production"' },
  });

  const entry = Object.entries(bundle.metafile.outputs).find(
    ([, asset]) => asset.entryPoint === "web/main.tsx"
  );
  if (!entry || !entry[1].cssBundle) throw new Error("Missing UI entry or stylesheet");
  const js = "ui/" + path.basename(entry[0]);
  const css = "ui/" + path.basename(entry[1].cssBundle);

  for (const asset of ["fonts", "templates", "icon.svg", "manifest.json", "media-prep.js"]) {
    await cp(path.join("public", asset), path.join(staging, asset), { recursive: true });
  }
  const page = await readFile("web/index.html", "utf8");
  await writeFile(path.join(staging, "index.html"), page.replace("{{script}}", js).replace("{{style}}", css));
  await writeFile(path.join(staging, "ui/build.json"), JSON.stringify({ entry: js, css }));
  await rm(output, { recursive: true, force: true });
  await rename(staging, output);
} finally {
  await rm(staging, { recursive: true, force: true });
}
