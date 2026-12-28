# 06.2 harness 与 target API (agent 怎么拿到工具, API 设计稿怎么读, 怎么测试和开发)

> 对应源码: `earendil-works/pi@v1.12.0` (SHA 145f6b3) · 本章状态: 已读 `apps/roam/docs/{harness,target-api(目录与首尾),testing,developing}.md`, 对 `plugins/harness/` 与 `src/api/v1/testing/` 的入口文件核对; `target-api.md` 只读了 §1 与 §6/§9 的开头, 其余只用目录

## 作用

**结论先行**: 在 roam 里 "harness" 不是一个独立产品, 而是 **Durable 在 session worker 里的运行方式** (`names.md` 里的定义就是 "Durable in the session's worker") 加上 `plugins/harness` 这个插件: 后者把"当前 session 持有哪些 thing"翻译成 Durable 的 extension (工具、prompt 片段、hook), 并在持有关系变化时增删 [确认] (`apps/roam/docs/names.md:74-75`, `apps/roam/plugins/harness/agent-parts.ts:1-6`, `apps/roam/docs/harness.md:5-12`)。

- **一个 kind 想让 agent 用上自己, 只有两种方式** [确认] (`apps/roam/docs/harness.md:45-59`):
  - **acting (动手型)**: `thingTools(self, Kind, …)`。agent 对这类 thing 没有"持有"状态, 每个工具调用时才按 id 打开它, 由服务端在调用处判权限; 文档、session 默认值、workspace 种类都是这类。
  - **shaping (塑形型)**: `thingHarness(self, Kind, part)`。part 拿到 agent 持有的该 kind 的全部 thing, 决定 agent **是什么**: 它的工具列表、prompt、模型、工具在哪台机器上跑 (coding tools、machine、model provider)。
- **大多数工具藏在 code mode 后面**: 模型先 `api("<namespace>")` 查工具, 再写一段 JS 在 QuickJS 沙箱里调用; 只有 `direct: true` 的工具才每次请求都占 token [确认] (`apps/roam/docs/harness.md:549-571`, `apps/roam/docs/harness.md:710`)。
- **target API 是"设计稿", 不是"已实现的参考"**: `docs/target-api.md` 一份 10894 行、28 节, 开篇就说 "Everything here is to be built or changed", 没建的部分标 `(ERNDL-NNNN, planned)` [确认] (`apps/roam/docs/target-api.md:1-10`)。真正的导入面是 `@earendil-works/pi-roam/v1*` 这几个入口, 在 `package.json` 的 `exports` 里 [确认] (`apps/roam/package.json:14-77`, `apps/roam/docs/base.md:563-573`)。
- **测试 / 开发**: 测试没有假 server, 要 server 就起真的; 开发的最快循环是"在你自己 checkout 里跑一个 dev Pi, 让它里面的 agent 改它自己的代码, 插件改动 `apply` 秒级生效, base 改动 `restart`" [确认] (`apps/roam/docs/testing.md:1-10`, `apps/roam/docs/developing.md:1-12`)。

## 关键文件

