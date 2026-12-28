# 附录 A 未验证与推断汇总

本附录自动汇总各章末尾的「未验证与推断」小节原文（未改写），便于一次看清本书的证据边界。外部事实的来源与抓取日期见各章。

## [01 总览与包分层](01-overview.md)

- [推断] "两条栈互不依赖" 只基于 `package.json` 与 `grep` 结果: `apps/roam` 与 `packages/durable` 的源码里没有对 `pi-agent-core` / `pi-coding-agent` 的 import (仅有两处注释提到 pi-coding-agent / pi-agent-core, 见 `apps/roam/plugins/model-tools/model-calls.ts:6`、`apps/roam/plugins/terminals/terminal-palette.ts:5`); 没做全仓 import 图分析。
- [推断] `apps/roam` 把 `pi-telemetry` 放在 devDependencies (`apps/roam/package.json:177`) 意味着运行时通过 Chord / Durable 间接使用; 未验证。
- [推断] 表中 "pi-mcp 两边都用": 对 CLI 栈确认 (`packages/coding-agent/package.json:47`), 对 Roam 栈只看到 `apps/roam/package.json:151` 的依赖声明, 未读 `apps/roam/plugins/mcp` 的实现。
- 未验证: `pi-images` 的功能与版本策略 (它不在本仓库)。
- 未验证: `dist/bundle` 的构建内容 (是否内联 `node_modules`) 只读到脚本名。
- 未验证: 各包 README 里的数字 (如 `pi-schema` "8.5 KB minified and gzipped"、"2,222 of 2,223 tests") 来自文档自述, 未复核。
- 未实测: 没有构建或运行任何包 (整机内存受限, 按约定只读源码)。

## [02 一次输入的数据流与扩展钩子](02-dataflow-hooks.md)

- [推断] "`context` 钩子的改写不进 session 也不影响 compaction 的本地估算" —— 依据: `emitContext` 只在 `transformContext` 路径调用, 估算走 `buildSessionProjection`; 没有运行时实测。
- [推断] 各 provider 适配器的 `payload` 类型各不相同, 故跨 provider 的 `before_provider_request` 需要按 `model.api` 分支 —— 依据: 适配器各自的 `params` 类型; 只读了 Anthropic / OpenAI Responses / Bedrock 三处。
- 未验证: 每个适配器是否都**恰在发 HTTP 之前**调用 `onPayload` (grep 到十余处调用, 只读了 3 处上下文); Azure 适配器对 `onPayload` 做了包装 (`packages/ai/src/providers/azure.ts:20-23`), 行为未细读。
- 未验证: `user_bash` 的结果如何写入 session (`bashExecution` 消息, 注释称"persisted elsewhere", `packages/coding-agent/src/core/agent-session.ts:1288`; 实际写入点 `:4181`、`:4213` 未细读)。
- 未验证: 并行工具执行路径 (`executeToolCallsParallel`, `packages/agent/src/agent-loop.ts:592-680`) 下 `tool_call` / `tool_result` 的交错顺序, 仅读了顺序路径。
- 未实测: 本章所有行为均来自读源码, 没有运行 pi。

## [03.1 请求体重发与 prompt cache：pi 每轮发多少、缓存省什么](03-1-cache.md)

- 未验证（全书）：所有倍率与 TTL 数字均来自官方文档文字，未抓包；pi 在真实 Anthropic 请求里的 `usage.cache_creation` 分项、命中率均未实测。
- 未验证：Claude Code 的断点数量、位置、是否重发历史（见上；笔记自述未抓包）。
- 未验证：Anthropic message threads 的服务端语义（保留时长、与 prompt cache 的关系）——只有 pi 源码注释，官方文档未查到。
- [推断] "改较早消息会让 threads 退化为整段重发"：由源码哈希逻辑推出，未在线上复现。
- [推断] OAuth 模式最多 4 个断点：按源码标记点计数。
- 未验证：OpenAI 兼容服务里 `cache_control` 式标记 (`packages/ai/src/api/openai-completions.ts:996-1005`) 的各厂商支持情况。

