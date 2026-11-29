// @ts-check

import {
  FORBIDDEN_SHARED_KEYS,
  compareCodePoints,
  hasForbiddenSegment,
  isSameLeafKind,
  serializeTranslations,
  verifyRoundTrip,
} from "./i18n-tree.mjs";
import { comparePlaceholders } from "./placeholders.mjs";

/** @type {Set<string>} */
export const EXCLUDED_MODULE_IDS = new Set([
  "mod-i18n-zh",
  "zzz_mod_chn",
  "foundry_chn",
  "5e_chn",
]);

/** @type {Set<string>} */
export const SIMPLIFIED_ALT_LANGS = new Set(["zh-hans", "zh-cn", "zh"]);

/**
 * Determine whether a module's upstream language code is Simplified Chinese (`zh-Hans`, `zh-CN`, `zh`)
 * that should be bridged into `"cn"` when official `"cn"` is absent. Traditional Chinese (`zh-tw`, `zh-Hant`) is excluded.
 * @param {string} lang
 * @returns {boolean}
 */
export function isSimplifiedAltLang(lang) {
  return SIMPLIFIED_ALT_LANGS.has(lang.toLowerCase());
}

/**
 * Determine whether a key belongs to core, system, shared metadata, or forbidden prototype paths
 * and therefore must never be emitted by `mod-i18n-zh`.
 * @param {string} key
 * @param {Set<string>} coreEnKeys
 * @param {Set<string>} systemEnKeys
 * @returns {boolean}
 */
export function isExcludedSharedKey(key, coreEnKeys, systemEnKeys) {
  return (
    FORBIDDEN_SHARED_KEYS.has(key) ||
    coreEnKeys.has(key) ||
    systemEnKeys.has(key) ||
    hasForbiddenSegment(key)
  );
}

/**
 * Build a deterministic, collision-checked per-module translation plan from installed Foundry modules,
 * legacy monolithic source (`zzz_mod_chn`), and local curated patches.
 * @param {{
 *   installedModules: import("../types/model.d.ts").InstalledModuleSnapshot[];
 *   sourceMap: Map<string, import("../types/model.d.ts").TranslationLeaf>;
 *   coreEnKeys: Set<string>;
 *   systemEnKeys: Set<string>;
 *   patchesByModule: Map<string, Map<string, import("../types/model.d.ts").TranslationLeaf>>;
 * }} input
 * @returns {import("../types/model.d.ts").SyncPlan}
 */