| 文件:行号 | 职责 | 标注 |
|---|---|---|
| `apps/roam/docs/harness.md:1-60` | harness 总览: 谁在哪个 host、acting vs shaping | [确认] |
| `apps/roam/plugins/harness/runtime.ts:1-11` | 头注释: 一个 host 生命周期的对象, 为 session 运行 Durable; session 工作结束时关闭 | [确认] |
| `apps/roam/plugins/harness/runtime.ts:83`, `110` | `READY_MS = 10_000`; `harnessRuntime` 入口 | [确认] |
| `apps/roam/plugins/harness/runtime.ts:478-492` | `Harness.open(storage, …)`, `identity: { client: "pi-roam" }` | [确认] |
| `apps/roam/plugins/harness/thing-tools.ts:14-45` | `KindToolsDeclaration` / `thingTools` / `workspaceTools` | [确认] |
| `apps/roam/plugins/harness/thing-harness.ts:22-60` | `ThingHarness` / `KindPart` / `ThingHarnessParts` / `InterfaceHarnessParts` | [确认] |
| `apps/roam/plugins/harness/contract.worker.ts:102`, `127`, `150`, `234`, `315` | 五个 registry: `HarnessPlugins`、`HarnessSettings`、`HeldThings`、`SessionSettings`、`SessionHarness` | [确认] |
| `apps/roam/plugins/harness/agent-parts.ts:1-6` | 一个 Durable registry 按 holding 保持同步; 每次调 part 都按 kind 隔离 | [确认] |
| `apps/roam/plugins/harness/installs.ts:1-6` | 安装规则: 名字有唯一 owner, 输家不会顶替赢家 | [确认] |
| `apps/roam/plugins/harness/pair.ts:1-24` | "pair" (holding 里 `Workspace` 与 agent thing 的引用) 的转换; `LOADING_MS = 5000` | [确认] |
| `apps/roam/plugins/harness/settings.ts:1-8` | 把 `SessionSettings` 行写进每个 conversation 的 Durable agent | [确认] |
| `apps/roam/plugins/harness/codemode.ts:1-28` | Durable 的 `codemode` extension, 每个脚本一个 worker thread + 64 MiB QuickJS | [确认] |
| `apps/roam/plugins/harness/tool-allowlist.ts:1-6` | subagent 的工具白名单变成 Durable 的 tools filter | [确认] |
| `apps/roam/docs/target-api.md:57-101` | §1 "一页纸模型": thing / kind / interface / workspace / party / role / tick / reference / agent | [确认] |
| `apps/roam/src/api/v1/testing/test-server.ts:124`, `371-435`, `512` | `testPlugin`、`TestServerOptions`/`TestServer`、`testServer` | [确认] |
| `apps/roam/src/api/v1/testing/test-harness.ts:1-7`, `167` | `testHarness`: 测试进程里的 worker + faux 模型 | [确认] |
| `apps/roam/docs/testing.md:12-36`, `185-252`, `253-297` | 选哪种测试 / 各 helper 的"什么是真的" / 12 条规则 | [确认] |
| `apps/roam/docs/developing.md:14-135` | 一次性搭建 + 日常循环 | [确认] |

## 依赖

- **向内**: Durable (`Harness.open`、`defineExtension`、`hook`、`ToolTask`、code mode; `apps/roam/plugins/harness/runtime.ts:478-492`)、`pi-codemode` (QuickJS 沙箱, `apps/roam/plugins/harness/codemode.ts:1-5`)、`pi-ai` (模型与 `ClientIdentity`)、things 层 (`SessionAccess`、tick、`getThingWith`)。
- **向外**: 所有给 agent 提供工具的插件都 import `@earendil-works/pi-roam/v1/worker/harness` 这份**随各自一起打包的 contract 副本** (所以改它是 reload 不是 restart) [确认] (`apps/roam/docs/harness.md:25-35`, `apps/roam/docs/base.md:588-590`); 例如 `markdown-documents`、`tools`、`providers`、`environments`、`mcp`、`subagents`。
- **外部**: 模型 provider (经 pi-ai); 模型请求的 `User-Agent` 以 `pi-roam` 结尾, 但归因头沿用 pi 的 (`PI_ATTRIBUTION`), 让 OpenRouter 仍把请求算在 pi 这个 app 下 [确认] (`apps/roam/docs/harness.md:621-627`, `apps/roam/plugins/harness/runtime.ts:482-486`)。

## 结构与流程

### 1. 一个 kind 如何接入 agent

```mermaid
flowchart LR
  subgraph kind["某个 kind 插件的 worker.ts"]
    A["thingTools(self, Kind, ...) acting"]
    B["thingHarness(self, Kind, part) shaping"]
  end
  A --> KT["registry KindTools"]
  B --> TP["registry ThingHarnessParts"]
  HP["HarnessPlugins 始终安装的 extension"] --> AP
  KT --> AP["agent-parts.ts 按 holding 计算"]
  TP --> AP
  HT["HeldThings session 当前持有的 thing"] --> AP
  AP --> IN["installs.ts 一个 Durable registry"]
  IN --> DU["Durable Harness.open runtime.ts"]
  SS["SessionSettings 人和 agent 选的 model / location"] --> ST["settings.ts"]
  ST --> DU
  DU --> REQ["每次模型请求 prompt 片段 + 工具 + hook"]
```

