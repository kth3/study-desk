import { build } from "esbuild";
import { Resvg } from "@resvg/resvg-js";
import {
  copyFileSync,
  readFileSync,
  mkdirSync,
  readdirSync,
  writeFileSync,
} from "node:fs";
import { createHash } from "node:crypto";
import { join } from "node:path";
const manifest = JSON.parse(readFileSync("extension/manifest.json", "utf8"));
if (
  manifest.version !== JSON.parse(readFileSync("package.json", "utf8")).version
)
  throw Error("Version mismatch");
const id = createHash("sha256")
  .update(Buffer.from(manifest.key, "base64"))
  .digest("hex")
  .slice(0, 32)
  .replace(/./g, (x) => String.fromCharCode(97 + parseInt(x, 16)));
for (const dir of ["dist/extension", "dist/host"])
  mkdirSync(dir, { recursive: true });
for (const f of ["index.html", "styles.css", "manifest.json", "worker.js"])
  copyFileSync("extension/" + f, "dist/extension/" + f);
const svg = readFileSync("extension/icon.svg", "utf8");
for (const n of [16, 32, 48, 128])
  writeFileSync(
    "dist/extension/icon" + n + ".png",
    new Resvg(svg, { fitTo: { mode: "width", value: n } }).render().asPng(),
  );
const opts = {
  bundle: true,
  charset: "utf8",
  metafile: true,
  legalComments: "eof",
  logLevel: "warning",
};
const ui = await build({
  ...opts,
  entryPoints: ["extension/app.ts"],
  outfile: "dist/extension/app.js",
  platform: "browser",
  target: "chrome120",
  format: "iife",
  minify: true,
});
const host = await build({
  ...opts,
  entryPoints: ["host/main.ts"],
  outfile: "dist/host/desk.cjs",
  platform: "node",
  target: "node24",
  format: "cjs",
});
const coach = await build({
  ...opts,
  entryPoints: ["host/coach-cli.ts"],
  outfile: "dist/host/coach.cjs",
  platform: "node",
  target: "node24",
  format: "cjs",
});
const packages = new Set();
for (const input of [
  ...Object.keys(ui.metafile.inputs),
  ...Object.keys(host.metafile.inputs),
  ...Object.keys(coach.metafile.inputs),
]) {
  const m = /node_modules\/((?:@[^/]+\/)?[^/]+)/.exec(input);
  if (m) packages.add(m[1]);
}
const notices = [];
for (const name of Array.from(packages).sort()) {
  const dir = "node_modules/" + name;
  const pkg = JSON.parse(readFileSync(join(dir, "package.json"), "utf8"));
  const file = readdirSync(dir).find((f) => /^licen[cs]e(\.\w+)?$/i.test(f));
  if (!file) throw Error("Missing license: " + name);
  notices.push(
    [
      name + " " + pkg.version + " · " + pkg.license,
      "https://www.npmjs.com/package/" + name + "/v/" + pkg.version,
      readFileSync(join(dir, file), "utf8"),
    ].join("\n"),
  );
}
writeFileSync(
  "dist/THIRD-PARTY.txt",
  notices.join("\n\n--------------------\n\n"),
);
console.log(
  "Study Desk",
  manifest.version,
  "· chrome-extension://" + id + "/index.html",
);
