# 模组汉化覆盖报告

本报告由 `npm run sync` 根据本机已安装模组的英文原文、上游官方中文、`patches/` 人工修订与历史全量译表生成，不包含宿主文件系统路径。

## 汇总指标

| 指标 | 数值 |
| --- | ---: |
| 输出按需词条文件数（已启用 `module` 条件加载） | 60 |
| 输出中文词条总数 | 13180 |
| 完整自带官方 `cn` 而跳过的模组数 | 14 |
| 历史整包源总词条数 | 105123 |
| 命中本机已安装模组有效英文键数 | 16243 |
| 过滤的核心 / 系统 / 公共元数据键数 | 5 |
| 未安装或已废弃的游离源键数（已剔除） | 88875 |
| 跨模组键冲突数 | 0 |

## 按需加载模组清单

| 模组 ID | 版本 | 模式 | 有效英文键 | 官方 `cn` | 本包输出 | 总中文覆盖 |
| --- | --- | --- | ---: | ---: | ---: | ---: |
| `ActiveAuras` | 0.12.7 | `full` | 56 | 0 | 56 | 100.0% |
| `auraeffects` | 1.5.2 | `full` | 56 | 0 | 56 | 100.0% |
| `autoanimations` | 6.8.7 | `full` | 717 | 0 | 717 | 100.0% |
| `automated-conditions-5e` | 13.5330.1.8 | `full` | 297 | 0 | 297 | 100.0% |
| `babele` | 2.9.1 | `full` | 102 | 0 | 102 | 100.0% |
| `bg3-hud-core` | 0.8.0 | `full` | 267 | 0 | 255 | 95.5% |
| `bg3-hud-dnd5e` | 0.8.0 | `full` | 173 | 0 | 172 | 99.4% |
| `boss-loot-assets-premium` | 3.5.2 | `bridge-zh` | 279 | 0 | 279 | 100.0% |
| `boss-splash` | 1.2.3 | `full` | 45 | 0 | 45 | 100.0% |
| `chris-premades` | 1.5.53 | `full` | 2536 | 0 | 2535 | 100.0% |
| `color-picker` | 1.8 | `full` | 1 | 0 | 1 | 100.0% |
| `colorsettings` | 3.0.4 | `full` | 11 | 0 | 11 | 100.0% |
| `combat-tracker-dock` | 4.1.8 | `full` | 133 | 0 | 133 | 100.0% |
| `dae` | 13.0.34 | `gap-fill` | 1469 | 233 | 1236 | 100.0% |
| `data-inspector` | 5.4.0 | `full` | 94 | 0 | 84 | 89.4% |
| `df-architect` | 5.0.0 | `full` | 155 | 0 | 155 | 100.0% |
| `dfreds-convenient-effects` | 8.2.5 | `gap-fill` | 475 | 440 | 35 | 100.0% |
| `dfreds-effects-panel` | 5.3.0 | `full` | 65 | 0 | 65 | 100.0% |
| `dice-calculator` | 3.5.5 | `full` | 61 | 0 | 61 | 100.0% |
| `dice-so-nice` | 5.3.4 | `gap-fill` | 284 | 266 | 18 | 100.0% |
| `dnd5e-animations` | 3.3.0 | `full` | 29 | 0 | 29 | 100.0% |
| `dramatic-rolls` | 3.2.1 | `full` | 34 | 0 | 34 | 100.0% |
| `emojify` | 2.1.2 | `full` | 8 | 0 | 8 | 100.0% |
| `forien-copy-environment` | v4.0.0 | `full` | 30 | 0 | 26 | 86.7% |
| `fvtt-perf-optim` | 0.12.9 | `full` | 46 | 0 | 46 | 100.0% |
| `fxmaster` | 8.4.2 | `full` | 1429 | 0 | 1149 | 80.4% |
| `gambitsTemplatePreviewer` | 2.1.2 | `full` | 25 | 0 | 25 | 100.0% |
| `healthEstimate` | 34.3.9 | `gap-fill` | 173 | 158 | 15 | 100.0% |
| `hide-player-ui` | 1.9.1 | `full` | 57 | 0 | 57 | 100.0% |
| `item-piles` | 3.3.4 | `bridge-zh-gap-fill` | 745 | 0 | 745 | 100.0% |
| `lib-dfreds-migrations` | 1.0.4 | `full` | 2 | 0 | 2 | 100.0% |
| `lib-dfreds-ui-extender` | 2.2.0 | `full` | 33 | 0 | 33 | 100.0% |
| `lib-wrapper` | 1.13.5.1 | `full` | 74 | 0 | 74 | 100.0% |
| `midi-item-showcase-community` | 1.6.15 | `full` | 8 | 0 | 8 | 100.0% |
| `midi-qol` | 13.0.74 | `full` | 1778 | 0 | 1758 | 98.9% |
| `mob-attack-tool` | 0.20.0 | `full` | 153 | 0 | 150 | 98.0% |
| `monks-active-tiles` | 13.06 | `full` | 516 | 0 | 515 | 99.8% |
| `monks-little-details` | 13.03 | `gap-fill` | 117 | 97 | 20 | 100.0% |
| `monks-player-settings` | 13.01 | `full` | 4 | 0 | 4 | 100.0% |
| `monks-scene-navigation` | 13.03 | `gap-fill` | 42 | 23 | 19 | 100.0% |
| `monks-tokenbar` | 13.02 | `gap-fill` | 269 | 233 | 36 | 100.0% |
| `moulinette` | 2.3.1 | `full` | 270 | 0 | 270 | 100.0% |
| `multi-token-edit` | 2.9.1 | `full` | 150 | 0 | 146 | 97.3% |
| `perceptive` | 6.0.9 | `gap-fill` | 460 | 390 | 70 | 100.0% |
| `quick-insert` | 3.8.0 | `gap-fill` | 155 | 44 | 111 | 100.0% |
| `region-attacher` | 1.11.2 | `full` | 12 | 0 | 12 | 100.0% |
| `rest-recovery` | 5.2.5 | `full` | 410 | 0 | 410 | 100.0% |
| `salvage-yard` | 1.2.0 | `full` | 14 | 0 | 14 | 100.0% |
| `seasons-and-stars` | 0.26.0 | `full` | 101 | 0 | 101 | 100.0% |
| `seasons-and-stars-calendar-builder` | 0.5.0 | `full` | 45 | 0 | 45 | 100.0% |
| `sequencer` | 4.3.1 | `full` | 145 | 0 | 142 | 97.9% |
| `splash` | 1.2.0 | `full` | 487 | 0 | 350 | 71.9% |
| `stairways` | 0.11.1 | `full` | 53 | 0 | 53 | 100.0% |
| `tidy5e-sheet` | 13.10.5 | `gap-fill` | 783 | 437 | 227 | 84.8% |
| `tile-scroll` | 4.0.0 | `full` | 10 | 0 | 10 | 100.0% |
| `times-up` | 13.1.9 | `full` | 35 | 0 | 35 | 100.0% |
| `token-action-hud-dnd5e` | 2.1.0 | `gap-fill` | 85 | 79 | 6 | 100.0% |
| `tokenmagic` | 0.7.6.3 | `full` | 93 | 0 | 93 | 100.0% |
| `uiscaler` | 1.6.0 | `full` | 4 | 0 | 4 | 100.0% |
| `z-scatter` | 2.3.0 | `full` | 17 | 0 | 15 | 88.2% |

