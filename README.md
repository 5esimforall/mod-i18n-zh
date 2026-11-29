# mod-i18n-zh

面向 Foundry VTT V13 的按需加载第三方模组简体中文界面汉化包。通过 `module.json` 原生的 `"module"` 条件声明为未自带官方 `cn` 或尚有缺口的模组提供译文，零脚本运行、不覆盖上游官方中文，并随 `npm run sync` 与 `npm run check` 维护校验。

## 目录结构

- `module/`：可直接分发安装的 Foundry 模组目录（仅含 `module.json`、`README.md` 与 `lang/<module-id>.json`）。
- `src/`：纯 ESM 领域模块（全部启用 `// @ts-check`），负责译表树展开与序列化、占位符分析、同步计划与离线校验。
- `types/`：独立类型声明文件（不进入发行包）。
- `patches/`：针对上游源错误译文或损坏占位符的人工修订补丁（`<module-id>.json`）。
- `tools/`：`sync`、`audit`、`check`、`check-syntax` 与 `package` 命令行工具。
- `tests/`：`node:test` 单元测试与回归测试。
- `docs/`：实现说明（`docs/implementation.md`）与同步覆盖报告（`docs/coverage.md`）。

## 常用命令

```bash
npm install      # 安装开发依赖 typescript（仅首次）
npm test         # 运行全部纯逻辑与回归测试
npm run check    # 离线校验语言包结构、全量语法检查与 tsc --noEmit
npm run package  # 构建 dist/mod-i18n-zh-v0.1.0.zip 发行包
```

在本机已安装 Foundry VTT 与目标模组的环境下，可执行同步与漂移审计：

```bash
npm run sync     # 读取本机模组与源译表，更新 module/lang/*.json、module.json 与 docs/coverage.md
npm run audit    # 只读核对与本机模组的滞后键、官方中文重叠、占位符差异与剩余缺口
```

`sync` 与 `audit` 默认读取当前用户目录下的 Foundry `Data/` 与标准安装路径的 Foundry 核心 `en.json`，也可通过参数覆盖路径：

```bash
node tools/sync.mjs --dry-run
node tools/sync.mjs --modules-dir /path/to/Data/modules --systems-dir /path/to/Data/systems --source /path/to/cn.json --core-en /path/to/en.json
```

## 维护人工补丁

1. 在 `patches/<module-id>.json` 添加对应键的修订译文（只需写出修改的键路径）。
2. 运行 `npm run sync && npm run check && npm test`。
3. 如上游新版本已经以官方 `cn` 收录该键，审计日志会在 `superseded` 中提示，可将其从 `patches/` 移除。
