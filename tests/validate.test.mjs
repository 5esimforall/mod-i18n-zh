import assert from "node:assert/strict";
import test from "node:test";

import { auditAgainstInstalled, validatePackageState } from "../src/validate.mjs";

function baseManifest(languages) {
  return {
    id: "mod-i18n-zh",
    title: "Mod i18n ZH · 模组界面汉化",
    description: "Modular Chinese UI localization pack.",
    version: "0.1.0",
    compatibility: {
      minimum: "13",
      verified: "13.351",
      maximum: "13",
    },
    authors: [{ name: "Contributors" }],
    languages,
  };
}

test("validatePackageState accepts a valid modular cn-only package", () => {
  const report = validatePackageState({
    manifest: baseManifest([
      { lang: "cn", name: "简体中文", path: "lang/mod-a.json", module: "mod-a" },
      { lang: "cn", name: "简体中文", path: "lang/mod-b.json", module: "mod-b" },
    ]),
    langFilesByPath: new Map([
      ["lang/mod-a.json", { MODA: { Title: "甲" } }],
      ["lang/mod-b.json", { MODB: { Title: "乙" } }],
    ]),
    patchesByModule: new Map([["mod-a", { MODA: { Title: "甲" } }]]),
  });

  assert.equal(report.ok, true, JSON.stringify(report.errors));
  assert.equal(report.moduleCount, 2);
  assert.equal(report.totalKeys, 2);
});

test("validatePackageState rejects manifest, sorting, orphan, collision, and syntax defects", () => {
  const bad = validatePackageState({
    manifest: {
      ...baseManifest([
        { lang: "zh-CN", name: "错", path: "lang/wrong.json", module: "mod-b" },
        { lang: "cn", name: "简", path: "lang/mod-a.json", module: "mod-a" },
        { lang: "cn", name: "丙", path: "lang/mod-c.json", module: "mod-c" },
      ]),
      esmodules: ["bad.mjs"],
      coreTranslation: true,
    },
    langFilesByPath: new Map([
      [
        "lang/mod-a.json",
        {
          SHARED: { Key: "重复" },
          I18N: { LANGUAGE: "中文" },
          MODA: { Broken: "降低了 {reduction，并失败。" },
        },
      ],
      [
        "lang/mod-b.json",
        {
          SHARED: { Key: "重复" },
        },
      ],
      [
        "lang/mod-c.json",
        {
          BadPrefix: "leaf",
          "BadPrefix.Child": "nested",
        },
      ],
      ["lang/orphan.json", {}],
    ]),
    patchesByModule: new Map([["bad-patch", {}]]),
  });

  assert.equal(bad.ok, false);
  const codes = new Set(bad.errors.map((e) => e.code));
  assert.ok(codes.has("manifest-forbidden-field"));
  assert.ok(codes.has("lang-entry-lang"));
  assert.ok(codes.has("lang-entry-path"));
  assert.ok(codes.has("manifest-languages-unsorted"));
  assert.ok(codes.has("lang-file-missing"));
  assert.ok(codes.has("lang-file-orphan"));
  assert.ok(codes.has("lang-file-empty"));
  assert.ok(codes.has("lang-forbidden-shared-key"));
  assert.ok(codes.has("lang-unclosed-placeholder"));
  assert.ok(codes.has("lang-prefix-collision"));
  assert.ok(codes.has("cross-module-collision"));
  assert.ok(codes.has("patch-empty"));
});

test("auditAgainstInstalled identifies stale keys, official cn overlaps, core overlaps, and gaps", () => {
  const report = auditAgainstInstalled({
    langFilesByModuleId: new Map([
      [
        "mod-a",
        new Map([
          ["MODA.Valid", "有效 {name}"],
          ["MODA.NowOfficial", "过时补缺"],
          ["MODA.RemovedFromEn", "已删词条"],
          ["Delete", "核心键冲突"],
        ]),
      ],
    ]),
    patchesByModule: new Map([["mod-a", new Map([["MODA.NowOfficial", "补丁"]])]]),
    installedModules: [
      {
        id: "mod-a",
        version: "1.0.0",
        title: "Mod A",
        coreTranslation: false,
        enMap: new Map([
          ["MODA.Valid", "Valid {name} {extra}"],
          ["MODA.NowOfficial", "Now Official"],
          ["MODA.Uncovered", "Still untranslated"],
          ["Delete", "Delete"],
        ]),
        officialCnMap: new Map([["MODA.NowOfficial", "官方已译"]]),
        upstreamAltZhMap: new Map(),
        upstreamAltZhLangs: [],
      },
    ],
    coreEnKeys: new Set(["Delete"]),
    systemEnKeys: new Set(),
  });

  assert.deepEqual(report.upstreamOverlapKeys, [{ moduleId: "mod-a", key: "MODA.NowOfficial" }]);
  assert.deepEqual(report.coreOrSystemOverlapKeys, [{ moduleId: "mod-a", key: "Delete" }]);
  assert.deepEqual(report.staleKeys, [{ moduleId: "mod-a", key: "MODA.RemovedFromEn" }]);
  assert.deepEqual(report.supersededPatches, [{ moduleId: "mod-a", key: "MODA.NowOfficial" }]);
  assert.equal(report.placeholderWarnings.length, 1);
  assert.equal(report.placeholderWarnings[0].diff.missingInTarget[0], "{extra}");
  assert.deepEqual(report.untranslatedModules, [
    { id: "mod-a", enCount: 3, officialCnCount: 1, coveredCount: 2 },
  ]);
});
