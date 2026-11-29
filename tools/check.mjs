import fs from "node:fs";
import path from "node:path";

import { compareCodePoints } from "../src/i18n-tree.mjs";
import { validatePackageState } from "../src/validate.mjs";
import { PROJECT_ROOT, loadPatches, readJsonFile } from "./fs-io.mjs";

const moduleDir = path.join(PROJECT_ROOT, "module");
const manifestPath = path.join(moduleDir, "module.json");
const langDir = path.join(moduleDir, "lang");
const patchesDir = path.join(PROJECT_ROOT, "patches");

const manifest = readJsonFile(manifestPath);

const langFilesByPath = new Map();
if (fs.existsSync(langDir)) {
  const files = fs
    .readdirSync(langDir, { withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith(".json"))
    .map((entry) => entry.name)
    .sort(compareCodePoints);
  for (const filename of files) {
    langFilesByPath.set(`lang/${filename}`, readJsonFile(path.join(langDir, filename)));
  }
}

const { rawByModule: patchesByModule } = loadPatches(patchesDir);
const report = validatePackageState({
  manifest,
  langFilesByPath,
  patchesByModule,
});

for (const warning of report.warnings) {
  console.warn(`WARN [${warning.code}] ${warning.file}: ${warning.message}`);
}

for (const error of report.errors) {
  console.error(`ERR  [${error.code}] ${error.file}: ${error.message}`);
}

if (!report.ok) {
  console.error(`Check FAILED: ${report.errors.length} error(s)`);
  process.exit(1);
}

console.log(`Check OK: ${report.moduleCount} modules, ${report.totalKeys} keys`);
