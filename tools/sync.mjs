import fs from "node:fs";
import path from "node:path";

import { flattenTranslations } from "../src/i18n-tree.mjs";
import { buildSyncPlan, renderCoverageMarkdown } from "../src/sync-plan.mjs";
import {
  PROJECT_ROOT,
  loadInstalledEnvironment,
  loadPatches,
  parseCliArgs,
  readJsonFile,
  writeJsonCanonical,
} from "./fs-io.mjs";

const options = parseCliArgs(process.argv.slice(2));
const { coreEnKeys, systemEnKeys, installedModules } = loadInstalledEnvironment(options);
const { flatByModule: patchesByModule } = loadPatches(path.join(PROJECT_ROOT, "patches"));

if (!fs.existsSync(options.sourcePath)) {
  throw new Error(`Legacy source translation file not found at "${options.sourcePath}". Pass --source to override.`);
}
const sourceMap = flattenTranslations(readJsonFile(options.sourcePath));

const plan = buildSyncPlan({
  installedModules,
  sourceMap,
  coreEnKeys,
  systemEnKeys,
  patchesByModule,
});

if (plan.collisions.length > 0) {
  console.error(`Cross-module key collisions detected (${plan.collisions.length}):`);
  for (const c of plan.collisions.slice(0, 20)) {
    console.error(`  ${c.key} -> ${c.modules.join(", ")}`);
  }
  process.exit(1);
}

const moduleDir = path.join(PROJECT_ROOT, "module");
const langDir = path.join(moduleDir, "lang");
const manifestPath = path.join(moduleDir, "module.json");
const coveragePath = path.join(PROJECT_ROOT, "docs", "coverage.md");

if (!options.dryRun) {
  fs.mkdirSync(langDir, { recursive: true });
  const expectedFiles = new Set(plan.emittedModules.map((mod) => `${mod.id}.json`));

  for (const entry of fs.readdirSync(langDir, { withFileTypes: true })) {
    if (entry.isFile() && entry.name.endsWith(".json") && !expectedFiles.has(entry.name)) {
      fs.unlinkSync(path.join(langDir, entry.name));
    }
  }

  for (const mod of plan.emittedModules) {
    writeJsonCanonical(path.join(langDir, `${mod.id}.json`), mod.serialized);
  }

  const manifest = /** @type {Record<string, unknown>} */ (readJsonFile(manifestPath));
  manifest.languages = plan.languages;
  writeJsonCanonical(manifestPath, manifest);

  fs.mkdirSync(path.dirname(coveragePath), { recursive: true });
  fs.writeFileSync(coveragePath, renderCoverageMarkdown(plan), "utf8");
}

const modeCounts = new Map();
for (const mod of plan.modules) {
  modeCounts.set(mod.mode, (modeCounts.get(mod.mode) || 0) + 1);
}

const totalPlaceholderDiffs = plan.emittedModules.reduce(
  (sum, mod) => sum + mod.placeholderDiffs.length,
  0
);

console.log(options.dryRun ? "Sync dry-run complete:" : "Sync complete:");
console.log(`  Emitted modules : ${plan.stats.emittedModuleCount}`);
console.log(`  Emitted keys    : ${plan.stats.emittedTotalKeys}`);
console.log(`  Skipped full cn : ${plan.stats.skippedCompleteCnCount}`);
console.log(`  Source total    : ${plan.stats.totalSourceKeys}`);
console.log(`  Source matched  : ${plan.stats.matchedInstalledEnKeys}`);
console.log(`  Source dropped  : ${plan.stats.droppedCoreOrSystemOrMetaKeys}`);
console.log(`  Source unused   : ${plan.stats.unmatchedSourceKeys}`);
console.log(`  Placeholder diff: ${totalPlaceholderDiffs}`);
console.log(
  `  Modes           : ${Array.from(modeCounts.entries())
    .map(([m, c]) => `${m}=${c}`)
    .join(", ")}`
);

for (const mod of plan.modules) {
  if (mod.unusedPatchKeys.length > 0 || mod.supersededPatchKeys.length > 0) {
    console.log(
      `  Patch notice [${mod.id}]: unused=${mod.unusedPatchKeys.length}, superseded=${mod.supersededPatchKeys.length}`
    );
  }
}
