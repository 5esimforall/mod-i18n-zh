import { execFileSync } from "node:child_process";
import path from "node:path";

import { PROJECT_ROOT, collectMjsFiles } from "./fs-io.mjs";

const files = ["src", "tools", "tests"].flatMap((dir) =>
  collectMjsFiles(path.join(PROJECT_ROOT, dir))
);

for (const file of files) {
  execFileSync(process.execPath, ["--check", file], { stdio: "inherit" });
}

console.log(`Syntax OK: ${files.length} files`);
