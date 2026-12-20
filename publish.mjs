// Keep historical prototype links valid and expose Classic only in a full build.
import { readFileSync, writeFileSync, renameSync } from "node:fs";
const page = readFileSync("dist/prototype.html", "utf8")
  .replace("<title>Locusipse</title>", "<title>Forma Explorer</title>")
  .replace("data-standalone ", "data-standalone data-classic ");
if (!page.includes("data-classic") || !page.includes("./prototype.js"))
  throw Error("Unexpected Explorer entry point");
renameSync("dist/index.html", "dist/classic.html");
writeFileSync("dist/index.html", page);
writeFileSync("dist/prototype.html", page);