- **持有关系**: sessions 插件在 worker 上发布 `HeldThings` (holding), harness 为每个"有 part 的 kind"持有每个被授予的 thing 的引用; 没有对 agent 开放 tick 的 thing 根本不会被持有 [确认] (`apps/roam/docs/harness.md:5-12`, `apps/roam/docs/harness.md:196-203`)。
- **part 是 `(things, objects) → HarnessPart` 的纯函数**: 只在持有列表、授权、函数本身或 session 对象变化时重算; 其它活的状态必须经 `again(againWhen(watchable, decides))`, 且 `decides` 的结果用 `===` 比较 [确认] (`apps/roam/docs/harness.md:697-705`, `apps/roam/docs/harness.md:232-240`)。part 可返回的字段 (`tools`、`prompt`、`hooks`、`tasks`、`effect`、`env`、`providers`、`ready` 等) 见 `apps/roam/docs/harness.md:216-230` [确认]。
- **隔离**: 一个 part 抛异常只让这个 kind 失去 part (并只报告一次), 其它 kind 不受影响 [确认] (`apps/roam/docs/harness.md:210-215`, `apps/roam/plugins/harness/agent-parts.ts:1-6`)。
- **pair 的容错**: 只要 `Workspace` 与 agent thing 的引用都 live 就给 part; 只是 `loading` (如 server 上的 reload) 时保留已装的最多 5 s (`LOADING_MS`), 不再调 part、不开新 effect; 任一被拒 / 失败 / 超时就立刻撤掉所有 part 与 kind 工具 [确认] (`apps/roam/docs/harness.md:244-252`, `apps/roam/plugins/harness/pair.ts:7-24`)。
- **就绪门**: 一次 resume 或 submit 最多等所有 part 的 `ready` 共 `READY_MS` = 10 s [确认] (`apps/roam/plugins/harness/runtime.ts:83`, `apps/roam/docs/harness.md:230`)。

### 2. 选 acting 还是 shaping

```mermaid
flowchart TD
  Q1{"agent 要持续 持有它吗?"}
  Q1 -- "否, 只在调用时对它做事" --> ACT["acting: thingTools / workspaceTools 每个工具调用时 getThingWith 按 id 打开"]
  Q1 -- "是, 它决定 agent 是什么" --> Q2{"改的是什么?"}
  Q2 -- "工具列表 / prompt / hook" --> SH["shaping: thingHarness(part)"]
  Q2 -- "模型 provider" --> SH
  Q2 -- "工具在哪台机器跑" --> SH2["shaping + part.env(location)"]
  ACT --> BOTH["也可以两者兼有: 如 coding tools 一个 extension, part 的工具在前"]
  SH --> BOTH
```

依据: acting 与 shaping 的划分与"两者兼有"的说明见 `apps/roam/docs/harness.md:45-59` [确认]; 依赖 thing 数据的文字 (计数、名字) 属于 shaping, acting kind 每次请求只带它的 namespace 一行, `instructions` 靠 `api(kind)` 按需取 [确认] (`apps/roam/docs/harness.md:56-59`)。

### 3. 一次 agent 工具调用的路径

```mermaid
sequenceDiagram
  participant M as "模型"
  participant CM as "code mode 沙箱 (QuickJS)"
  participant T as "工具 execute (worker facet)"
  participant S as "server 上的 thing"
  M->>CM: "一段脚本: tools.pi__x__y__read(...)"
  CM->>T: "把脚本里的调用桥接成工具调用"
  T->>S: "getThingWith(Kind, id, tick) 经 chord 调用"
  S-->>T: "按 agent 的 role 判 tick, 无权限则拒绝"
  T-->>CM: "answered(结构化结果)"
  CM-->>M: "脚本的输出和返回值"
```

