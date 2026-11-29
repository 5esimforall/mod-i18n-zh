# AGENTS

本文件指导自动化助手在 `mod-i18n-zh` 项目中工作。

开始任务前，必须先阅读并遵循工作区公共规则 [../../AGENTS.md](../../AGENTS.md)，再阅读本文件。以下仅列出项目专属要求。

## 项目入口

- `DESIGN.md`：产品愿景、模块化汉化定位与成功标准。
- `docs/implementation.md`：Foundry VTT 13.351 `Localization` 与 `expandObject` 源码依据、同步优先级管线、占位符规则与空段键处理说明。
- `docs/coverage.md`：由 `npm run sync` 自动生成的覆盖率与模式汇总报告（不含宿主文件系统路径）。
- `types/model.d.ts`：领域模型、同步计划、校验报告与审计报告类型声明（位于 `module/` 之外）。
- `src/`：纯 ESM 领域逻辑（全部开启 `// @ts-check`，不直接依赖 `node:*` 模块）。
- `tools/`：`sync`、`audit`、`check`、`check-syntax` 与 `package` 命令行工具。
- `patches/`：人工修复与补译覆写片段（按 `<module-id>.json` 存放）。
- `module/`：零构建、零脚本的 Foundry V13 纯语言包发行目录。
- `tests/`：基于 `node:test` 的纯逻辑与回归测试。

## 关键约束

- **发行包零运行时脚本**：`module/module.json` 不得包含 `esmodules`、`scripts`、`styles`、`packs`、`coreTranslation` 或 `relationships.requires`。不向 Foundry 写入弹窗或设置项。
- **仅注册 `cn`**：`module/module.json` 的 `languages` 条目统一使用 `"lang": "cn"`、`"name": "简体中文"`、`"path": "lang/<id>.json"` 与 `"module": "<id>"`，并按模组 ID 编码顺序排列。
- **不覆盖上游官方 `cn`**：同步与构建必须跳过或仅补缺口；目标模组本身以 `"lang": "cn"` 提供的任何键不得再次由本包输出。上游提供 `zh-Hans` / `zh-CN` / `zh`（不含 `zh-tw` / `zh-Hant`）但未声明 `cn` 时，桥接映射到 `cn`。
- **隔离核心与系统键**：不得输出 Foundry 核心英文表、系统英文表中的键或 `I18N.LANGUAGE`、`I18N.MAINTAINERS` 等共享元数据键；不同模组语言文件之间不得出现重复叶键。
- **Foundry `expandObject` 往返一致性**：每个生成的 `lang/*.json` 必须通过 `verifyRoundTrip` 验证（包括 `midi-qol` 这类含空段 `..` 的键与 `lib-wrapper` 的数组叶节点），不得存在前缀与叶子冲突或未闭合 `{var` 占位符。

## 验证与打包

在项目根目录执行：

- `npm test`：运行全部纯逻辑与回归测试。
- `npm run check`：依次执行离线包检查（`tools/check.mjs`）、全量语法检查（`tools/check-syntax.mjs`）与严格 TypeScript 类型检查（`tsc --noEmit`）。
- `npm run sync`：对照本机已安装模组、`patches/` 与上游 `zzz_mod_chn` 重新拆分并同步 `module/lang/*.json`、`module/module.json` 与 `docs/coverage.md`（支持 `--dry-run`）。
- `npm run audit`：只读核对已提交译表与当前已安装模组的漂移、官方中文重叠、占位符差异及未汉化缺口。
- `npm run package`：打包 `dist/mod-i18n-zh-v0.1.0.zip`，包内顶层目录为 `mod-i18n-zh/`，仅含可分发的 `module/` 内容。
