# 统计绘图助手 · PrismLens 0.7.3

在本机 DeepSeek Harness（DSH）中粘贴数据，说明实验设计，核对草案并确认运行。GraphPad Prism 会从数据表建立可编辑的工程、统计结果和原生图。无需提前制作模板。

**原生功能有明确的环境要求。** 当前适配在同一台 Windows x64 电脑上运行的 DSH 与英文 GraphPad Prism 10.6.0 (890)，系统 ANSI 代码页为 936。请先在插件中检查环境，再试用模拟数据。其他环境可用本地统计预览和脚本包功能。插件不含 GraphPad 软件或授权。

[七套模拟数据和分轮指令](docs/EXAMPLES.md) · [分析与改图指南](docs/native.md) · [本机验证范围](docs/VALIDATION.md)

**页面中断后可以核验原任务。** 确认运行后，DSH 先给出本轮编号，再启动原生任务。请保存原表和编号。若页面中断，请先等 Prism 完成工作，重新粘贴同一份表，点「恢复本机已核验工程」→「填入待核验编号」→「核验并恢复」。只有编号并不能证明任务成功。请[查看恢复说明](docs/native.md)。

**双向重复测量有缺测时增加行列互换复核。** 当两个因素都为重复测量且存在缺测时，确认运行混合效应模型会额外新建一个行列互换的本机复核工程。若 Prism 报出的固定效应或比较结果存在差异，面板会提示复核并保留两种排列的结果。请[查看已知边界](docs/VALIDATION.md)，暂缓解读有分歧的检验。后续纯改图沿用已封存的核对记录。

## 含缺测或不平衡的混合效应模型

