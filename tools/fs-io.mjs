import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { compareCodePoints, flattenTranslations, stripBom } from "../src/i18n-tree.mjs";
import { isSimplifiedAltLang } from "../src/sync-plan.mjs";

export const PROJECT_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

/**
 * Compute portable default paths based on the current OS user's home directory.
 * All paths can be overridden via CLI options.
 * @returns {{ modulesDir: string; systemsDir: string; sourcePath: string; coreEnPath: string }}
 */
export function getDefaultPaths() {
  const foundryDataDir =
    process.platform === "darwin"
      ? path.join(os.homedir(), "Library", "Application Support", "FoundryVTT", "Data")
      : path.join(os.homedir(), ".local", "share", "FoundryVTT", "Data");
  const modulesDir = path.join(foundryDataDir, "modules");
  return {
    modulesDir,
    systemsDir: path.join(foundryDataDir, "systems"),
    sourcePath: path.join(modulesDir, "zzz_mod_chn", "cn.json"),
    coreEnPath: "/Applications/Foundry Virtual Tabletop.app/Contents/Resources/app/public/lang/en.json",
  };
}

/**
 * Parse CLI arguments (`--modules-dir`, `--systems-dir`, `--source`, `--core-en`, `--dry-run`).
 * @param {string[]} argv
 */
export function parseCliArgs(argv) {
  const defaults = getDefaultPaths();
  const options = {
    modulesDir: defaults.modulesDir,
    systemsDir: defaults.systemsDir,
    sourcePath: defaults.sourcePath,
    coreEnPath: defaults.coreEnPath,
    dryRun: false,
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--dry-run") {
      options.dryRun = true;
      continue;
    }
    const eqIndex = arg.indexOf("=");
    const flag = eqIndex !== -1 ? arg.slice(0, eqIndex) : arg;
    const nextVal = eqIndex !== -1 ? arg.slice(eqIndex + 1) : argv[++i];
    if (nextVal === undefined) {
      throw new Error(`Missing value for flag "${flag}"`);
    }
    if (flag === "--modules-dir") options.modulesDir = path.resolve(nextVal);
    else if (flag === "--systems-dir") options.systemsDir = path.resolve(nextVal);
    else if (flag === "--source") options.sourcePath = path.resolve(nextVal);
    else if (flag === "--core-en") options.coreEnPath = path.resolve(nextVal);
    else throw new Error(`Unknown option: ${arg}`);
  }

  return options;
}

/**
 * Read and parse a UTF-8 JSON file (stripping optional UTF-8 BOM).
 * @param {string} filePath
 * @returns {unknown}
 */
export function readJsonFile(filePath) {
  const raw = stripBom(fs.readFileSync(filePath, "utf8"));
  try {
    return JSON.parse(raw);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    throw new Error(`Failed to parse JSON at "${filePath}": ${msg}`);
  }
}

/**
 * Write JSON deterministically with 2-space indentation and a trailing newline.
 * @param {string} filePath
 * @param {unknown} data
 */
export function writeJsonCanonical(filePath, data) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, `${JSON.stringify(data, null, 2)}\n`, "utf8");
}

/**
 * Load all `.json` patch files from `patchesDir`.
 * @param {string} patchesDir
 * @returns {{ rawByModule: Map<string, unknown>; flatByModule: Map<string, Map<string, import("../types/model.d.ts").TranslationLeaf>> }}
 */