- 沙箱: 每个脚本一个 worker thread、一个 64 MiB 的 QuickJS VM (`CODEMODE_HEAP_BYTES`), 超限只让该脚本失败, 没有 CPU 上限只有 `timeout_ms`, Stop 会结束线程; 沙箱在第一个脚本时才创建; 脚本靠"重放已完成调用的结果"在重启后幸存 [确认] (`apps/roam/plugins/harness/codemode.ts:20-28`, `apps/roam/docs/harness.md:556-571`)。
- 工具名: 一个 kind 的工具装在它的 agent 形式下, `.` 写 `__`、`-` 写 `_`, 例如 `pi__markdown_documents__document__edit`; 也可点写 `tools.pi.markdown_documents.document.edit(...)`; 同名工具先到先得, 不合规的名字被丢掉并报告一次 [确认] (`apps/roam/docs/harness.md:276-292`)。
- 工具声明的 `replay: "safe"` 表示读操作重启后可重放; 一次 `beforeTool` hook 可以放行、`{ block }` 或 `{ sleep: { signals, until } }` 暂停等人批准, 每次唤醒都会从头重跑**所有** `beforeTool` [确认] (`apps/roam/docs/harness.md:96`, `apps/roam/docs/harness.md:423-440`)。
- agent 以 "该 session 的 agents 这一方" (`agent:S`) 的身份行动, 是自己 session 的 Editor, 对上面传下来的东西最多 Participant [确认] (`apps/roam/docs/target-api.md:75-101`, `apps/roam/docs/pi-roam.md:37-41`)。

### 4. harness 里几个值得单列的机制

| 机制 | 事实 | 证据 |
|---|---|---|
| prompt 片段 | `{ key, render(input, ctx) }`, 每次请求前渲染; Durable 只发"变了的"部分, 所以文本只能随内容变; 内置片段: `senders` (每条用户消息开头有 sender 块)、`mentions`、`identity` (约 110 token, 让 agent 先读文档再猜 Pi Roam) | `apps/roam/docs/harness.md:381-405` [确认] |
| 始终安装的 extension | `self.contribute(HarnessPlugins, [defineExtension(...)])`; 约定里**不放工具**, 工具走"agent tools kind", 这样某个地方可以关掉它 | `apps/roam/docs/harness.md:441-447`, `apps/roam/docs/harness.md:448-455` [确认] |
| handoff | model-only 工具 `handoff({ text })`, 只在人要求交接时调用; 笔记 ≤ 100,000 字符; 工具轮结束后写一条 `pi.reset` entry 并在同一 run 里用笔记作首条消息继续 | `apps/roam/docs/harness.md:538-548` [确认] |
| 读文档 | `pi__docs__tools__list/read` 读 `pi:<topic>` 与各插件 README; 脚本的答案超过 40,000 字符会被截断, 所以大文档要按 `section` / `part` 取 | `apps/roam/docs/harness.md:572-592` [确认] |
| 读历史 | `pi.context` 的 `search` / `read` 让 agent 在 compaction 或 handoff 之后回查自己 conversation 的原文 | `apps/roam/docs/harness.md:593-612` [确认] |
| subagent 工具 | 主 agent 给子 agent 的白名单成为 Durable 的 tools filter; namespace 整体授予; `scope: "main"` 的工具永不授予; 空白名单 = 什么都没有 | `apps/roam/docs/harness.md:676-694`, `apps/roam/plugins/harness/tool-allowlist.ts:1-6` [确认] |
| 模型与机器 | worker 不拿 secret 的值, 登录只在内存里给模型请求做 auth; 模型定义按 revision 绑定, 配置变了就 `stale` 后重试一次 | `apps/roam/docs/harness.md:613-640` [确认] |
| 设置只走 A | 模型 / location 的选择不写进 Durable, 由 `settings.ts` 把 `SessionSettings` 应用到每个 conversation 的 agent, 从**下一次请求**起生效 | `apps/roam/plugins/harness/settings.ts:1-8`, `apps/roam/docs/harness.md:705` [确认] |

Durable 自身的几条会咬人的规则 (文档转述 Durable spec §12): 提交里不要 await 慢事; 事务里先读完所有表行再写; 只有 harness 往忙碌 conversation 追加; 一个 signal key 只等一次; after-run 的 follow-up 循环要自己限界; `cancel` 与 abort handler 可能被调多次要幂等 [确认] (`apps/roam/docs/harness.md:804-816`)。

### 5. target API: 怎么读这份设计稿

