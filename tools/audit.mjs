import fs from "node:fs";
import path from "node:path";

import { compareCodePoints, flattenTranslations } from "../src/i18n-tree.mjs";
import { auditAgainstInstalled } from "../src/validate.mjs";
import {
  PROJECT_ROOT,
  loadInstalledEnvironment,
  loadPatches,
  parseCliArgs,
  readJsonFile,
} from "./fs-io.mjs";

const options = parseCliArgs(process.argv.slice(2));
const { coreEnKeys, systemEnKeys, installedModules } = loadInstalledEnvironment(options);
const { flatByModule: patchesByModule } = loadPatches(path.join(PROJECT_ROOT, "patches"));

const langDir = path.join(PROJECT_ROOT, "module", "lang");
const langFilesByModuleId = new Map();
if (fs.existsSync(langDir)) {
  const files = fs
    .readdirSync(langDir, { withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith(".json"))
    .map((entry) => entry.name)
    .sort(compareCodePoints);
  for (const filename of files) {
    const moduleId = filename.slice(0, -".json".length);
    langFilesByModuleId.set(moduleId, flattenTranslations(readJsonFile(path.join(langDir, filename))));
  }
}

const report = auditAgainstInstalled({
  langFilesByModuleId,
  patchesByModule,
  installedModules,
  coreEnKeys,
  systemEnKeys,
});

console.log("Audit summary:");
console.log(`  Upstream official cn overlaps : ${report.upstreamOverlapKeys.length}`);
console.log(`  Core / system / meta overlaps : ${report.coreOrSystemOverlapKeys.length}`);
console.log(`  Stale keys not in current en  : ${report.staleKeys.length}`);
console.log(`  Superseded patch keys         : ${report.supersededPatches.length}`);
console.log(`  Placeholder warnings          : ${report.placeholderWarnings.length}`);
console.log(`  Modules with partial/0 cover  : ${report.untranslatedModules.length}`);

if (report.upstreamOverlapKeys.length > 0) {
  console.error("\nUpstream official cn overlaps (run `npm run sync` to clear):");
  for (const item of report.upstreamOverlapKeys.slice(0, 30)) {
    console.error(`  [${item.moduleId}] ${item.key}`);
  }
}

if (report.coreOrSystemOverlapKeys.length > 0) {
  console.error("\nCore / system / shared key overlaps (run `npm run sync` to clear):");
  for (const item of report.coreOrSystemOverlapKeys.slice(0, 30)) {
    console.error(`  [${item.moduleId}] ${item.key}`);
  }
}

if (report.staleKeys.length > 0) {
  console.log("\nStale keys (not present in installed module en.json):");
  for (const item of report.staleKeys.slice(0, 20)) {
    console.log(`  [${item.moduleId}] ${item.key}`);
  }
}

if (report.supersededPatches.length > 0) {
  console.log("\nSuperseded patch keys (now covered by upstream official cn):");
  for (const item of report.supersededPatches) {
    console.log(`  [${item.moduleId}] ${item.key}`);
  }
}

if (report.placeholderWarnings.length > 0) {
  console.log("\nPlaceholder warnings:");
  for (const { moduleId, diff } of report.placeholderWarnings) {
    console.log(
      `  [${moduleId}] ${diff.key} (missing=[${diff.missingInTarget.join(", ")}] extra=[${diff.extraInTarget.join(", ")}] unclosed=[${diff.unclosedInTarget.join(", ")}])`
    );
  }
}

if (report.untranslatedModules.length > 0) {
  console.log("\nInstalled modules with remaining untranslated EN keys:");
  for (const mod of report.untranslatedModules) {
    console.log(
      `  ${mod.id}: covered=${mod.coveredCount}/${mod.enCount} (officialCn=${mod.officialCnCount})`
    );
  }
}

if (report.upstreamOverlapKeys.length > 0 || report.coreOrSystemOverlapKeys.length > 0) {
  process.exit(1);
}