export function loadPatches(patchesDir) {
  const rawByModule = new Map();
  const flatByModule = new Map();
  if (!fs.existsSync(patchesDir)) {
    return { rawByModule, flatByModule };
  }

  const files = fs
    .readdirSync(patchesDir, { withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith(".json"))
    .map((entry) => entry.name)
    .sort(compareCodePoints);

  for (const filename of files) {
    const moduleId = filename.slice(0, -".json".length);
    const raw = readJsonFile(path.join(patchesDir, filename));
    rawByModule.set(moduleId, raw);
    flatByModule.set(moduleId, flattenTranslations(raw));
  }

  return { rawByModule, flatByModule };
}

/**
 * Load core English keys, installed system English keys, and installed module language maps.
 * @param {{ modulesDir: string; systemsDir: string; coreEnPath: string }} paths
 */
export function loadInstalledEnvironment({ modulesDir, systemsDir, coreEnPath }) {
  if (!fs.existsSync(coreEnPath)) {
    throw new Error(`Foundry core en.json not found at "${coreEnPath}". Pass --core-en to override.`);
  }
  if (!fs.existsSync(modulesDir)) {
    throw new Error(`Foundry modules directory not found at "${modulesDir}". Pass --modules-dir to override.`);
  }

  const coreEnMap = flattenTranslations(readJsonFile(coreEnPath));
  const coreEnKeys = new Set(coreEnMap.keys());

  const systemEnKeys = new Set();
  if (fs.existsSync(systemsDir)) {
    for (const dirEntry of fs.readdirSync(systemsDir, { withFileTypes: true })) {
      if (!dirEntry.isDirectory()) continue;
      const manifestPath = path.join(systemsDir, dirEntry.name, "system.json");
      if (!fs.existsSync(manifestPath)) continue;
      const manifest = /** @type {Record<string, unknown>} */ (readJsonFile(manifestPath));
      const languages = Array.isArray(manifest.languages) ? manifest.languages : [];
      for (const langEntry of languages) {
        if (!langEntry || langEntry.lang !== "en" || typeof langEntry.path !== "string") continue;
        const langPath = path.join(systemsDir, dirEntry.name, langEntry.path);
        if (!fs.existsSync(langPath)) continue;
        for (const key of flattenTranslations(readJsonFile(langPath)).keys()) {
          systemEnKeys.add(key);
        }
      }
    }
  }

  const altPriority = (lang) => {
    const lower = lang.toLowerCase();
    if (lower === "zh-hans") return 3;
    if (lower === "zh-cn") return 2;
    if (lower === "zh") return 1;
    return 0;
  };

  /** @type {import("../types/model.d.ts").InstalledModuleSnapshot[]} */
  const installedModules = [];
  const modDirs = fs
    .readdirSync(modulesDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .sort((a, b) => compareCodePoints(a.name, b.name));

  for (const dirEntry of modDirs) {
    const manifestPath = path.join(modulesDir, dirEntry.name, "module.json");
    if (!fs.existsSync(manifestPath)) continue;
    const manifest = /** @type {Record<string, unknown>} */ (readJsonFile(manifestPath));
    const id = typeof manifest.id === "string" && manifest.id ? manifest.id : dirEntry.name;
    const version = typeof manifest.version === "string" ? manifest.version : "0.0.0";
    const title = typeof manifest.title === "string" ? manifest.title : id;
    const coreTranslation = Boolean(manifest.coreTranslation);

    const enMap = new Map();
    const officialCnMap = new Map();
    const altEntries = [];

    const languages = Array.isArray(manifest.languages) ? manifest.languages : [];
    for (const langEntry of languages) {
      if (!langEntry || typeof langEntry.lang !== "string" || typeof langEntry.path !== "string") {
        continue;
      }
      if (langEntry.module && langEntry.module !== id) {
        continue;
      }
      const langPath = path.join(modulesDir, dirEntry.name, langEntry.path);
      if (!fs.existsSync(langPath)) continue;

      if (langEntry.lang === "en") {
        for (const [k, v] of flattenTranslations(readJsonFile(langPath))) {
          enMap.set(k, v);
        }
      } else if (langEntry.lang === "cn") {
        for (const [k, v] of flattenTranslations(readJsonFile(langPath))) {
          officialCnMap.set(k, v);
        }
      } else if (isSimplifiedAltLang(langEntry.lang)) {
        altEntries.push(langEntry);
      }
    }

    altEntries.sort((a, b) => altPriority(a.lang) - altPriority(b.lang));
    const upstreamAltZhMap = new Map();
    const upstreamAltZhLangs = [];
    for (const langEntry of altEntries) {
      const langPath = path.join(modulesDir, dirEntry.name, langEntry.path);
      upstreamAltZhLangs.push(langEntry.lang);
      for (const [k, v] of flattenTranslations(readJsonFile(langPath))) {
        upstreamAltZhMap.set(k, v);
      }
    }

    installedModules.push({
      id,
      version,
      title,
      coreTranslation,
      enMap,
      officialCnMap,
      upstreamAltZhMap,
      upstreamAltZhLangs,
    });
  }

  return { coreEnKeys, systemEnKeys, installedModules };
}

/**
 * Load all `.mjs` file paths recursively under a relative project directory.
 * @param {string} baseDir
 * @returns {string[]}
 */
export function collectMjsFiles(baseDir) {
  if (!fs.existsSync(baseDir)) return [];
  const results = [];
  const entries = fs
    .readdirSync(baseDir, { withFileTypes: true })
    .sort((a, b) => compareCodePoints(a.name, b.name));
  for (const entry of entries) {
    const fullPath = path.join(baseDir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectMjsFiles(fullPath));
    } else if (entry.isFile() && entry.name.endsWith(".mjs")) {
      results.push(fullPath);
    }
  }
  return results;
}
