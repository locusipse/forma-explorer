import { buildViewer } from "@locusipse/ui-framework/build";
import {
  readFileSync,
  writeFileSync,
  rmSync,
  readdirSync,
  lstatSync,
} from "node:fs";
import { writeNotices } from "./notices.js";

// Retire assets left by pre-redesign builds without deleting live run indexes.
rmSync("../dist/classic.html", { force: true });
if (lstatSync("../dist/assets", { throwIfNoEntry: false })?.isDirectory()) {
  for (const file of readdirSync("../dist/assets")) {
    if (/^index-[a-zA-Z0-9_-]+\.(js|css)$/.test(file))
      rmSync("../dist/assets/" + file);
  }
}
await buildViewer({
  entry: "app.js",
  out: "../dist",
  globalName: "FormaViewer",
  script: "prototype.js",
});
const html = readFileSync("../dist/prototype.html", "utf8").replace(
  "<title>Locusipse</title>",
  "<title>Forma Explorer</title>",
);
for (const file of ["prototype.html", "index.html"])
  writeFileSync("../dist/" + file, html);
await writeNotices("../dist");
