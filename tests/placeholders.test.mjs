import assert from "node:assert/strict";
import test from "node:test";

import {
  comparePlaceholders,
  detectUnclosedPlaceholders,
  extractPlaceholders,
  stripFoundryEnrichers,
} from "../src/placeholders.mjs";

test("extractPlaceholders captures Foundry {var} and Handlebars {{var}} placeholders", () => {
  const res = extractPlaceholders(
    "Spend {cost} points for {{ actor.name }} and {{token.name}} plus {{{htmlBody}}}."
  );
  assert.deepEqual(res.foundry, ["{cost}"]);
  assert.deepEqual(res.handlebars, ["{{actor.name}}", "{{token.name}}", "{{{htmlBody}}}"]);
});

test("stripFoundryEnrichers ignores translated link labels in @UUID and @Compendium", () => {
  const en =
    "Click here: @UUID[Compendium.auraeffects.AuraEffectsMacros.Macro.NeaP6NSy6TzLQuKS]{Migrate from Active Auras}";
  const zh =
    "点击此处执行：@UUID[Compendium.auraeffects.AuraEffectsMacros.Macro.NeaP6NSy6TzLQuKS]{从Active Auras迁移}";

  assert.equal(stripFoundryEnrichers(zh).includes("从Active"), false);
  assert.equal(comparePlaceholders("AURAEFFECTS.Migrate", en, zh), null);
});

test("detectUnclosedPlaceholders catches real gambits-premades broken brace without false positives", () => {
  const broken =
    "生物遭受惊人之语，攻击检定降低了 {reduction，并攻击失手。";
  assert.deepEqual(detectUnclosedPlaceholders(broken), ["reduction"]);

  const normalProse =
    "请在末尾放入 ```text {example prose with spaces} ``` 并保留 {count} 个目标。";
  assert.deepEqual(detectUnclosedPlaceholders(normalProse), []);
});

test("comparePlaceholders reports missing {type} and swapped Handlebars variables", () => {
  const daeDiff = comparePlaceholders(
    "dae.1Attack",
    "1 Attack: Expires on the next {type} by the character",
    "1 次攻击: 角色下次攻击时结束"
  );
  assert.deepEqual(daeDiff, {
    key: "dae.1Attack",
    missingInTarget: ["{type}"],
    extraInTarget: [],
    unclosedInTarget: [],
  });

  const bossDiff = comparePlaceholders(
    "SETTINGS.BossSplashMessageHint",
    "Message displayed. {{actor.name}} and {{token.name}} will be replaced.",
    "在颜色条上显示信息。{{name}} 将替换为角色姓名。"
  );
  assert.deepEqual(bossDiff, {
    key: "SETTINGS.BossSplashMessageHint",
    missingInTarget: ["{{actor.name}}", "{{token.name}}"],
    extraInTarget: ["{{name}}"],
    unclosedInTarget: [],
  });
});