## [03.2 pi-image-molt：读完图后换成占位符——设计、实测与结论](03-2-image-molt.md)

- 未验证：Anthropic / Responses / Gemini 序列化路径下 molt 的行为（只测过 openai-completions）；真实 provider 的 `cached_tokens` 随替换的变化。
- 未验证：n=1 的实测不构成统计结论；DeepSeek 的缓存是 best-effort，冷热会干扰费用对比。
- [推断] 有缓存时节省量级：官方倍率 × 估算 token，未抓包。
- [推断] threads 下替换会触发整段 `create`：由源码哈希逻辑推出。
- [推断] "后面有 assistant 消息 = 模型已看过"是代理判断，错误/中止回复也算。
- 未验证：与 `pi-image-compact` 同时加载时的交互；并发 pi 进程同时写同一 store；TUI 显示。
- 未验证：外部 issue 状态与第三方包版本信息（2026-12-27 的快照）。

## [03 图片与上下文：图在 history 里长什么样、算多少 token](03-images-context.md)

- [推断] "512×512 ≈ 361 token（Anthropic）"：由官方公式手算，未抓包验证；公式本身来自抓取摘要而非逐字。
- [推断] Anthropic 档位表两列含义（长边 px / token 上限）：抓取结果缺表头。
- [推断] "压缩后保留尾部的大量图可能触发 413"：依据 issue 描述（见 03.2），本书未复现。
- 未验证：Bedrock、Mistral、DeepSeek、Cloudflare Workers AI 等的图 token 规则；各 provider 在图片过多时返回的具体错误码。
- 未验证：`ai.google.dev` 页面 `media_resolution` 各档位的具体 token 数。
- 未实测：本章所有 provider 序列化路径只读了源码；除 openai-completions（见 03.2 的 mock 实测）外没有发真实请求验证线上形态。

## [04 compaction 与 context_edit：谁来缩小上下文、按什么顺序、风险在哪](04-compaction-context-edit.md)

- [推断] `context_edit` 若指向已被摘要覆盖的条目不起作用：由 `buildSessionProjection` 只从被选中条目收集 edit 推出，未单独写测试验证。
- [推断] edit 的缓存代价随位置变化、compaction 后首个请求要重写新前缀：由"前缀必须逐字一致"的官方描述推出，未抓包。
- [推断] 估算偏大可能使压缩更早触发：依据 1200 token/图与真实 usage 的差距（第 03 章），没有构造会话复现。
- 未验证：`session_before_compact` 扩展自带摘要时对 `firstKeptEntryId` 的校验细节；`/tree` 分支摘要（branch summarization）对图与 edit 的处理只在 `packages/coding-agent/src/core/compaction/branch-summarization.ts:230` 看到同样按 edit 投影，未通读。
- 未验证：`pi-durable`（roam 栈）的 `ContextEdit` 与核心 `context_edit` 的互通关系；本章只确认两个类型各自存在。
- 提案部分（用 `context_edit` 做图片替换）没有实现，也没有实测。

## [05 session 格式](05-session-format.md)

- [推断] "leaf 不落盘, resume 回到文件最后一个 entry" —— 依据: `branch()` 与 `_buildIndex` 的代码形状; 未实测 `/tree` 后重开会话。
- [推断] compaction 的 `systemMessage` 检查点用来避免重放补丁式 system 消息 —— 依据: 字段注释 "Complete prompt and tool state at this compaction boundary" (`packages/coding-agent/src/core/session-manager.ts:102-103`) 与 `buildContextEntries` 丢弃保留区间 system 消息的行为; 设计动机本身未在源码中找到明文。
- [推断] 跨文件 entry id 可能重复 —— 依据同上。
- 未验证: `usage` entry 的隐藏逻辑 (官方称"Pi 隐藏于会话树"), 只确认了类型与写入函数, 未读 UI 侧过滤。
- 未验证: `bashExecution` 消息 (`!` 命令) 的落盘位置 (`packages/coding-agent/src/core/agent-session.ts:4181`, `:4213` 调 `appendMessage`, 其与 leaf 的交互在流式期间会先排队, 细节未读)。
- 未验证: `readSessionHeader` 的 1 MiB 扫描上限等发现逻辑 (`packages/coding-agent/src/core/session-manager.ts:682-750`) 仅粗读。
- 未实测: 示例 JSONL 没有真的喂给 `SessionManager` 解析; 其合法性来自对照类型定义。