```mermaid
flowchart LR
  subgraph model["模型"]
    S1["§1 一页纸模型"]
    S2["§2 插件: 文件 facet import"]
    S3["§3 thing"]
    S11["§11 role"]
  end
  subgraph kinds["kind 的三个面"]
    S4["§4 server 面 thingServer"]
    S5["§5 页面面 thingPage"]
    S6["§6 agent 面 thingTools / thingHarness"]
    S7["§7 interface"]
  end
  subgraph places["地方与会话"]
    S8["§8 workspace"]
    S9["§9 session 与 agent thing"]
    S10["§10 人 组 邀请"]
  end
  subgraph ui["页面与 app"]
    S14["§14 列表"]
    S20["§20 写一个 app"]
    S21["§21 view app route"]
  end
  subgraph ops["数据与配置"]
    S22["§22 删除"]
    S23["§23 数据"]
    S28["§28 配置文件"]
  end
  S1 --> S3 --> S4
  S3 --> S5
  S3 --> S6
  S8 --> S9
  S11 --> S9
```

- **它的角色**: 官方 README 把它列为 "the decided design, by section; `(ERNDL-…, planned)` marks the unbuilt", 并规定"只按节读, 不要整篇读"; 一个改动若改变目标, 就在决定当时写进 `target-api.md` 并把没建的部分标 planned, 建它的代码负责去掉标记 [确认] (`apps/roam/docs/README.md:22-24`, `apps/roam/docs/README.md:196`, `apps/roam/docs/process.md:30-33`)。全文里带 "planned" 的行有 23 行 [确认] (grep 计数, 本次读取)。
- **节与任务的对应**: 做"一个 kind"读 §3 §4 §24, 加页面读 §5 §14, 做 agent 工具读 §6 (+ code mode), 做 session 读 §9, 做 app 读 §20 §21, 改存储读 §4 "Older holders" 与 §23 [确认] (`apps/roam/docs/README.md:34-62`, `apps/roam/docs/README.md:79-111`)。
- **同一份文档里的"规则一"**: 角色决定能不能进, tick 来自 rung (Viewer < Participant < Editor < Admin), 所有变更都经 reference 或 workspace, 因此页面、app UI、agent 工具走同一套检查 [确认] (`apps/roam/docs/target-api.md:78-101`)。

### 6. 测试: 先选最便宜、能证明规则的那种

```mermaid
flowchart TD
  R["要证明一条规则"] --> P{"不需要页面也不需要 server?"}
  P -- "是" --> T1["Pure: 直接调函数"]
  P -- "否" --> V{"是权限 存储 列表?"}
  V -- "是" --> T2["Server: kindServer / testPlugin / testServer"]
  V -- "否" --> G{"是 agent 工具的回答 或模型会读到的文字?"}
  G -- "是" --> T3["Agent: testHarness + faux 模型"]
  G -- "否" --> C{"一个人在一个页面上 一个组件的行为?"}
  C -- "是" --> T4["Component: componentPage 真 Chromium + 真 server"]
  C -- "否" --> T5["Full page: openPage 整个 app 像人一样加载"]
```