export function buildSyncPlan({
  installedModules,
  sourceMap,
  coreEnKeys,
  systemEnKeys,
  patchesByModule,
}) {
  const sortedModules = [...installedModules].sort((a, b) => compareCodePoints(a.id, b.id));

  /** @type {import("../types/model.d.ts").ModuleSyncResult[]} */
  const moduleResults = [];
  /** @type {Set<string>} */
  const matchedEligibleSourceKeys = new Set();
  /** @type {Set<string>} */
  const droppedSourceKeys = new Set();

  for (const sourceKey of sourceMap.keys()) {
    if (isExcludedSharedKey(sourceKey, coreEnKeys, systemEnKeys)) {
      droppedSourceKeys.add(sourceKey);
    }
  }

  for (const mod of sortedModules) {
    const patchMap = patchesByModule.get(mod.id) ?? new Map();

    if (EXCLUDED_MODULE_IDS.has(mod.id) || mod.coreTranslation) {
      moduleResults.push({
        id: mod.id,
        version: mod.version,
        mode: "skipped-excluded",
        enCount: mod.enMap.size,
        eligibleEnCount: 0,
        officialCnCount: mod.officialCnMap.size,
        emittedCount: 0,
        fromPatchCount: 0,
        fromUpstreamAltZhCount: 0,
        fromSourceCount: 0,
        skippedOfficialCnCount: 0,
        skippedTypeMismatchCount: 0,
        unusedPatchKeys: Array.from(patchMap.keys()).sort(compareCodePoints),
        supersededPatchKeys: [],
        entries: new Map(),
        serialized: null,
        placeholderDiffs: [],
      });
      continue;
    }

    if (mod.enMap.size === 0) {
      moduleResults.push({
        id: mod.id,
        version: mod.version,
        mode: "skipped-no-en",
        enCount: 0,
        eligibleEnCount: 0,
        officialCnCount: mod.officialCnMap.size,
        emittedCount: 0,
        fromPatchCount: 0,
        fromUpstreamAltZhCount: 0,
        fromSourceCount: 0,
        skippedOfficialCnCount: 0,
        skippedTypeMismatchCount: 0,
        unusedPatchKeys: Array.from(patchMap.keys()).sort(compareCodePoints),
        supersededPatchKeys: [],
        entries: new Map(),
        serialized: null,
        placeholderDiffs: [],
      });
      continue;
    }

    /** @type {Array<[string, import("../types/model.d.ts").TranslationLeaf]>} */
    const eligibleEntries = [];
    const eligibleKeySet = new Set();
    for (const [key, enVal] of mod.enMap) {
      if (isExcludedSharedKey(key, coreEnKeys, systemEnKeys)) {
        if (sourceMap.has(key)) droppedSourceKeys.add(key);
        continue;
      }
      eligibleEntries.push([key, enVal]);
      eligibleKeySet.add(key);
      if (sourceMap.has(key)) {
        matchedEligibleSourceKeys.add(key);
      }
    }
    eligibleEntries.sort(([a], [b]) => compareCodePoints(a, b));

    /** @type {string[]} */
    const unusedPatchKeys = [];
    /** @type {string[]} */
    const supersededPatchKeys = [];
    for (const patchKey of patchMap.keys()) {
      if (!eligibleKeySet.has(patchKey)) {
        unusedPatchKeys.push(patchKey);
      } else if (mod.officialCnMap.has(patchKey)) {
        supersededPatchKeys.push(patchKey);
      }
    }
    unusedPatchKeys.sort(compareCodePoints);
    supersededPatchKeys.sort(compareCodePoints);

    /** @type {Map<string, import("../types/model.d.ts").TranslationLeaf>} */
    const entries = new Map();
    /** @type {import("../types/model.d.ts").PlaceholderDiff[]} */
    const placeholderDiffs = [];

    let fromPatchCount = 0;
    let fromUpstreamAltZhCount = 0;
    let fromSourceCount = 0;
    let skippedOfficialCnCount = 0;
    let skippedTypeMismatchCount = 0;

    for (const [key, enVal] of eligibleEntries) {
      if (mod.officialCnMap.has(key)) {
        skippedOfficialCnCount++;
        continue;
      }

      /** @type {import("../types/model.d.ts").TranslationLeaf | undefined} */
      let chosen;
      /** @type {"patch" | "altZh" | "source" | null} */
      let origin = null;

      if (patchMap.has(key)) {
        const candidate = patchMap.get(key);
        if (candidate !== undefined && isSameLeafKind(enVal, candidate)) {
          chosen = candidate;
          origin = "patch";
        } else {
          skippedTypeMismatchCount++;
        }
      }

      if (origin === null && mod.upstreamAltZhMap.has(key)) {
        const candidate = mod.upstreamAltZhMap.get(key);
        if (candidate !== undefined && isSameLeafKind(enVal, candidate)) {
          chosen = candidate;
          origin = "altZh";
        } else {
          skippedTypeMismatchCount++;
        }
      }

      if (origin === null && sourceMap.has(key)) {
        const candidate = sourceMap.get(key);
        if (candidate !== undefined && isSameLeafKind(enVal, candidate)) {
          chosen = candidate;
          origin = "source";
        } else {
          skippedTypeMismatchCount++;
        }
      }

      if (origin === null || chosen === undefined) continue;

      entries.set(key, chosen);
      if (origin === "patch") fromPatchCount++;
      else if (origin === "altZh") fromUpstreamAltZhCount++;
      else fromSourceCount++;

      if (typeof enVal === "string" && typeof chosen === "string") {
        const diff = comparePlaceholders(key, enVal, chosen);
        if (diff !== null) {
          placeholderDiffs.push(diff);
        }
      }
    }

    /** @type {import("../types/model.d.ts").SyncMode} */
    let mode;
    if (eligibleEntries.length > 0 && skippedOfficialCnCount === eligibleEntries.length) {
      mode = "skipped-complete-cn";
    } else if (entries.size === 0) {
      mode = "skipped-no-translations";
    } else if (mod.officialCnMap.size > 0 || skippedOfficialCnCount > 0) {
      mode = "gap-fill";
    } else if (fromUpstreamAltZhCount > 0 && (fromSourceCount > 0 || fromPatchCount > 0)) {
      mode = "bridge-zh-gap-fill";
    } else if (fromUpstreamAltZhCount > 0) {
      mode = "bridge-zh";
    } else {
      mode = "full";
    }

    let serialized = null;
    if (entries.size > 0) {
      serialized = serializeTranslations(entries);
      const roundTrip = verifyRoundTrip(serialized, entries);
      if (!roundTrip.ok) {
        throw new Error(
          `Foundry expandObject round-trip failed for module "${mod.id}": ${roundTrip.mismatches.slice(0, 5).join(", ")}`
        );
      }
    }

    moduleResults.push({
      id: mod.id,
      version: mod.version,
      mode,
      enCount: mod.enMap.size,
      eligibleEnCount: eligibleEntries.length,
      officialCnCount: mod.officialCnMap.size,
      emittedCount: entries.size,
      fromPatchCount,
      fromUpstreamAltZhCount,
      fromSourceCount,
      skippedOfficialCnCount,
      skippedTypeMismatchCount,
      unusedPatchKeys,
      supersededPatchKeys,
      entries,
      serialized,
      placeholderDiffs,
    });
  }

  const emittedModules = moduleResults
    .filter((mod) => mod.emittedCount > 0)
    .sort((a, b) => compareCodePoints(a.id, b.id));

  /** @type {Map<string, string[]>} */
  const keyOwners = new Map();
  for (const mod of emittedModules) {
    for (const key of mod.entries.keys()) {
      let owners = keyOwners.get(key);
      if (!owners) {
        owners = [];
        keyOwners.set(key, owners);
      }
      owners.push(mod.id);
    }
  }

  /** @type {Array<{ key: string; modules: string[] }>} */
  const collisions = [];
  for (const [key, modules] of keyOwners) {
    if (modules.length > 1) {
      collisions.push({ key, modules: [...modules].sort(compareCodePoints) });
    }
  }
  collisions.sort((a, b) => compareCodePoints(a.key, b.key));

  /** @type {import("../types/model.d.ts").LanguageEntry[]} */
  const languages = emittedModules.map((mod) => ({
    lang: "cn",
    name: "简体中文",
    path: `lang/${mod.id}.json`,
    module: mod.id,
  }));

  const emittedTotalKeys = emittedModules.reduce((sum, mod) => sum + mod.emittedCount, 0);
  const skippedCompleteCnCount = moduleResults.filter(
    (mod) => mod.mode === "skipped-complete-cn"
  ).length;
  const unmatchedSourceKeys =
    sourceMap.size - matchedEligibleSourceKeys.size - droppedSourceKeys.size;

  return {
    modules: moduleResults,
    emittedModules,
    languages,
    collisions,
    stats: {
      totalSourceKeys: sourceMap.size,
      matchedInstalledEnKeys: matchedEligibleSourceKeys.size,
      droppedCoreOrSystemOrMetaKeys: droppedSourceKeys.size,
      unmatchedSourceKeys,
      emittedModuleCount: emittedModules.length,
      emittedTotalKeys,
      skippedCompleteCnCount,
    },
  };
}