## [06.1 One Pi per person 与 session worker (进程模型、生命周期、命名、落盘、迁移)](06-1-roam-sessions-process.md)

- 未验证: 以上状态图是按 `local-runner.ts` / `worker-process.ts` 的注释与代码读出的, **没有运行过**; 退避参数 (1 s→10 min、60 s、5 s 宽限) 来自常量与注释, 未做故障注入实测。
- [推断] "Idle ↔ Running" 两个状态在代码里不是显式枚举 —— `WorkerProcess.status` 只有 `starting` / `running` / `stopping` (`apps/roam/plugins/runner/worker-process.ts:91`), "Idle" 是我按 `idle()` 判定函数归纳的一个中间态, 图里为便于理解才画出。
- [推断] "page 对 worker 的 hold 经 server 中继" —— 依据 `apps/roam/docs/base.md:8-14` 的示意图 ("relays clients' holds and calls") 和路由代码形状, 没追到中继的具体实现文件。
- 未验证: `transcript` 插件的 live store / 行重建、`search` 的索引、`backup` 对 worker store 的同步细节 (`docs/sessions.md` 的相应章节本章没展开)。
- 未验证: 与 `docs/names.md` 中"页面地址"相关的 `?app=` / `?modal=` 路由解析代码 (`src/things/destination.ts`, `modal-routes.ts` 等) 没读源码, 仅引文档。
- 未验证: `pi-roam migrate` 的实际转换规则 (`src/migrate/reset-rules.ts`、`convert-store.ts`) 没读, 只写了文档与 `migrate.ts` 头注释所述的流程; 也没有用旧数据实跑。
- 与已有笔记的关系: `notes/mac-install.md` 记录 mac 上 pi-roam 装在 `Application Support/Pi/Install`, 而 `docs/install.md` 示意的目录名是小写 `install/` (`apps/roam/docs/install.md:243-246`); macOS 默认大小写不敏感, 视为同一目录, 未在机器上核对。

## [06.2 harness 与 target API (agent 怎么拿到工具, API 设计稿怎么读, 怎么测试和开发)](06-2-roam-harness.md)

- 未验证: 所有测试命令、`apply` / `restart` 的实际行为都**没有运行** (本机内存紧, 也不应装 Node 26 与构建), 以上全部来自文档与源码阅读。
- 未验证: `plugins/harness/agent-parts.ts` (990 行) 与 `installs.ts` 的内部算法只读了头注释, "按 holding 计算 → 装进一个 Durable registry"的数据流图是依据 `harness.md` 的"What runs where"与这些头注释画的 [推断]。
- [推断] 图 1 中 `HarnessPlugins` 与 `KindTools` / `ThingHarnessParts` 汇入 `agent-parts.ts` 的箭头, 是按各 registry 的声明位置 (`apps/roam/plugins/harness/contract.worker.ts:102`, `apps/roam/plugins/harness/thing-tools.ts:32`, `apps/roam/plugins/harness/thing-harness.ts:35`) 与头注释推出的, 没逐个跟 `compose.ts` / `installs.ts` 的消费代码。
- 未验证: code mode 沙箱的"重放"语义在 Durable / pi-codemode 里的实现 (`packages/codemode`, `packages/durable/src/codemode`) 本章没读, 只转述 `apps/roam/docs/harness.md:556-571`。
- 未验证: target-api 28 节里除 §1、§6、§9 开头之外的内容。"设计稿 vs 现状"的差异只用 "planned" 计数与文档自述佐证, 没有逐节对照代码。
- 未验证: `testHarness` 在 `faux-model-provider` 里的具体编排 API (`respond` 的 `FauxResponseStep` 形状), 只读到 `test-harness.ts` 的头注释与 import。
- 与已有笔记: `notes/pi-packages.md` 说 Roam 栈里 durable "依赖 chord, ai, codemode, schema, telemetry"; 源码 `packages/durable/package.json:185-191` 还依赖 `@earendil-works/pi-images` (0.1.1), 笔记漏了这一项 (以源码为准)。
- 想请 lead 决定: 第 02 章讲的 CLI 栈 extension 钩子 与本章 harness 的 part / hook 是两套机制, 是否在 02 章或 07 章加一个对照表? 本章 §结构-1 只做了 roam 侧的说明。