**含缺测或独立组样本量不等的混合效应分析请先复核。** [GraphPad 对旧版自由度方法的说明](https://www.graphpad.com/updates/prism-11-2-0-release-notes)指出，早期版本使用的分母自由度方法（Legacy）适用于完整、平衡的数据。缺测或不平衡时，P 值可能偏大或偏小。请核对配对关系、缺测机制和模型假设，在正式报告前独立复核。此限制不能单独解释行列互换出现的差异。

当前适配版本为 Prism 10.6.0 (890)。它不会应用后来提供的 Kenward–Roger 或 Satterthwaite 方法。不要把成功回读、行列互换一致或复算时采用相同的分母自由度视为模型假设成立的证据。请保留原始工程，并记录复算所用的软件版本、自由度方法、模型和校正设置。若在新版 Prism 中确认分析参数，结果可能会重新计算。

## 安装

在 DSH 侧栏打开「统计绘图助手」。从源仓库安装时不需要额外构建。已配置 DSH CLI 的桌面用户可以执行下列命令，安装后重启 DSH。

```powershell
dsh plugin --profile desktop add github:gugewang76-ops/dsh-prismlens
```

也可下载 [发行包](https://github.com/gugewang76-ops/dsh-prismlens/releases)，核对校验值，在保存安装包的目录里离线安装。请保留该文件。

```powershell
dsh plugin --profile desktop add --offline ".\dsh-prismlens-0.7.3.tgz"
```

原生功能会启动随包的 Windows 控件适配器。源码和构建步骤可在 [native](native) 及 [开发指南](docs/DEVELOPMENT.md) 中查看。首次使用请打开 Prism 完成授权并关闭欢迎窗口，确认安装了 .NET Framework 4.8、Prism 已注册 `Prism.Command`，并在交互桌面运行 DSH。

## 先选入口

**请写完整组名。** 例如表里只有“对照组”和“高剂量组”时，不要用“阳性对照组”代替“对照组”。把比较和改图要求用逗号分开。遇到不完整或有歧义的名称时，助手会要求核对。请检查草案中每一对实际列名，确认图上显示的组对和统计检验范围都符合原计划。有疑问时，展开手工设置直接选择组对。

| 你的数据或任务 | 在哪里开始 |
| --- | --- |
| 每列一组，比较两组或多组，做配对、重复测量或描述统计 | 在「数据」页粘贴表格，再打开「原生分析」。支持 2–12 列，每列最多 1000 行。 |
| 两个分类因素，各组合观测相互独立 | 打开「双因素」，按行因素、列因素、读数的顺序粘贴三列长表。 |
| 同一对象在多次随访中重复测量，各处理组之间独立 | 在「双因素」中使用四列长表，依次填写时间、处理、读数、受试者 ID。完整数据可做重复测量双因素 ANOVA，有缺测时可评估混合效应模型。 |
| 同一对象跨列测量，或两个因素均为重复测量 | 用「双因素」的四列长表，选择按列重复或行列都重复，按 ID 核对读数与缺测位置。 |
| 插件内快速预览，导出 SVG、PNG 或 CSV | 使用「数据」「统计」「图形」。预览设置和原生工程分别保存。 |
| 只建数据表、重算固定示例、复用可信的已有工程或下载脚本包 | 使用「Prism」。独立 HTML 和非 Windows 主机可使用离线功能。 |

## 同一份数据连续改图

下方三张图是用[完整双向配对模拟表](examples/both-complete.tsv)在本机 Prism 中导出的原图。统计方案始终检验 9 对。第二版只选中期和末期的对照与高剂量，并按显著性筛选。第三版显示全部比较的 P 值。第四版只展示个体轨迹，比较表仍可查看。

| 柱图叠加原始点 | 均值折线与 95% CI | 跨行个体轨迹 |
| --- | --- | --- |
| ![指定组对与星号](assets/example-bars.png) | ![全部比较的数值标注](assets/example-line.png) | ![按 ID 连接的个体读数](assets/example-profile.png) |

## 试用双因素分析

1. 打开「双因素」，在输入框为空时点「重复测量示例」。模拟数据有两个独立处理组，每组 5 人，每人在基线、随访一、随访二各测量一次。展开「按受试者核对配对和缺测」，确认每个 ID 只属于一个处理组，三次读数相互对应。
2. 点「填入双因素分析示例」，或输入下列要求，再点「生成双因素草案」。

   > 同一对象按行重复测量，双因素 ANOVA，在每列内比较各行，以基线为对照，Šídák 校正，画折线图，标注星号，只标基线与随访二。

3. 两个处理组各自比较基线与两次随访，共检验 4 对。图上每组只标 1 对。要调整设置，展开「手工设置 · 比较方向、校正和图形」，修改后点「核对手工双因素方案」。
4. 保存其他工作，核对并勾选本轮确认，点「在本机运行双因素分析」。独立 Prism 窗口可能短暂出现，请不要操作该窗口。成功后检查主效应、交互作用、各层比较表和原生图。
5. 接着输入下列改图要求。再次生成、核对并确认后，助手会在新目录中修改上一版成功工程的副本，保留原工程和检验范围。

   > 改成分组柱图，条件甲改为 #2878B5，条件乙改为 #D43F3A，图宽 14 cm，横轴标签倾斜 45 度，图例字号 12，标注字号 11，显示精确 P 值。

另两套模拟数据可用「双因素示例」和「缺测混合效应示例」载入。换数据前请先保留长表和结果目录，点「重开双因素对话」并清空长表。三列示例采用普通双因素 ANOVA。四列缺测示例保留缺测位置，请核对 ID、缺测原因及模型假设。

## 试用单因素分析

在「数据」页载入首页四组示例，或粘贴每列一组、首行为组名的表格。切换到「原生分析」，在「原生对话指令」中依次试用下面两轮。每轮都需生成草案、核对并确认运行。

> 四组独立样本，普通单因素 ANOVA，比较 Control vs Model、Model vs Low、Model vs High、Low vs High，双侧 Bonferroni 校正，画散点图，所有比较标星号。

> 改为柱图叠加散点，Low 用蓝色，High 用橙色，纵轴 0 到 36，间隔 6，纵轴标题改为“净读数”，只标 Low 与 High 的精确 P 值。

第二轮保留四对检验和原校正范围，图中仅显示一对。若需改变数据、检验、组对、简单效应方向或校正，请在对应页面重开对话。

## 在下一次打开时继续改图

在原来的 Windows 账户下粘贴同一份表格，双因素长表还需选择原配对方向。展开「恢复本机已核验工程」，输入任务编号或回执目录名并点击核验。工程、输入和结果需要保持一致。每次改图都会另存副本。要在 Prism 里手动编辑，请先另存一份。

原生运行可能短暂显示 Prism 窗口，尤其是调整图例和文字时。适配器只向本次新建项目的窗口及所属控件发送定向消息，不模拟全局鼠标或键盘。请保存其他工作并避免操作这个项目窗口。若校验失败，先查看本次任务目录的日志，保留上一版成功工程。

## 使用边界

- 模型建议如果与指令不符，请检查冲突提示。可点「用本地规则重新生成」保留本轮指令，不再次调用模型。请先补齐缺失的实验信息，不要跳过对样本关系的核对。
- 生成的草案需要逐项核对。说明样本是否独立、谁与谁配对、缺测原因及预先确定的比较对象。模型无法仅凭组名判断这些条件。
- 双因素每份工程选择一个简单效应比较方向。重复测量和混合效应可做全部两两比较，或以共同对照逐一比较各个其他水平。图上可以只展示其中部分比较。
- 中文标签会依据长度调整图宽和角度。极长标签、密集括号、显示缩放和系统字体差异仍需人工检查。特别关注混合效应模型警告、原始点和误差线是否被截断。
- 版本号不匹配、缺少授权、非交互环境、缺失控件、组对不符等都可能阻止原生执行。请先核对环境和模拟示例。不要将未通过核验的目录视为正式结果。

## 数据和隐私

- 默认采用本地规则。主动启用 DSH 模型并生成草案时，模型接收本轮说明、组名或因素与读数名称、水平名、各组或各格观测数及前版方案。四列表另发各独立组的受试者人数。不会自动附上逐项读数或受试者 ID。调用可能计费，请对标题、名称和问题中的敏感信息脱敏。
- 确认执行后，本机宿主会接收数据和方案，四列数据含用于配对的 ID。请使用匿名编号。任务目录中的数据、工程、日志和导出图可能含研究资料。卸载插件不会删除这些目录。
- 顶部「保存方案」只保存主表和常规预览设置。请另外保留双因素长表及成功回执中的工程路径。在允许存储的浏览器中，每个入口最多保留一个待核验编号和一个成功编号。点「忘记编号」可以清除这两个编号。该操作不会删除工程。

[格式示例、方法和改图范围](docs/native.md) · [构建及复测](docs/DEVELOPMENT.md)

## English

Before a run, the panel displays an opaque job ID. Keep the ID and original data so you can verify a completed job after a page reload. An ID alone does not indicate success.

Version 0.7.3 checks incomplete repeated-measures designs with both factors within subjects by running a second local Prism analysis with the axes interchanged. Review any discrepancies before interpreting the tests. This compares native exports at their displayed precision.

PrismLens is a DSH workspace for reviewing statistical plans and creating editable GraphPad Prism projects from pasted tables. Native automation targets Windows x64, code page 936, .NET Framework 4.8 and the English UI of a separately licensed Prism 10.6.0 (890). The planning UI and examples are in Chinese. Local rules are the default. Optional DSH model requests include your prompt, labels, counts and previous plan. Check the design and comparisons before each run. Instructions for building the bundled adapter are available in [the developer guide](docs/DEVELOPMENT.md).