/**
 * Render a concise, portable Markdown coverage summary for `docs/coverage.md` without host paths.
 * @param {import("../types/model.d.ts").SyncPlan} plan
 * @returns {string}
 */
export function renderCoverageMarkdown(plan) {
  const lines = [
    "# 模组汉化覆盖报告",
    "",
    "本报告由 `npm run sync` 根据本机已安装模组的英文原文、上游官方中文、`patches/` 人工修订与历史全量译表生成，不包含宿主文件系统路径。",
    "",
    "## 汇总指标",
    "",
    "| 指标 | 数值 |",
    "| --- | ---: |",
    `| 输出按需词条文件数（已启用 \`module\` 条件加载） | ${plan.stats.emittedModuleCount} |`,
    `| 输出中文词条总数 | ${plan.stats.emittedTotalKeys} |`,
    `| 完整自带官方 \`cn\` 而跳过的模组数 | ${plan.stats.skippedCompleteCnCount} |`,
    `| 历史整包源总词条数 | ${plan.stats.totalSourceKeys} |`,
    `| 命中本机已安装模组有效英文键数 | ${plan.stats.matchedInstalledEnKeys} |`,
    `| 过滤的核心 / 系统 / 公共元数据键数 | ${plan.stats.droppedCoreOrSystemOrMetaKeys} |`,
    `| 未安装或已废弃的游离源键数（已剔除） | ${plan.stats.unmatchedSourceKeys} |`,
    `| 跨模组键冲突数 | ${plan.collisions.length} |`,
    "",
    "## 按需加载模组清单",
    "",
    "| 模组 ID | 版本 | 模式 | 有效英文键 | 官方 `cn` | 本包输出 | 总中文覆盖 |",
    "| --- | --- | --- | ---: | ---: | ---: | ---: |",
  ];

  for (const mod of plan.emittedModules) {
    const covered = mod.skippedOfficialCnCount + mod.emittedCount;
    const pct = mod.eligibleEnCount > 0 ? ((covered / mod.eligibleEnCount) * 100).toFixed(1) : "0.0";
    lines.push(
      `| \`${mod.id}\` | ${mod.version} | \`${mod.mode}\` | ${mod.eligibleEnCount} | ${mod.skippedOfficialCnCount} | ${mod.emittedCount} | ${pct}% |`
    );
  }

  const skippedComplete = plan.modules.filter((m) => m.mode === "skipped-complete-cn");
  if (skippedComplete.length > 0) {
    lines.push("", "## 已跳过（上游自带完整官方 `cn`）", "");
    lines.push(
      "| 模组 ID | 版本 | 有效英文键 | 官方 `cn` 键 |",
      "| --- | --- | ---: | ---: |"
    );
    for (const mod of skippedComplete) {
      lines.push(
        `| \`${mod.id}\` | ${mod.version} | ${mod.eligibleEnCount} | ${mod.officialCnCount} |`
      );
    }
  }

  const modulesWithDiffs = plan.emittedModules.filter((m) => m.placeholderDiffs.length > 0);
  if (modulesWithDiffs.length > 0) {
    lines.push("", "## 占位符差异提示（供审校参考）", "");
    lines.push("| 模组 ID | 键名 | 缺失 | 多余 | 未闭合 |", "| --- | --- | --- | --- | --- |");
    for (const mod of modulesWithDiffs) {
      for (const diff of mod.placeholderDiffs) {
        const missing = diff.missingInTarget.join(", ") || "-";
        const extra = diff.extraInTarget.join(", ") || "-";
        const unclosed = diff.unclosedInTarget.join(", ") || "-";
        lines.push(`| \`${mod.id}\` | \`${diff.key}\` | ${missing} | ${extra} | ${unclosed} |`);
      }
    }
  }

  lines.push("");
  return lines.join("\n");
}