## [06.3 插件体系与 UI 扩展点](06-3-roam-plugins.md)

- [推断] "44 个内置插件"来自对 `apps/roam/plugins/` 目录的计数(排除 `package.json`), 未逐个核对每个都被 `chord.plugins: ["*"]` 实际匹配; 依据: `apps/roam/plugins/package.json:5-9`。其中 `translations` 只有 `web.ts` 而没有 `plugin.ts` 的 maker, 它是否走完全相同的判定未验证。
- [推断] `things` 与 `chrome` 插件承担 "页面基座组件的实现" 这一说法来自 `apps/roam/src/required-plugins.ts:27-34` 的 job 描述与 `apps/roam/docs/apps.md:15` 的表; 它们的内部实现没有逐文件读。
- [推断] 第 4 节里"以上 registry 的定义行已核对"仅指 `export const X = ...registry(...)` 这一行存在; 各 registry 的 slot 字段名与 `order` 编号(如 rail 的 Search 2/Pinned 10)只抄自文档 `apps/roam/docs/page.md:1273-1275`, 未对源码逐个核。
- 未验证: `plugins/*/recipes` 的八个示例插件(`rc-counter` 等)只读了目录与 `recipes.md` 的标题索引(`apps/roam/docs/recipes.md:1-24` 及各 `###` 标题), 没有逐个运行或读完 4499 行的全部配方。
- 未验证: `things-decisions.md`(3726 行)与 `target-api.md`(10894 行)未读; 本章对 `§N` 的引用都只转述 plugins.md/things.md 里的指向, 没有回查目标章节。
- 未验证: 实际 Apply 的 rollout 顺序"server → worker → page"是由 `applying.ts` 头注释与 `unified step` 描述推出(`apps/roam/src/applying.ts:1-30` 提到 server 与 page 两步), worker 步骤的位置未读到具体代码。
- 未验证: 本章没有运行 `pi-roam plugin new` 或任何构建/测试, 所有行为描述来自文档与源码阅读, 未实测。

## [06.4 Chord / Durable / Env / Codemode](06-4-roam-packages.md)