- 五种测试的单例 CPU 成本 (文档实测, 2026-12): Pure ≈ 0.6 (启动 Node) , Server 0.15–0.7, Agent 0.6, Component 1.5, Full page 4–6 CPU 秒 [确认] (`apps/roam/docs/testing.md:14-22`)。"一条规则一个测试, 用能证明它的最便宜的一种" [确认] (`apps/roam/docs/testing.md:36`)。
- **没有假 server**: server 测试用真数据库, `testServer` 是测试进程里的一整个 Pi (真 worker 进程、`apply`、`restart`、客户端); `testHarness` 把**一个** session 的 worker 作为 host 放在测试进程里, 与测试 server 的 host 用内存链路相连, 服务端一切为真, 只有 session 设置和模型是 fixture [确认] (`apps/roam/docs/testing.md:5-7`, `apps/roam/docs/testing.md:199-205`, `apps/roam/src/api/v1/testing/test-harness.ts:1-7`)。
- **faux 模型**: 测试用的模型 provider 是仓库里的一个小插件 (`src/api/v1/testing/faux-model-provider/`), 测试用 `respond` 编排它的回答、用 `results` / `sections` 读 agent 的请求与"模型实际收到的 prompt 片段" [确认] (`apps/roam/docs/testing.md:199-205`; 目录列表见 `apps/roam/src/api/v1/testing/test-harness.ts:101-166`)。
- **跑法**: `npm test -- <files>` 是唯一方式 (不要 `node --test <file>`); `scripts/test.ts` 按 `test/timings.json` 把每个文件放进各自的进程, 最长的先跑; 完整套件只在 GitHub 上跑 (每次 push main, 约 32 台机器 5–6 分钟), 本机只跑你改动相关的文件 [确认] (`apps/roam/docs/testing.md:90-111`, `apps/roam/docs/testing.md:132-143`, `apps/roam/docs/testing.md:175-178`, `apps/roam/scripts/test.ts:1-10`)。
- **12 条规则里最有代表性的**: 等效果、不等时间 (不设 deadline, 单个 case 的 2 分钟是唯一的保险); 每个 object 要测"该拒的人拒掉"; 每个正在使用的 facet 都要测 reload; 每个命名查询有 plan 测试; 缓存只能是以 owner 为 key 的 `WeakMap` 并断言能被回收; 套件要在 `--serial` 和两路并行下都过; **变异检查** —— 故意破坏一条规则看测试是否失败 [确认] (`apps/roam/docs/testing.md:253-297`)。
- **Hot swap 探针**: `hotSwapProbe` 把你的插件在打开的页面、server、worker 下至少 `apply` 两次, 回收垃圾后报告什么还被留着及其路径; 标准是"每个 host 上最多存活当前与上一份代码" [确认] (`apps/roam/docs/testing.md:488-509`, `apps/roam/src/api/v1/testing.ts:14`)。

### 7. 开发: 在 Pi 里开发 Pi

```mermaid
flowchart TD
  S["在自己的 checkout 里起 dev Pi bin.ts start --pi dev (带 supervisor)"] --> P["建一个 Project 指向这个 checkout 它的 session 就用 coding tools 改这份代码"]
  P --> E["让 agent 改文件"]
  E --> K{"改的是?"}
  K -- "插件文件" --> A["apply: server / worker / 页面热重载 在跑的调用用旧代码跑完, 表保留 新代码失败则保留旧代码"]
  K -- "base: src 或 Chord" --> RN["apply 只会说 restart needed"]
  RN --> CK["先 npm run check, 再让 start-check 判断 checkout 能不能起"]
  CK --> RS["restart: 页面重连, worker 经 Durable 续跑"]
  A --> CM["小提交 (按显式路径)"]
  RS --> CM
```

- **搭建一次**: Node 26.15.1+、仓库 checkout、`npm ci --ignore-scripts`、`hydrate:model-data`、`build`、再用 cargo 构建 pi-env 守护进程; 之后 `start --pi dev` 在后台起一个有 supervisor 的 dev Pi [确认] (`apps/roam/docs/developing.md:14-35`)。
- **两种坐法**: **Inside** (session 在被改的那个 dev Pi 里, 回路最快, 但 base 改坏了会连带干掉要修它的 session) 与 **Beside** (另一个稳定 Pi 里的 session 用 checkout 的命令驱动 dev Pi, base 改坏了也还能读日志修) —— 改 base 用 Beside [确认] (`apps/roam/docs/developing.md:137-147`)。
- **agent 的 restart 要走工具**: `pi__control__plugins__restart` 在重启后会等自己 worker 的结束、再在下一个 worker 里答 `{ restarted: true }`; 而在 agent 自己 shell 里 `pi-roam restart` 会被一起杀掉 [确认] (`apps/roam/docs/developing.md:105-128`)。
- **base 改坏的急救**: supervisor 在"从没 serve 过"时直接放弃, 在"曾 serve 过"后按 1/2/4/8/16 s 重试再放弃, 崩溃则 1 s 起翻倍到 30 s; 手段是读日志、`git diff` 找出哪处改坏、用 `git restore -- <那几个文件>` 或 `git revert`, 然后 `stop` + `start` [确认] (`apps/roam/docs/developing.md:149-186`)。agent 不得 `git stash` / `reset --hard` / `add -A` [确认] (`apps/roam/docs/process.md:146-148`)。
- **提交规矩**: 插件 / 页面改动在 apply 干净、页面看着对、测试过之后提交; base 改动要 dev Pi 在它之上重启干净后才提交, 且"从不 push 没跑过的 base 改动"; 共享一个 checkout 的 session 只提交自己的文件 [确认] (`apps/roam/docs/developing.md:188-205`)。

