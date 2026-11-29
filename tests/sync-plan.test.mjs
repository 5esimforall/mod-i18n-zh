import assert from "node:assert/strict";
import test from "node:test";

import { buildSyncPlan, renderCoverageMarkdown } from "../src/sync-plan.mjs";

function modSnapshot(overrides) {
  return {
    id: "example-mod",
    version: "1.0.0",
    title: "Example Mod",
    coreTranslation: false,
    enMap: new Map(),
    officialCnMap: new Map(),
    upstreamAltZhMap: new Map(),
    upstreamAltZhLangs: [],
    ...overrides,
  };
}

test("buildSyncPlan applies precedence patch > altZh > source while respecting official cn", () => {
  const installedModules = [
    modSnapshot({
      id: "full-mod",
      version: "2.0.0",
      enMap: new Map([
        ["FULL.Title", "Full Mod"],
        ["FULL.Patch", "Patched {cost} text"],
        ["FULL.Array", ["one", "two"]],
        ["FULL.Mismatch", "Should stay string"],
        ["Delete", "Core key must be ignored"],
        ["DND5E.SystemKey", "System key must be ignored"],
        ["I18N.LANGUAGE", "English"],
      ]),
    }),
    modSnapshot({
      id: "gap-mod",
      enMap: new Map([
        ["GAP.Official", "Official"],
        ["GAP.Missing", "Missing {name}"],
        ["GAP.OverlapPatch", "Official wins over patch"],
      ]),
      officialCnMap: new Map([
        ["GAP.Official", "官方译文"],
        ["GAP.OverlapPatch", "官方已覆盖补丁"],
      ]),
    }),
    modSnapshot({
      id: "complete-cn-mod",
      enMap: new Map([["COMP.A", "A"]]),
      officialCnMap: new Map([["COMP.A", "甲"]]),
    }),
    modSnapshot({
      id: "bridge-mod",
      enMap: new Map([["BRIDGE.A", "A"]]),
      upstreamAltZhMap: new Map([["BRIDGE.A", "来自 zh-CN"]]),
      upstreamAltZhLangs: ["zh-CN"],
    }),
    modSnapshot({
      id: "bridge-gap-mod",
      enMap: new Map([
        ["BGAP.A", "A"],
        ["BGAP.B", "B"],
      ]),
      upstreamAltZhMap: new Map([["BGAP.A", "来自 zh-Hans"]]),
      upstreamAltZhLangs: ["zh-Hans"],
    }),
    modSnapshot({
      id: "no-en-mod",
      enMap: new Map(),
    }),
    modSnapshot({
      id: "untranslated-mod",
      enMap: new Map([["UNTR.A", "Untranslated"]]),
    }),
    modSnapshot({
      id: "foundry_chn",
      coreTranslation: true,
      enMap: new Map([["CORE.Excluded", "Core"]]),
    }),
    modSnapshot({
      id: "zzz_mod_chn",
      enMap: new Map([["ZZZ.Excluded", "Zzz"]]),
    }),
  ];

  const sourceMap = new Map([
    ["FULL.Title", "全量模组"],
    ["FULL.Patch", "旧错源文本"],
    ["FULL.Array", ["一", "二"]],
    ["FULL.Mismatch", ["错误数组类型"]],
    ["GAP.Official", "不应覆盖官方中文"],
    ["GAP.Missing", "缺失项 {name}"],
    ["BGAP.B", "补齐 B"],
    ["Delete", "删除"],
    ["DND5E.SystemKey", "系统键"],
    ["I18N.LANGUAGE", "中文"],
    ["LEGACY.UnusedKey", "已卸载模组的废弃键"],
  ]);

  const patchesByModule = new Map([
    [
      "full-mod",
      new Map([
        ["FULL.Patch", "人工修订 {cost} 文本"],
        ["FULL.UnusedPatch", "未命中英文原文"],
      ]),
    ],
    [
      "gap-mod",
      new Map([["GAP.OverlapPatch", "补丁将被官方中文取代"]]),
    ],
  ]);

  const plan = buildSyncPlan({
    installedModules,
    sourceMap,
    coreEnKeys: new Set(["Delete"]),
    systemEnKeys: new Set(["DND5E.SystemKey"]),
    patchesByModule,
  });

  assert.equal(plan.collisions.length, 0);

  const byId = new Map(plan.modules.map((m) => [m.id, m]));
  const full = byId.get("full-mod");
  assert.equal(full.mode, "full");
  assert.equal(full.entries.get("FULL.Title"), "全量模组");
  assert.equal(full.entries.get("FULL.Patch"), "人工修订 {cost} 文本");
  assert.deepEqual(full.entries.get("FULL.Array"), ["一", "二"]);
  assert.equal(full.entries.has("FULL.Mismatch"), false);
  assert.equal(full.entries.has("Delete"), false);
  assert.equal(full.entries.has("DND5E.SystemKey"), false);
  assert.equal(full.entries.has("I18N.LANGUAGE"), false);
  assert.equal(full.skippedTypeMismatchCount, 1);
  assert.deepEqual(full.unusedPatchKeys, ["FULL.UnusedPatch"]);

  const gap = byId.get("gap-mod");
  assert.equal(gap.mode, "gap-fill");
  assert.equal(gap.entries.has("GAP.Official"), false);
  assert.equal(gap.entries.has("GAP.OverlapPatch"), false);
  assert.equal(gap.entries.get("GAP.Missing"), "缺失项 {name}");
  assert.deepEqual(gap.supersededPatchKeys, ["GAP.OverlapPatch"]);

  assert.equal(byId.get("complete-cn-mod").mode, "skipped-complete-cn");
  assert.equal(byId.get("bridge-mod").mode, "bridge-zh");
  assert.equal(byId.get("bridge-gap-mod").mode, "bridge-zh-gap-fill");
  assert.equal(byId.get("no-en-mod").mode, "skipped-no-en");
  assert.equal(byId.get("untranslated-mod").mode, "skipped-no-translations");
  assert.equal(byId.get("foundry_chn").mode, "skipped-excluded");
  assert.equal(byId.get("zzz_mod_chn").mode, "skipped-excluded");

  assert.deepEqual(
    plan.languages.map((l) => l.module),
    ["bridge-gap-mod", "bridge-mod", "full-mod", "gap-mod"]
  );
  assert.ok(plan.languages.every((l) => l.lang === "cn" && l.path === `lang/${l.module}.json`));

  assert.equal(plan.stats.totalSourceKeys, 11);
  assert.equal(plan.stats.droppedCoreOrSystemOrMetaKeys, 3);
  assert.equal(plan.stats.unmatchedSourceKeys, 1);
  assert.equal(
    plan.stats.matchedInstalledEnKeys +
      plan.stats.droppedCoreOrSystemOrMetaKeys +
      plan.stats.unmatchedSourceKeys,
    plan.stats.totalSourceKeys
  );

  const markdown = renderCoverageMarkdown(plan);
  assert.match(markdown, /按需加载模组清单/);
  assert.match(markdown, /`full-mod`/);
  assert.match(markdown, /`complete-cn-mod`/);
  assert.equal(markdown.includes("/Users/"), false);
});

test("buildSyncPlan reports cross-module key collisions across emitted modules", () => {
  const plan = buildSyncPlan({
    installedModules: [
      modSnapshot({ id: "mod-a", enMap: new Map([["SHARED.Key", "One"]]) }),
      modSnapshot({ id: "mod-b", enMap: new Map([["SHARED.Key", "Two"]]) }),
    ],
    sourceMap: new Map([["SHARED.Key", "共享值"]]),
    coreEnKeys: new Set(),
    systemEnKeys: new Set(),
    patchesByModule: new Map(),
  });

  assert.deepEqual(plan.collisions, [
    { key: "SHARED.Key", modules: ["mod-a", "mod-b"] },
  ]);
});