- [推断] "一个 session worker 里恰好一个 Harness、同一个 Chord store": 依据是 harness 运行时的 `open(runtime, …)` 只开一次 `Harness.open` 与一个 `StoreStorage` `apps/roam/plugins/harness/runtime.ts:474-479`; 没读 worker 重启/多对话(subagent、fork)时是否复用同一个 Harness。
- [推断] "Env 与 Roam 的 SSH 机器插件(`pi.ssh`)对接"只读到 `plugins/ssh` 的测试出现 `@earendil-works/pi-env`、api 层再导出 `sshConnection`; `plugins/ssh/server.ts` 本身没读, 它如何建连接未验证。
- [推断] "Env 的 daemon 是 Rust 二进制随 npm 包发布、`bin/` 里带各系统版本": README 写 "ships the daemon for every supported remote system in `bin/`" `packages/env/README.md:31`, 但 `packages/env/daemon/` 的 Rust 源码和 `build-daemon.mjs` 没读; 发布流程未验证。
- [推断] `coding-agent` 的 `codemode` 工具与 Durable 的 `codemode` 扩展共享同一 sandbox 包但各自接线, 依据是依赖列表与 `build:binary` 里单独打包 `src/extensions/codemode/worker.ts` `packages/coding-agent/package.json:35`; `coding-agent` 里 codemode 扩展的源码**未读**。
- 未验证: Chord 的 wire 协议(design §22)、store 的 group commit/迁移、`derive`/`job` 的具体语义、Cloudflare 路径(`@earendil-works/chord/sqlite/cloudflare`、`RemoteCodemodeSandbox`)——只读了 README 与目录层面的声明, 没有实测。
- 未验证: `docs/semantics.md`("结果与 `NodeExecutionEnv` 一致"的具体边界)与 `docs/http.md`; 没读, 因此"一致"仅是 README 的自述。
- 未验证: Durable 的 compaction、hooks 细节(`packages/durable/README.md:717-906`)、Task Graph/Child Tasks 的数据结构; 与 CLI 栈 compaction 的对比见 [第 4 章](04-compaction-context-edit.md) 但本章未展开。
- 未验证: 所有行为描述均来自文档与源码阅读, **没有运行**任何包的测试、构建或示例(内存紧, brief 禁止)。

## [06 pi roam 总览与架构 (roam 是什么, 和 CLI 栈什么关系)](06-roam-overview.md)

- 未验证: 终端安装脚本 `https://pi.dev/roam/install.sh` 的实际内容与线上状态 —— 文档自己标了 "planned", 本章只引用 `docs/install.md` 对它的描述, 没有下载或执行。
- 未验证: 页面 (`src/web/`、各插件 `web.tsx`) 的运行效果, 没起浏览器; "Chrome 102 / Safari 26.2 / Firefox 147" 的浏览器下限只引自 README, 未实测 (`apps/roam/README.md:5-6`)。
- [推断] "roam 是 CLI 的并列产品而非上层封装" —— 依据: 包依赖图里 `apps/roam` 不依赖 `pi-agent-core` / `pi-coding-agent` / `pi-tui`, 且二者 agent 循环实现不同; 官方有没有"路线图上会合并"的说法没读到。
- [推断] `plugins/` 下 44 个子目录就是 44 个内置插件 —— 依据: `ls -d plugins/*/` 的计数加 `plugins/package.json` 的 `"*"` 通配; 未逐个核对每个目录都有 `plugin.json`。
- 未验证: Radius 一侧的实现 (账号、远程接入、机器登记) 不在本仓库, 本章只写 roam 侧对它的调用点。
- 与已有笔记的关系: `notes/overview.md` 曾把"roam 源码仓库位置"列为待查 (当时 `earendil-works/pi-roam` 返回 404), 现已确认在 monorepo 的 `apps/roam` (`apps/roam/package.json:2-10`); 笔记里"roam 与 Durable 的关系待核实"也已确认: roam 直接依赖并在 worker 里运行 Durable (`apps/roam/package.json:132-167`, `apps/roam/plugins/harness/runtime.ts:478-488`)。

## [07 生态与参考](07-ecosystem.md)

- [推断] "没有成熟的图片保留最近 N 张的现成包" —— 依据: `notes/image-prune.md` 2026-12-27 的搜索; 今天未重搜。
- [推断] dsh 复用 pi-ai 的细节 (`llm-pi-ai`) —— 依据: 笔记引用的包 README; 本次只重读了 dsh 主 README 的开头。
- 未验证: OpenClaw 脱离 pi agent core 的具体版本 / 日期; 其当前是否仍支持订阅 OAuth。
- 未验证: `pi.dev/packages` 数字与 npm 官方下载统计是否一致。
- 未验证: Earendil 接手 pi 的时间与细节 (笔记称搜索结果单一来源); 本章不使用该说法。
- 未验证: Discord 社区的活跃度与内容 (只确认 README 里有邀请链接)。
- 未验证: 参考书各章的具体行号引用在 v1.12.0 是否仍成立 (它们对应 v0.66.0 / v0.82.1)。
