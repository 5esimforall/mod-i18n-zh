# 实现说明

本文档记录 `mod-i18n-zh` 所依据的 Foundry VTT 13.351 本地化源码机制、按模组拆分与合成规则、结构往返保障及占位符检查边界。

## Foundry VTT 13.351 本地化机制依据

在 Foundry VTT 13.351 的 `client/helpers/localization.mjs` 中，`Localization` 负责发现语言包、按需拉取 JSON 并按序展开合并：

1. **条件过滤（`#filterLanguagePaths`）**：对每个激活模组 manifest 中的 `languages` 条目，Foundry 依次检查 `l.lang === lang`、`!l.system || game.system?.id === l.system` 以及 `!l.module || game.modules.get(l.module)?.active`。因此在单一纯语言包 `mod-i18n-zh` 的 `module.json` 中，为每个目标模组声明 `{ "lang": "cn", "name": "简体中文", "path": "lang/<id>.json", "module": "<id>" }`，即可由 Foundry 原生实现“仅目标模组启用时才拉取对应 JSON”。
2. **加载与合并顺序（`#getTranslations`）**：Foundry 按 `core` → `system` → `game.modules.values()` → `game.world` 的顺序，对 `Promise.all` 取回的译表依次执行 `foundry.utils.mergeObject(translations, json, { inplace: true })`。由于核心目录读取 `fs.readdirSync` 在非 macOS 文件系统上并不保证按 ID 字母序排列，靠 `zzz_` 前缀抢最后覆盖并不可靠；更稳妥的做法是保证本包只提供上游缺失键，避免与上游 `cn` 形成覆盖竞争。
3. **展开与求值（`#loadTranslationFile` 与 `common/utils/helpers.mjs`）**：每个译文 JSON 被解析后都会先经过 `foundry.utils.expandObject(json)`，之后 `game.i18n.localize` 与 `format` 通过 `foundry.utils.getProperty` 按点号查找，变量替换使用 `/{[^}]+}/g`。

## 拆分、过滤与优先级管线

`src/sync-plan.mjs` 与 `tools/sync.mjs` 以“上游官方为准、不写系统/核心共享键、消除跨模组冲突”为原则构建每个模组的 `lang/<id>.json`：

1. **排除范围**：跳过 `mod-i18n-zh`、`zzz_mod_chn`、`foundry_chn`、`5e_chn`、任何声明 `coreTranslation: true` 的模组以及没有声明 `en` 译表的模组。
2. **共享键屏蔽**：从目标模组的有效英文键中剔除 Foundry Core `en.json`、已安装系统 `en.json` 的全部键，以及 `I18N.LANGUAGE`、`I18N.MAINTAINERS` 与原型危险段（`__proto__`、`constructor`、`prototype`）。
3. **严格避让上游 `cn`**：凡目标模组自身已以 `"lang": "cn"` 提供的键一律不输出，确保零重叠；若某模组全部有效英文键均已由官方 `cn` 覆盖，则以 `skipped-complete-cn` 模式整体跳过。
4. **候选译文优先级**：对尚未被官方 `cn` 覆盖的有效英文键，按以下优先级选取译文并校验叶值类型一致性（`isSameLeafKind`，如字符串对字符串、数组对数组）：
   - `patches/<module-id>.json`（人工修复优先）
   - 目标模组上游自带的简体中文变体（优先级 `zh-Hans` > `zh-CN` > `zh`，明确排除 `zh-tw` 与 `zh-Hant`）
   - 历史源 `zzz_mod_chn/cn.json` 中的对应键
5. **跨模组碰撞检查**：收集所有输出模组的最终叶键，若同一个键同时被多个输出模组声明，则立即终止同步并报错，避免不同模组语言文件之间互相覆盖。

## 特殊数据结构与 Foundry 往返校验

部分上游模组的 `en.json` 存在超出常见纯字符串嵌套字典的写法：

- **数组叶节点**：例如 `lib-wrapper` 的 `lib-wrapper.support-channels` 为对象数组。`flattenTranslations` 与 `isSameLeafKind` 将数组保留为叶节点，仅当候选译文同样为数组时才接收。
- **含空段 `..` 的点号键**：例如 `midi-qol/lang/en.json` 在 `"dae.MidiQOL.fieldData"` 下定义了 `"flags.midi-qol."`，展开后扁平键名为 `dae.MidiQOL.fieldData.flags.midi-qol..name`。在 Foundry 的 `setProperty` 实现中，若直接在嵌套对象里出现空键 `""`，`if (!key) return false` 会把它静默丢弃；而且如果顶层散列键先于嵌套对象 `dae` 处理，`setProperty(expanded, "dae", ...)` 也会覆盖前面写入的分支。
  因此 `serializeTranslations` 把不含空段的键构建为规范排序的嵌套对象，再把含空段的完整点号键按编码序追加到顶层对象末尾；随后 `verifyRoundTrip` 在内存中使用与 Foundry 13.351 一致的 `foundryExpandObject` 与 `foundryGetProperty` 验证所有键均可无损读出。
- **前缀与叶子冲突检测**：若字典中同时存在 `A.B`（叶值）与 `A.B.C`（嵌套节点），在同步序列化、离线 `check` 以及原始对象预检阶段均直接作为错误拒绝。

## 富文本与占位符检查边界

`src/placeholders.mjs` 将常见错误划分为硬性阻止与审校警告两类：

- **忽略 Foundry 富文本链接**：先剔除 `@UUID[...]{...}`、`@Compendium[...]{...}` 等 Foundry 内联引用，避免把已翻译的链接显示文本误判为 `{var}` 占位符。
- **未闭合变量占位符（硬性错误）**：如 `{reduction，...` 这类左花括号缺失右花括号的变量写法会导致界面渲染异常，`validatePackageState` 在 `npm run check` 时将其作为错误阻止通过。
- **变量增删差异（审校提示）**：例如中文无需区分复数的 `{plural}` 或上游模板差异会汇总到 `docs/coverage.md` 与 `npm run audit` 的提示清单中，不阻断正常语言包生成。

## 人工补丁工作流

在 `patches/<module-id>.json` 中维护与该模组 `en.json` 同构的局部修订片段即可（例如修复损坏的 `{var}` 或 `{{actor.name}}` 变量）：

- 补丁永远不会覆盖上游官方 `cn` 中已存在的键；当上游后续新增对应官方译文时，同步与审计报告会提示 `superseded`，提醒可清理该条补丁。
- 未命中目标模组当前有效 `en.json` 的补丁键会标记为 `unused`，防止拼写错误或过时修订悄悄被忽略。
