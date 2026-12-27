# PrismLens 0.7.1 开发与复测

## 安装与构建

公开仓库包含已构建的 `lib/client.js`、Windows 适配器、C# 源码和构建脚本。运行时不需要安装 Node 开发依赖。请在新的、受信任的工作目录中开发，先核对代码和锁文件。以下示例使用 Node.js 24。

```sh
npm ci
npm run build
npm test
npm pack --ignore-scripts --pack-destination build
```

- `src/client.jsx` 构建为 DSH 客户端，宿主入口为 `index.js`，插件层定义见 `cordis.patch.yml`。
- `npm run build` 另生成独立 HTML 和第三方声明。独立 HTML 可预览和下载脚本包，无法使用宿主原生分析和双因素工作区。
- 适配器使用 Windows 自带的 .NET Framework x64 编译器。若要复现构建，请在开发副本里运行下面的命令。不同编译器、构建标识或时间戳可能使二进制哈希不同。核对发行包时请使用对应发行版的校验文件。

```powershell
.\native\build-windows.ps1
.\native\PrismLensLab.exe --check
$LASTEXITCODE
```

`--check` 只核对交互会话、系统 ANSI 代码页、COM 注册与可执行文件版本，返回 0 表示这些前置条件通过。它不会启动 Prism。请从面板核对计划并执行模拟测试，不要在用户工程目录直接运行适配器。

## 复测顺序

1. `npm test` 检查输入、缺测、统计预览、意图解析、模型请求边界、结果校验和恢复流程。单元测试使用模拟服务，无需模型凭据。
2. 安装 Playwright Core 可用的 Chrome，在 Linux 执行 `npm run preview`。可用 `PL_CHROME` 指定浏览器路径，`PL_QA` 指定测试输出位置。
3. 若有独立 Linux DSH 测试运行时，把 `PL_DSH_MODULES` 指向包含 `@deepseek-ai/dsh`、`node-linux-x64` 的专用 node_modules。请在其 `.bin` 或 `/usr/local/bin`、`/usr/bin` 中提供 pnpm。在已有构建包的项目运行 `npm run host`。脚本在临时用户目录中安装和卸载插件，回环模型服务只用于模拟请求。
4. 在 Windows 交互桌面的独立 DSH 配置中试用[模拟表](EXAMPLES.md)。比较计划、数据和回读结果应完全对应。对照表格中的样本数、自由度、比较方向与校正范围，再检查文字和原生图。保存、重开、恢复和改图分别验证。
5. 再测拒绝路径。表格含重复 ID、受试者跨独立组、模型建议了未指定的组对、未确认、错误任务编号、旧凭据、篡改后的原生工程等情况都不应产生未经核验的成功结果。

## 运行边界

模型只返回建议字段。宿主重新验证原始数据和方案，写入独立任务目录。适配器先调用官方 Prism.Command，再核对新增进程、项目标题和窗口归属。控件操作针对独立工程。保存后重新打开，逐项回读表格、检查分析设置和原生输出。受保护的本机凭据只用于核验本用户的任务连续性。

开发者若调整 Prism 版本、系统语言、控件映射、字体或导出格式，请在相应环境重新完成以上测试。向他人报告问题时，仅提供版本号、脱敏后的错误和可复现的模拟表。不要上传真实任务目录、密钥、原始标识符或 DSH 用户配置。