## 取舍与坑

- **harness 的状态机会"静默地"拒绝你**: pair 不 live、part 抛异常、工具名不合规、名字被别的 extension 占着, 结果都是"工具没出现", 只在日志里报告一次; 排查时先看 `plugins/harness/reports.ts` 对应的报告, 而不是怀疑模型 [确认] (`apps/roam/docs/harness.md:210-215`, `apps/roam/docs/harness.md:276-292`)。
- **直接工具很贵**: `direct: true` 的工具每次请求都进上下文, 只给模型一直要调的; 其它藏在 code mode 后面, 所以"描述的第一句必须能独立成句" (大 namespace 与搜索结果只显示第一句) [确认] (`apps/roam/docs/harness.md:561-562`, `apps/roam/docs/harness.md:710-711`)。
- **睡眠的 session 占一个进程**: 一个 sleep 会让 worker 一直活到到点 [确认] (`apps/roam/docs/harness.md:713`)。
- **target-api 的"未建"标记很少** (23 行) 且分布在 10894 行里, 读它容易把"设计"当"现状"; 官方的约定是以 `docs/*.md` 里的区域指南 + 代码为准, target-api 只在区域指南没覆盖时查 [确认] (`apps/roam/docs/README.md:31-32`, `apps/roam/docs/README.md:196`)。
- **文档引用不带行号**是他们自己的规则 (行号每个 commit 都会动), 所以本书所有行号只对 SHA 145f6b3 有效 [确认] (`apps/roam/docs/process.md:50-52`)。
- **测试成本**: 一个 Full page 测试比 Pure 贵 7–10 倍, 官方明确要求"文件头写明为什么非得是这一种" [确认] (`apps/roam/docs/testing.md:24`, `apps/roam/docs/testing.md:33-34`)。

## 未验证与推断

- 未验证: 所有测试命令、`apply` / `restart` 的实际行为都**没有运行** (本机内存紧, 也不应装 Node 26 与构建), 以上全部来自文档与源码阅读。
- 未验证: `plugins/harness/agent-parts.ts` (990 行) 与 `installs.ts` 的内部算法只读了头注释, "按 holding 计算 → 装进一个 Durable registry"的数据流图是依据 `harness.md` 的"What runs where"与这些头注释画的 [推断]。
- [推断] 图 1 中 `HarnessPlugins` 与 `KindTools` / `ThingHarnessParts` 汇入 `agent-parts.ts` 的箭头, 是按各 registry 的声明位置 (`apps/roam/plugins/harness/contract.worker.ts:102`, `apps/roam/plugins/harness/thing-tools.ts:32`, `apps/roam/plugins/harness/thing-harness.ts:35`) 与头注释推出的, 没逐个跟 `compose.ts` / `installs.ts` 的消费代码。
- 未验证: code mode 沙箱的"重放"语义在 Durable / pi-codemode 里的实现 (`packages/codemode`, `packages/durable/src/codemode`) 本章没读, 只转述 `apps/roam/docs/harness.md:556-571`。
- 未验证: target-api 28 节里除 §1、§6、§9 开头之外的内容。"设计稿 vs 现状"的差异只用 "planned" 计数与文档自述佐证, 没有逐节对照代码。
- 未验证: `testHarness` 在 `faux-model-provider` 里的具体编排 API (`respond` 的 `FauxResponseStep` 形状), 只读到 `test-harness.ts` 的头注释与 import。
- 与已有笔记: `notes/pi-packages.md` 说 Roam 栈里 durable "依赖 chord, ai, codemode, schema, telemetry"; 源码 `packages/durable/package.json:185-191` 还依赖 `@earendil-works/pi-images` (0.1.1), 笔记漏了这一项 (以源码为准)。
- 想请 lead 决定: 第 02 章讲的 CLI 栈 extension 钩子 与本章 harness 的 part / hook 是两套机制, 是否在 02 章或 07 章加一个对照表? 本章 §结构-1 只做了 roam 侧的说明。