## 已跳过（上游自带完整官方 `cn`）

| 模组 ID | 版本 | 有效英文键 | 官方 `cn` 键 |
| --- | --- | ---: | ---: |
| `chat-lens` | 0.1.0 | 50 | 50 |
| `event-trace` | 0.1.0 | 95 | 95 |
| `gambits-premades` | 2.1.44 | 550 | 550 |
| `mod-manager` | 0.1.0 | 211 | 211 |
| `plutonium-cn` | 2.15.6 | 261 | 261 |
| `quick-fps` | 1.1.0 | 9 | 9 |
| `rule-lens` | 0.1.0 | 144 | 144 |
| `runtime-monitor` | 0.2.0 | 157 | 157 |
| `rutz-diorama` | 2.8.1 | 807 | 807 |
| `sidebar-layout` | 0.2.0 | 88 | 88 |
| `slow-insert` | 0.6.24 | 261 | 261 |
| `token-action-hud-core` | 2.1.2 | 200 | 200 |
| `truesight` | 0.1.14 | 247 | 247 |
| `your-turn` | 1.4.11 | 6 | 6 |

## 占位符差异提示（供审校参考）

| 模组 ID | 键名 | 缺失 | 多余 | 未闭合 |
| --- | --- | --- | --- | --- |
| `boss-loot-assets-premium` | `boss-loot-assets-premium.afterActivityUse.triggerLabel` | {boldEnd}, {boldStart} | - | - |
| `chris-premades` | `CHRISPREMADES.Macros.Metamagic.Which` | {plural} | - | - |
