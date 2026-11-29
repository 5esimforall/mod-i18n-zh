// @ts-check

import {
  FORBIDDEN_SHARED_KEYS,
  compareCodePoints,
  flattenTranslations,
  hasForbiddenSegment,
  inspectRawTreeIssues,
  isPlainObject,
  isTranslationLeaf,
  verifyRoundTrip,
} from "./i18n-tree.mjs";
import { comparePlaceholders, detectUnclosedPlaceholders } from "./placeholders.mjs";
import { EXCLUDED_MODULE_IDS, isExcludedSharedKey } from "./sync-plan.mjs";

const FORBIDDEN_MANIFEST_FIELDS = ["esmodules", "scripts", "styles", "packs", "coreTranslation"];

/**
 * Validate `module/module.json`, `module/lang/*.json`, and `patches/*.json` offline
 * without requiring Foundry installation directories.
 * @param {{
 *   manifest: unknown;
 *   langFilesByPath: Map<string, unknown>;
 *   patchesByModule: Map<string, unknown>;
 * }} input
 * @returns {import("../types/model.d.ts").ValidationReport}
 */
export function validatePackageState({ manifest, langFilesByPath, patchesByModule }) {
  /** @type {import("../types/model.d.ts").ValidationIssue[]} */
  const errors = [];
  /** @type {import("../types/model.d.ts").ValidationIssue[]} */
  const warnings = [];

  /**
   * @param {string} code
   * @param {string} file
   * @param {string} message
   * @param {string} [key]
   */
  const addError = (code, file, message, key) => {
    errors.push({ severity: "error", code, file, key, message });
  };

  if (!isPlainObject(manifest)) {
    addError("manifest-invalid", "module/module.json", "Manifest root must be a plain object");
    return { ok: false, errors, warnings, moduleCount: 0, totalKeys: 0 };
  }

  if (manifest.id !== "mod-i18n-zh") {
    addError("manifest-id", "module/module.json", `Expected manifest.id "mod-i18n-zh", got ${JSON.stringify(manifest.id)}`);
  }

  if (typeof manifest.version !== "string" || manifest.version.trim() === "") {
    addError("manifest-version", "module/module.json", "Manifest version must be a non-empty string");
  }

  const compat = manifest.compatibility;
  if (!isPlainObject(compat) || compat.minimum !== "13") {
    addError("manifest-compat", "module/module.json", 'Manifest compatibility.minimum must equal "13"');
  }

  for (const field of FORBIDDEN_MANIFEST_FIELDS) {
    if (Object.hasOwn(manifest, field) && manifest[field] !== undefined) {
      addError("manifest-forbidden-field", "module/module.json", `Forbidden runtime manifest field "${field}" must not be declared`);
    }
  }

  if (isPlainObject(manifest.relationships) && Array.isArray(manifest.relationships.requires) && manifest.relationships.requires.length > 0) {
    addError("manifest-forbidden-requires", "module/module.json", "Manifest must not declare relationships.requires");
  }

  const languages = manifest.languages;
  /** @type {Set<string>} */
  const referencedPaths = new Set();
  /** @type {Map<string, string>} */
  const moduleToPath = new Map();

  if (!Array.isArray(languages) || languages.length === 0) {
    addError("manifest-languages-empty", "module/module.json", "Manifest languages must be a non-empty array");
  } else {
    /** @type {string[]} */
    const seenModuleOrder = [];
    for (let i = 0; i < languages.length; i++) {
      const entry = languages[i];
      if (!isPlainObject(entry)) {
        addError("lang-entry-invalid", "module/module.json", `languages[${i}] must be an object`);
        continue;
      }
      if (entry.lang !== "cn") {
        addError("lang-entry-lang", "module/module.json", `languages[${i}].lang must be "cn", got ${JSON.stringify(entry.lang)}`);
      }
      if (typeof entry.name !== "string" || entry.name.trim() === "") {
        addError("lang-entry-name", "module/module.json", `languages[${i}].name must be a non-empty string`);
      }
      if (typeof entry.module !== "string" || entry.module.trim() === "") {
        addError("lang-entry-module", "module/module.json", `languages[${i}].module must be a non-empty module ID`);
        continue;
      }
      const expectedPath = `lang/${entry.module}.json`;
      if (entry.path !== expectedPath) {
        addError("lang-entry-path", "module/module.json", `languages[${i}].path must equal "${expectedPath}", got ${JSON.stringify(entry.path)}`);
      }
      if (moduleToPath.has(entry.module)) {
        addError("lang-entry-duplicate", "module/module.json", `Duplicate language entry for module "${entry.module}"`);
      } else {
        moduleToPath.set(entry.module, expectedPath);
        seenModuleOrder.push(entry.module);
      }
      if (typeof entry.path === "string") {
        referencedPaths.add(entry.path);
      }
    }

    const expectedOrder = [...seenModuleOrder].sort(compareCodePoints);
    for (let i = 0; i < seenModuleOrder.length; i++) {
      if (seenModuleOrder[i] !== expectedOrder[i]) {
        addError("manifest-languages-unsorted", "module/module.json", `Manifest languages array is not canonically sorted by module ID (first out-of-order: "${seenModuleOrder[i]}")`);
        break;
      }
    }
  }

  for (const refPath of referencedPaths) {
    if (!langFilesByPath.has(refPath)) {
      addError("lang-file-missing", `module/${refPath}`, `Referenced translation file "${refPath}" does not exist`);
    }
  }
  for (const actualPath of langFilesByPath.keys()) {
    if (!referencedPaths.has(actualPath)) {
      addError("lang-file-orphan", `module/${actualPath}`, `Orphan translation file "${actualPath}" is not referenced in module.json`);
    }
  }

  /** @type {Map<string, string[]>} */
  const globalKeyOwners = new Map();
  let totalKeys = 0;

  const sortedPaths = Array.from(langFilesByPath.keys()).sort(compareCodePoints);
  for (const relPath of sortedPaths) {
    const fileLabel = `module/${relPath}`;
    const rawObj = langFilesByPath.get(relPath);
    if (!isPlainObject(rawObj)) {
      addError("lang-json-root", fileLabel, "Translation file root must be a plain JSON object");
      continue;
    }

    const rawIssues = inspectRawTreeIssues(rawObj);
    for (const emptyKey of rawIssues.emptyKeys) {
      addError("lang-empty-key", fileLabel, `Raw object contains empty property key "${emptyKey}"`, emptyKey);
    }
    for (const forbiddenKey of rawIssues.forbiddenKeys) {
      addError("lang-forbidden-segment", fileLabel, `Raw object contains forbidden prototype key "${forbiddenKey}"`, forbiddenKey);
    }
    for (const [prefix, full] of rawIssues.collisions) {
      addError("lang-prefix-collision", fileLabel, `Prefix-leaf collision "${prefix}" vs "${full}"`, full);
    }

    let flatMap;
    try {
      flatMap = flattenTranslations(rawObj);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      addError("lang-expand-failed", fileLabel, msg);
      continue;
    }

    if (flatMap.size === 0) {
      addError("lang-file-empty", fileLabel, "Translation file must contain at least one leaf entry");
      continue;
    }

    const roundTrip = verifyRoundTrip(rawObj, flatMap);
    if (!roundTrip.ok) {
      addError("lang-roundtrip-failed", fileLabel, `Foundry expandObject round-trip mismatch on keys: ${roundTrip.mismatches.slice(0, 5).join(", ")}`);
    }

    const ownerName = relPath.replace(/^lang\//, "").replace(/\.json$/, "");
    for (const [key, value] of flatMap) {
      totalKeys++;
      if (FORBIDDEN_SHARED_KEYS.has(key)) {
        addError("lang-forbidden-shared-key", fileLabel, `Shared metadata key "${key}" must not be emitted`, key);
      }
      if (hasForbiddenSegment(key)) {
        addError("lang-forbidden-segment", fileLabel, `Key "${key}" contains a forbidden prototype segment`, key);
      }
      if (typeof value === "string") {
        const unclosed = detectUnclosedPlaceholders(value);
        if (unclosed.length > 0) {
          addError("lang-unclosed-placeholder", fileLabel, `Unclosed placeholder token(s) (${unclosed.join(", ")}) in "${key}"`, key);
        }
      } else if (!isTranslationLeaf(value)) {
        addError("lang-invalid-leaf", fileLabel, `Unsupported leaf value type for "${key}"`, key);
      }

      let owners = globalKeyOwners.get(key);
      if (!owners) {
        owners = [];
        globalKeyOwners.set(key, owners);
      }
      owners.push(ownerName);
    }
  }

  for (const [key, owners] of globalKeyOwners) {
    if (owners.length > 1) {
      const sortedOwners = [...owners].sort(compareCodePoints);
      addError(
        "cross-module-collision",
        "module/lang",
        `Key "${key}" is emitted by multiple modules: ${sortedOwners.join(", ")}`,
        key
      );
    }
  }

  for (const moduleId of Array.from(patchesByModule.keys()).sort(compareCodePoints)) {
    const patchFile = `patches/${moduleId}.json`;
    const rawPatch = patchesByModule.get(moduleId);
    if (!isPlainObject(rawPatch)) {
      addError("patch-json-root", patchFile, "Patch file root must be a plain JSON object");
      continue;
    }
    const rawIssues = inspectRawTreeIssues(rawPatch);
    for (const emptyKey of rawIssues.emptyKeys) {
      addError("patch-empty-key", patchFile, `Patch contains empty property key "${emptyKey}"`, emptyKey);
    }
    for (const forbiddenKey of rawIssues.forbiddenKeys) {
      addError("patch-forbidden-segment", patchFile, `Patch contains forbidden key "${forbiddenKey}"`, forbiddenKey);
    }
    for (const [prefix, full] of rawIssues.collisions) {
      addError("patch-prefix-collision", patchFile, `Patch prefix-leaf collision "${prefix}" vs "${full}"`, full);
    }

    const flatPatch = flattenTranslations(rawPatch);
    if (flatPatch.size === 0) {
      addError("patch-empty", patchFile, "Patch file must contain at least one leaf entry");
      continue;
    }
    for (const [key, value] of flatPatch) {
      if (FORBIDDEN_SHARED_KEYS.has(key)) {
        addError("patch-forbidden-shared-key", patchFile, `Patch must not define shared key "${key}"`, key);
      }
      if (typeof value === "string") {
        const unclosed = detectUnclosedPlaceholders(value);
        if (unclosed.length > 0) {
          addError("patch-unclosed-placeholder", patchFile, `Unclosed placeholder token(s) (${unclosed.join(", ")}) in patch "${key}"`, key);
        }
      }
    }
  }

  return {
    ok: errors.length === 0,
    errors,
    warnings,
    moduleCount: langFilesByPath.size,
    totalKeys,
  };
}

/**
 * Perform a read-only drift and quality audit comparing committed `module/lang/*.json`
 * and `patches/*.json` against currently installed Foundry modules.
 * @param {{
 *   langFilesByModuleId: Map<string, Map<string, import("../types/model.d.ts").TranslationLeaf>>;
 *   patchesByModule: Map<string, Map<string, import("../types/model.d.ts").TranslationLeaf>>;
 *   installedModules: import("../types/model.d.ts").InstalledModuleSnapshot[];
 *   coreEnKeys: Set<string>;
 *   systemEnKeys: Set<string>;
 * }} input
 * @returns {import("../types/model.d.ts").AuditReport}
 */
export function auditAgainstInstalled({
  langFilesByModuleId,
  patchesByModule,
  installedModules,
  coreEnKeys,
  systemEnKeys,
}) {
  /** @type {Map<string, import("../types/model.d.ts").InstalledModuleSnapshot>} */
  const installedById = new Map();
  for (const mod of installedModules) {
    installedById.set(mod.id, mod);
  }

  /** @type {Array<{ moduleId: string; key: string }>} */
  const staleKeys = [];
  /** @type {Array<{ moduleId: string; key: string }>} */
  const upstreamOverlapKeys = [];
  /** @type {Array<{ moduleId: string; key: string }>} */
  const coreOrSystemOverlapKeys = [];
  /** @type {Array<{ moduleId: string; diff: import("../types/model.d.ts").PlaceholderDiff }>} */
  const placeholderWarnings = [];
  /** @type {Array<{ moduleId: string; key: string }>} */
  const supersededPatches = [];
  /** @type {Array<{ id: string; enCount: number; officialCnCount: number; coveredCount: number }>} */
  const untranslatedModules = [];

  for (const moduleId of Array.from(langFilesByModuleId.keys()).sort(compareCodePoints)) {
    const zhMap = langFilesByModuleId.get(moduleId) ?? new Map();
    const installed = installedById.get(moduleId);

    for (const [key, zhVal] of zhMap) {
      if (isExcludedSharedKey(key, coreEnKeys, systemEnKeys)) {
        coreOrSystemOverlapKeys.push({ moduleId, key });
      }
      if (!installed || !installed.enMap.has(key)) {
        staleKeys.push({ moduleId, key });
        continue;
      }
      if (installed.officialCnMap.has(key)) {
        upstreamOverlapKeys.push({ moduleId, key });
      }
      const enVal = installed.enMap.get(key);
      if (typeof enVal === "string" && typeof zhVal === "string") {
        const diff = comparePlaceholders(key, enVal, zhVal);
        if (diff !== null) {
          placeholderWarnings.push({ moduleId, diff });
        }
      }
    }
  }

  for (const [moduleId, patchMap] of patchesByModule) {
    const installed = installedById.get(moduleId);
    if (!installed) continue;
    for (const key of patchMap.keys()) {
      if (installed.officialCnMap.has(key)) {
        supersededPatches.push({ moduleId, key });
      }
    }
  }

  for (const mod of [...installedModules].sort((a, b) => compareCodePoints(a.id, b.id))) {
    if (EXCLUDED_MODULE_IDS.has(mod.id) || mod.coreTranslation || mod.enMap.size === 0) {
      continue;
    }
    const eligibleKeys = Array.from(mod.enMap.keys()).filter(
      (k) => !isExcludedSharedKey(k, coreEnKeys, systemEnKeys)
    );
    if (eligibleKeys.length === 0) continue;

    const zhMap = langFilesByModuleId.get(mod.id) ?? new Map();
    let coveredCount = 0;
    for (const k of eligibleKeys) {
      if (mod.officialCnMap.has(k) || zhMap.has(k)) {
        coveredCount++;
      }
    }
    if (coveredCount < eligibleKeys.length) {
      untranslatedModules.push({
        id: mod.id,
        enCount: eligibleKeys.length,
        officialCnCount: mod.officialCnMap.size,
        coveredCount,
      });
    }
  }

  return {
    staleKeys,
    upstreamOverlapKeys,
    coreOrSystemOverlapKeys,
    placeholderWarnings,
    supersededPatches,
    untranslatedModules,
  };
}
