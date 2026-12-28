# 06.4 Chord / Durable / Env / Codemode

> 对应源码: `earendil-works/pi@v1.12.0` (145f6b3) · 本章状态: 已读四个包的 `package.json`、`README.md` 与 `src/` 入口; `chord` 另读 `docs/design.md` 的目标/概念/facet/reload 章、`docs/layer-1.md`、`docs/plugin-authoring.md`、`src/node/plugins/README.md`; `durable` 另读 `docs/spec.md` 的术语段; `env` 另读 `docs/agent.md`、`docs/protocol.md` 开头。**没有读**: `chord/docs/` 里的 `slice-*.md`(按 brief 只读总览类)、`decisions.md`(6241 行)、`design.md` 其余章节(5539 行)、Rust daemon 源码、各包测试。

**这章回答的问题**: Roam 底下的四个自有包各解决什么问题、核心抽象是什么、彼此怎么依赖、Roam 具体在哪里用它们。

**结论先行**:

| 包 | 一句话 | Roam 里的位置 |
|---|---|---|
| `@earendil-works/chord` | 跨进程的"对象运行时": 契约(contract)+ 对象 + 引用 + 文档/store + 带热重载的插件 | Roam 的**骨架**: server、每个 session worker、浏览器页面都是 Chord host; 插件机制、things 层、Apply 都建在它上面 |
| `@earendil-works/pi-durable` | 持久化的 agent harness: 对话、模型 turn、工具调用先提交到存储再展示, 进程死了可续跑 | 每个 session worker 里的 agent 运行时 (`Harness.open`) |
| `@earendil-works/pi-env` | 远程执行环境: Rust daemon + TS 客户端 `RemoteExecutionEnv` | agent 的"手": 让 Durable 的 read/write/edit/bash 落在另一台机器(SSH / Radius)上 |
| `@earendil-works/pi-codemode` | QuickJS(wasm)沙箱, 脚本唯一能力是调用注入的 tools | agent 的 `codemode` 工具: 模型写 JS 编排多个工具, 中间结果不进上下文 |

依赖是一条链: `codemode`(无 pi 依赖)← `durable` ← `env`, `chord` 同时被 `durable` 和 `env` 依赖 [确认]。`apps/roam` 把四个都直接依赖 `apps/roam/package.json:139-152`。

## 作用

四个包拆开的原因, 从各自 README 开头就能读出来:

- **Chord** 要解决"app 本身要在运行中被插件改写(owner 或 agent 编辑插件 → Apply)而不重启"。目标列表第 1 条就是 "Reload without restarts" [确认] `packages/chord/docs/design.md:22-24`; README 把它概括成 "objects that live in several processes … and keep running while their plugins are reloaded" [确认] `packages/chord/README.md:3`。
- **Durable** 要解决"agent 跑一半进程挂了怎么办": 对话、模型 turn、工具调用、你自己的状态"在任何东西展示前先提交到存储", 重开存储就从中断处继续; 死在某次模型请求中的算一次失败重试, 所以反复把进程杀死的请求最终会终止 [确认] `packages/durable/README.md:5`。
- **Env** 要解决"agent 的工具跑在别的机器上, 但 Durable worker、存储和凭据留在本地": 一个远端小 daemon + 一个实现 Durable `ExecutionEnv` 的客户端 [确认] `packages/env/README.md:3-10`。
- **Codemode** 要解决"嵌套工具调用不进 LLM 上下文, 只有脚本输出和返回值进": QuickJS-wasm 里跑模型写的 JS, 唯一能力是调用注入的工具 [确认] `packages/codemode/README.md:3`。

它们在整体里的分工(总图见 [06 总览](06-roam-overview.md), 每 session 一个 worker 见 [06.1](06-1-roam-sessions-process.md), harness 插件见 [06.2](06-2-roam-harness.md), 插件体系见 [06.3](06-3-roam-plugins.md)): Chord 提供"宿主与对象"这层公共物理; Durable 在 worker 宿主里跑 agent; Env 和 Codemode 是 Durable 往外伸的两条臂(一条伸向别的机器, 一条伸向沙箱)。

## 关键文件

| 文件:行号 | 职责 | 标注 |
|---|---|---|
| `packages/chord/README.md:3-10` | Chord 的六个核心概念: object type(契约)、facet、reference、documents/derives/jobs、principal、reload | [确认] |
| `packages/chord/README.md:14-39` | 各入口(`/plugins`、`/http`、`/sqlite`、`/react`、`/web`…)与运行环境表 | [确认] |
| `packages/chord/docs/design.md:46-80` | 概念表(host、link、facet、object、reference、document、registry、revision…) | [确认] |
| `packages/chord/docs/design.md:3484-3511` | facet: 只声明、不激活; 跨插件只共享 object type 与 registry | [确认] |
| `packages/chord/docs/design.md:3740-3775` | 重载: load → staging → commit → after, 一次整体提交 | [确认] |
| `packages/chord/src/host/facet.ts:114` | `defineFacet`: 只是 `{ setup }` | [确认] |
| `packages/chord/src/node/plugins/discover.ts:865-887` | 按文件名发现 facet | [确认] |
| `apps/roam/src/server.ts:477`、`apps/roam/src/worker.ts:218` | server 与 session worker 各自 `createHost<PiRoamPrincipal>` | [确认] |
| `packages/durable/README.md:92-113` | Harness / Conversation / Entry / Commit / Document / Task / Submission / Extension / Registry / Agent | [确认] |
| `packages/durable/README.md:115-138` | 持久化与续跑: `resume()`、`requestId` 去重、`readOnly` | [确认] |
| `packages/durable/src/harness/harness.ts:218` | `HarnessImpl` | [确认] |
| `packages/durable/src/harness/registry.ts:119` | `createRegistry()`: 扩展注册表 | [确认] |
| `packages/durable/src/env/index.ts:458` | `ExecutionEnv extends FileSystem, Shell` | [确认] |
| `packages/durable/src/codemode/codemode.ts:276` | `createCodemodeExtension` | [确认] |
| `packages/env/src/remote-env.ts:352` | `RemoteExecutionEnv implements ExecutionEnv` | [确认] |
| `packages/env/src/connection.ts:282` | `Connection`: 起 daemon 的命令或自带 transport | [确认] |
| `packages/env/src/ssh.ts:709`、`:487` | `sshConnection`(懒连接)、`localDaemon()` | [确认] |
| `packages/env/docs/protocol.md:1-30` | 线协议: stdin/stdout 帧, 首行 `PI-ENV <token>` 同步 | [确认] |
| `packages/codemode/README.md:47-56` | 脚本里可用的全部名字: `tools`、`ALL_TOOLS`、`text`、`image`、`exit`、`store`、`load` | [确认] |
| `packages/codemode/src/runtime/host.ts:84`、`packages/codemode/src/runtime/execution.ts:476`、`packages/codemode/src/runtime/inline.ts:122`、`packages/codemode/src/runtime/remote.ts:273` | 三种 sandbox 与公共基类 | [确认] |
| `apps/roam/plugins/harness/runtime.ts:445-495` | Roam 打开 Harness: registry、codemode、`StoreStorage`、env 解析 | [确认] |
| `apps/roam/plugins/harness/codemode.ts:20-53` | Roam 的 worker 沙箱(64 MiB 堆)与 `sessionCodemode` | [确认] |

## 依赖

### 包关系图

```mermaid
flowchart TB
  subgraph base["基础"]
    SCH["pi-schema"]
    TEL["pi-telemetry"]
    AI["pi-ai"]
    IMG["pi-images"]
    MCP["pi-mcp"]
  end
  CHORD["chord"]
  CM["pi-codemode"]
  DUR["pi-durable"]
  ENV["pi-env"]
  ROAM["apps/roam"]
  CODING["coding-agent (CLI 栈)"]
  QJS["quickjs-wasi"]
  CHORD --> SCH
  CHORD --> TEL
  CM --> QJS
  DUR --> CHORD
  DUR --> AI
  DUR --> CM
  DUR --> IMG
  DUR --> SCH
  DUR --> TEL
  ENV --> CHORD
  ENV --> DUR
  ROAM --> CHORD
  ROAM --> DUR
  ROAM --> ENV
  ROAM --> CM
  ROAM --> AI
  ROAM --> MCP
  ROAM --> IMG
  CODING --> CM
```

证据(均 [确认]): `chord` 只依赖 `pi-schema`、`pi-telemetry` `packages/chord/package.json:163-164`; `pi-durable` 依赖 `chord`、`pi-ai`、`pi-codemode`、`pi-images`、`pi-schema`、`pi-telemetry` `packages/durable/package.json:186-191`; `pi-env` 只依赖 `chord` 与 `pi-durable` `packages/env/package.json:49-50`; `pi-codemode` 唯一运行时依赖是 `quickjs-wasi` `packages/codemode/package.json:80`; `apps/roam` 直接依赖上述四者及 `pi-ai`、`pi-mcp`、`pi-images` `apps/roam/package.json:139-152`。

两个值得注意的边:

- **`coding-agent`(CLI 栈)只复用了 `codemode`**, 没有依赖 `chord`/`durable`/`env`: 其 `package.json:46` 声明 `@earendil-works/pi-codemode`, 其 `build:binary` 还把 `src/extensions/codemode/worker.ts` 单独打进二进制 [确认] `packages/coding-agent/package.json:35`、`packages/coding-agent/package.json:46`。所以第 1 章说的"两条栈"在 codemode 处有交叉。
- **`durable` 通过子路径导出对外暴露 env 与 codemode**: `./env`、`./env/node`、`./codemode`、`./tools`、`./storage/*` 等 `packages/durable/package.json:15-21`(导出表头部) [确认]。Env 包因此既实现 Durable 的接口, 又反过来依赖 Durable 的类型。

### 运行时分层(Roam 视角)

```mermaid
flowchart LR
  subgraph srv["server 进程 (Chord host)"]
    PL["plugins: Chord plugins 组件"]
    TH["things 层"]
  end
  subgraph wk["session worker 进程 (Chord host)"]
    H["Durable Harness"]
    CMS["Codemode sandbox: worker thread"]
  end
  subgraph pg["浏览器页面 (Chord web host)"]
    UI["web.tsx facets"]
  end
  subgraph rm["远端机器"]
    D["pi-env daemon (Rust)"]
  end
  srv <-->|"Chord link"| wk
  srv <-->|"Chord link"| pg
  H -->|"RemoteExecutionEnv"| D
  H --> CMS
```

- server 与 worker 各自 `createHost<PiRoamPrincipal>(...)` `apps/roam/src/server.ts:477`、`apps/roam/src/worker.ts:218` [确认]。worker 的引导注释写明: 它是 "the process a runner forks", 先拿 session 的锁(Chord `processLock`)再开该 session 的 store `apps/roam/src/worker.ts:1-4` [确认]。
- worker 里打开 Durable: `Harness.open(storage, {...})` `apps/roam/plugins/harness/runtime.ts:479`; 这在 harness 插件的 worker 侧运行时里 [确认]。"一个 session worker 里恰好一个 Harness" 是 [推断](依据: `open(runtime: WorkerRuntime, ...)` 针对 worker 打开一次 `apps/roam/plugins/harness/runtime.ts:440`, 未逐条核对重入情形)。

## 结构与流程

### Chord: 宿主、契约、对象与插件

**核心抽象**(均 [确认], `packages/chord/README.md:3-10`、`packages/chord/docs/design.md:46-80`):

- **object type = contract**: 名字 + params(选实例)+ 宿主 + 成员(state 与 method)+ version。契约是用 JSON Schema 描述的运行时值 `packages/chord/docs/layer-1.md:31-49`; `remote` 契约有 variants(按 principal 的视图), `local` 只有一个扁平 `members` `packages/chord/docs/layer-1.md:51-53`。
- **facet** = 一个插件对一类宿主的声明: 它服务哪些类型、对 registry 贡献什么; "A factory only declares; Chord activates" `packages/chord/README.md:6`。facet 里只能 `host.serve`、`self.contribute` 等声明, 不开 native、不建 document、不起 routine/job; 持久状态与常驻行为都放在一个 `local` store 对象里 `packages/chord/docs/design.md:3500-3507`。
- **reference**: 拿到的永远是引用而不是对象; 引用 live 且 hydrated, 本地和跨链路用法一致, 并让对象保活 `packages/chord/README.md:7`。
- **documents / derives / jobs**: documents 是对象拥有的命名 JSON 值, 在事务里写、存进 Chord 的 store; jobs 是比发起调用活得更久的拥有型工作 `packages/chord/README.md:8`。
- **principal**: 每个调用都有 principal, 对象按 principal key 保存 `packages/chord/README.md:9`。Roam 的 principal 类型是 `PiRoamPrincipal` `apps/roam/src/server.ts:477`。
- **registry**: owner 的扩展点, "one contribution per contributor, composed by the owner" `packages/chord/docs/design.md:3517`(概念表 `packages/chord/docs/design.md:74`)。Roam 的所有 UI 扩展点(见 [06.3](06-3-roam-plugins.md))都是这个机制的实例。

```mermaid
flowchart TB
  subgraph plug["插件文件夹"]
    F1["server.ts facet"]
    F2["worker.ts facet"]
    F3["web.tsx facet"]
  end
  F1 -->|"host.serve / self.contribute"| HS["server host"]
  F2 --> HW["worker host"]
  F3 --> HP["page host"]
  HS --- OB["objects (contract 的实例)"]
  OB -->|"get() 得到 reference"| REF["live reference"]
  REF -->|"跨 link 同样用法"| HW
  HS --> REG["registries: 贡献的组合"]
  OB --> DOC["documents 存入 store"]
```

**包的入口分层**: `@earendil-works/chord` 本体放契约、host/facet、documents、derives 等; 其余按运行环境拆成子路径 —— `/plugins`(发现、esbuild 构建、watcher、rollout; 仅 Node)、`/plugins/runtime`(不依赖 esbuild 的加载器, worker 用)、`/http`、`/surfaces`、`/web`、`/react`、`/tui`、`/sqlite`(+`/node`、`/cloudflare`)、`/sync`(实验) `packages/chord/README.md:16-39` [确认]。`esbuild`、`ws`、`react` 是可选 peer, 只在对应子路径里用 `packages/chord/README.md:41` [确认]; `package.json` 的 peer 声明与之一致(`esbuild`、`react`、`ws`)。Roam 的 worker 正好用 `/plugins/runtime` 与 `/workers`(`processLock`、`crossed`) `apps/roam/src/worker.ts:19-26` [确认]。

**插件加载与发现**(Roam 的 06.3 所用): `createPlugins({ roots, base, api, kinds })` 对每个 root 做 discovery, 每个 facet 用 esbuild 构建成脚本并在 Node 里求值, 按插件加载/重载, 监视文件, 分步 rollout `packages/chord/src/node/plugins/README.md:1-12`、`apps/roam/src/server.ts:573`。插件名是其文件夹相对 root 的路径(`notes`、`acme-suite/polls`) `packages/chord/docs/plugin-authoring.md:41-43` [确认]; 之后 Roam 又在 Chord 名字之上加了自己的 manifest 名(`pi.markdown-documents` 之类), 两者是不同层的名字, 见 `apps/roam/docs/things.md:271-272` 对 `PluginName` 与 `PluginPath` 的区分 [确认]。

**热重载**(Chord 设计 §21): 对一个宿主, `host.reload(facets, ctx)` 接收**完整的新插件集**, 分四步 —— load(新 bundle 到位, 构建/求值失败的保留旧 facet)→ staging(新 setup 写入暂存表, 对受影响对象用"记录型 self"试跑新 factory, 不激活)→ commit(一次批量原子切换, 一次 publication)→ after(每个对象各自的结局: restarted / ended / retried / parked)`packages/chord/docs/design.md:3742-3775` [确认]。**新代码失败则旧代码保留并列入 `failed`** `packages/chord/docs/design.md:3750` [确认]。这就是 Roam "Apply 后插件出错只被剔除上报"的底层原因(对照 [06.3](06-3-roam-plugins.md))。

```mermaid
sequenceDiagram
  participant Ed as "编辑/Apply"
  participant Pl as "Chord plugins"
  participant Host as "host.reload"
  participant Obj as "受影响对象"
  Ed->>Pl: "改了某插件文件"
  Pl->>Pl: "discovery + esbuild 构建"
  Pl->>Host: "reload(完整新插件集)"
  Host->>Host: "1 load 新 bundle"
  Host->>Host: "2 staging: 新 setup 与记录型 self 试跑"
  Host->>Host: "3 commit: 一次原子切换"
  Host->>Obj: "4 after: restarted / ended / retried / parked"
  Host-->>Pl: "ReloadReport (plugins, failed, objects)"
```

**已知的设计文档状态**: `layer-2.md` 开头标注为 "superseded" —— 按它写的 L2 代码已被丢弃, 改成纵向切片(`slices.md`), 只有"Decided while specifying"一节与 `src/watch.ts` 仍有效 `packages/chord/docs/layer-2.md:3-6` [确认]。读 Chord 文档时不要把 layer-N 当现行实现。

### Durable: 持久化的 agent harness

**核心抽象**(`packages/durable/README.md:92-113`, 均 [确认]):

- **Harness** = 一份打开的存储 + 在其上跑 agent 的机制; "all changes go through one line of atomic commits, and nothing is shown before its commit is stored"。
- **Conversation**(一份 transcript, 可 fork)、**Entry**(不可变记录: `pi.user`、`pi.assistant`、`pi.tool-result`、`pi.system`、`pi.reset`…, 模型只看最近一次 reset 之后的)、**Commit**(原子写: 追加 entry、改 document、建 task, 全成或全不成)。
- **Document**: 与 transcript 并存的类型化 JSON 状态, 内置的有 `pi.agent`、`pi.provider`、`pi.live`、`pi.inbox`、`pi.usage`。
- **Task**: 每步存 checkpoint 的持久状态机; 回答本身由内置 task 执行 —— `pi.generation` 调模型并拥有各个 `pi.tool` task, 等它们完成再交给下一个 generation。
- **Extension / Registry / Agent**: 工具、system prompt 段、hooks、wraps、tasks 打包成命名扩展, 装进进程自己持有的 registry; 对话只存扩展**名字**, 每次使用时对着 registry 解析 `packages/durable/README.md:273-292`。

README 给的一次回答的 entry/task 形态(`packages/durable/README.md:109-113` [确认]):

```mermaid
flowchart TB
  S["submit(input)"] --> U["pi.user"]
  U --> G1["pi.generation"]
  G1 --> SYS["pi.system (仅当 prompt 或 tools 变了)"]
  G1 --> A1["pi.assistant (含 tool calls)"]
  A1 --> T["pi.tool x n (由 generation 拥有)"]
  T --> TR["pi.tool-result x n"]
  TR --> G2["pi.generation"]
  G2 --> A2["pi.assistant (最终答案)"]
  A2 --> DONE["submission done"]
```

**崩溃与续跑**: 用 SQLite 或 JSONL 存储跨重启保存; `harness.resume()` 启动任务调度器继续上次未完的 run; 以同一 `requestId` 重复 `submit` 返回已有 submission 而不是重复提交; 只读观察者用 `readOnly: true` 打开, 此时 open 不做任何恢复、任何写入都 reject `ReadOnlySession` `packages/durable/README.md:115-138` [确认]。**task 的睡眠不占进程**: phase 以"睡着"结束, 睡眠被存储, 到点才在 checkpoint 处续跑; "没有 phase 中途睡眠" `packages/durable/README.md:140-162` [确认]。工具也能"park"(等 CI webhook、等人批准): 返回 park 后调用不占进程, 被唤醒后用同样参数重跑 `execute()` `packages/durable/README.md:398-400` [确认]。

**存储后端**: Memory、IndexedDB、SQLite(WAL + `synchronous = NORMAL`: 进程崩溃不丢已提交, 断电可能丢最新一个)、JSONL(追加文件, 全历史驻内存, README 建议长跑 agent 用 SQLite)、Cloudflare Durable Object `packages/durable/README.md:1064-1070` [确认]; 另有 `./storage/store` 导出 `packages/durable/package.json:15-21`(导出表) 与实现 `StoreStorage` `packages/durable/src/storage/store/storage.ts:94`, 让 Durable 直接跑在 Chord 的 store 上 [确认]。

**Roam 怎么用它**(`apps/roam/plugins/harness/runtime.ts`, 均 [确认]):

1. `createRegistry()` 建扩展注册表 `apps/roam/plugins/harness/runtime.ts:445`; code mode 作为"第一个安装的扩展" `:449` (`sessionCodemode`, `apps/roam/plugins/harness/codemode.ts:38`)。
2. 存储不是 SQLite 文件而是 Chord 的 store: `StoreStorage.open(runtime.store, STORAGE_OWNER, context)` `:474`。这说明 Roam 把 Durable 的 transcript/task 状态放进每个 session worker 的 Chord store, 与插件自己的表同库。*"同库"是 [推断]*(依据: 同一个 `runtime.store`, 未读到其他插件是否共用该实例)。
3. `Harness.open(storage, { models, identity: { client: "pi-roam" }, registry, settings, env, conversationCreated, onWake, … })` `:479-499`: 模型来自 session 的 provider 登录; 对话"现在在哪里工作"由 `env` 回调按 conversation 动态解析, "a move applies from its next request or tool call" `:495`。
4. 所有经 harness 的模型请求的 `User-Agent` 以 `pi-roam` 结尾, 注释说明是有意沿用 pi 的归因 `:483-486`。

### Env: 让工具跑到别的机器上

**核心抽象**(`packages/env/README.md:3-10`, [确认]):

- `pi-env`(`daemon/`, Rust)跑在远端, 在 stdin/stdout 上说**分帧协议**, 执行文件操作与命令; 协议文档 `docs/protocol.md`。
- `RemoteExecutionEnv` 是 Durable `ExecutionEnv` 的实现, 通过 `Connection` 与 daemon 通信; 文档声明其结果与"在远端跑的 `NodeExecutionEnv`"一致, 只有错误消息措辞可能不同(`docs/semantics.md`)。

```mermaid
sequenceDiagram
  participant T as "Durable 工具 (read/write/edit/bash)"
  participant E as "RemoteExecutionEnv"
  participant C as "Connection"
  participant S as "ssh (BatchMode, 严格 host key)"
  participant D as "pi-env daemon (远端)"
  T->>E: "env.exec / readFile / writeFile ..."
  E->>C: "请求帧"
  C->>S: "首次: 检测远端系统, 部署 daemon (按 SHA-256 命名并校验)"
  S->>D: "pi-env serve --token HEX"
  D-->>C: "PI-ENV HEX 同步行, 之后只有帧"
  C->>D: "frame: u32 length, u8 type, u32 id, JSON"
  D-->>C: "结果帧 / 流式输出"
  C-->>E: "Result"
  E-->>T: "与 NodeExecutionEnv 同形的结果"
```

- **连接与部署**: `connectSsh(target)` 检测远端系统, 缺 daemon 就部署(文件名含 SHA-256, 每次启动前校验); `sshConnection(target)` 是**懒**版本, 第一次操作才检测/部署/连接, 失败只算那次操作的错, 下次重试 `packages/env/README.md:12-29`; ssh 用 `BatchMode`、对 app 自己的 known-hosts 文件做严格 host-key 检查、禁一切转发 `packages/env/README.md:31-34` [确认]。host key 需 owner 带外核对后 `acceptHostKey` `packages/env/README.md:15-19` [确认]。
- **能力面**: `listFiles`(类 `fd`, 受 `maxEntries/maxBytes/timeoutMs` 约束)、`openTerminal`(pty; `keep: { scope }` 让程序在连接断开后继续, 保留最后 4 MiB 输出)、`openProcess`(纯管道, 给 MCP 服务器这类程序)、`connectionFetch`(请求从远端机器发出) `packages/env/README.md:36-93` [确认]。老 daemon 缺能力时报 `not_supported`(靠 `hello.features` 判断)`packages/env/README.md:39-40` [确认]。
- **协议**: 版本 1; 客户端用 `ssh` 或直接启动 `pi-env serve --token <hex>`, 经 stdin/stdout 通信; daemon 首行输出 `PI-ENV <token>\n` 用来跳过 shell 启动文件可能先打印的内容; 之后 stdout 只有帧: `u32 length, u8 type, u32 id, u32 jsonLength, json` `packages/env/docs/protocol.md:1-30` [确认]。
- **Radius agent**: 同一个二进制可作 `pi-env agent` 以用户服务运行, 向外连到 owner 的 Radius relay, 免 SSH 常驻可达; 在 Radius 里这样的机器是 kind 为 `env` 的 server 行 `packages/env/docs/agent.md:1-6` [确认]。`Connection` 也支持自带 `transport`, README 明说 "Pi Roam uses it for a machine running `pi-env agent`, reached through a relayed channel" `packages/env/README.md:124` [确认]。
- **支持的系统**: Linux、macOS、Android(Termux)、Windows, x86-64 与 arm64 `packages/env/README.md:139` [确认]。

**Roam 怎么用它**: `apps/roam/src/api/v1/server.ts:123-135` 与 `apps/roam/src/api/v1/worker.ts:59-66` 把 `LocalExecutionEnv`、`RemoteExecutionEnv`、`sshConnection` 等作为基座 API 再导出给插件; `apps/roam/plugins/radius/machine-connections.ts:58` 用 `new RemoteExecutionEnv({ connection, id: filesOf(machine), cwd: location.folder })` 为某台 Radius 机器的某个位置建环境; `apps/roam/src/daemons.ts:1-7` 决定本机用哪个 daemon(`PI_ROAM_PI_ENV_DAEMONS` 目录优先, 其次 checkout 的 cargo 构建, 再次已安装 pi-env 包的 `bin/`) [确认]。与 Harness 的接点就是前面 `apps/roam/plugins/harness/runtime.ts:495` 的 `env` 回调。

### Codemode: 只能调工具的沙箱

**核心抽象**(`packages/codemode/README.md:3-14`, [确认]): 一个 QuickJS(编成 wasm)VM, "唯一的能力是调用注入的 tools"; 三种 sandbox 共享同一 API、脚本环境和结果格式 —— `CodemodeSandbox`(Node/Bun, 每次执行一个 worker thread)、`RemoteCodemodeSandbox`(Cloudflare, 跑在单独部署的 Worker 里的 Durable Object)、`InlineCodemodeSandbox`(调用线程里跑, 给其它运行时)。类定义: `packages/codemode/src/runtime/host.ts:84`、`packages/codemode/src/runtime/remote.ts:273`、`packages/codemode/src/runtime/inline.ts:122`, 公共基类 `packages/codemode/src/runtime/execution.ts:476` [确认]。

脚本里**只有**这些名字: `tools.<name>(args)`、`ALL_TOOLS`、`text()`、`image()`、`exit()`、`store()/load()`; "no timers, `fetch`, `process`, `require`, modules, or `WebAssembly`" `packages/codemode/README.md:47-56` [确认]。参数与结果经 JSON 往返 `packages/codemode/README.md:49` [确认]。

```mermaid
sequenceDiagram
  participant M as "模型 (写 JS)"
  participant H as "宿主: CodemodeSandbox"
  participant W as "worker thread + QuickJS-wasm"
  participant Tl as "注入的 tools"
  M->>H: "codemode 工具调用: 脚本源码"
  H->>W: "启动 worker, 实例化新 VM, 跑 prelude"
  W->>H: "await tools.read(args): 消息中继"
  H->>Tl: "执行真实工具"
  Tl-->>H: "JSON 结果"
  H-->>W: "投递结果"
  W-->>H: "text() 输出 + return 值"
  H-->>M: "只有输出与返回值进上下文"
  Note over H,W: "超时/abort: 置共享 interrupt 标志后 worker.terminate()"
```

- **每次 `execute()` 起一个 worker thread**(README 称约 20 ms 含 VM 创建), VM 是独立的 wasm 实例、自己的线性内存; 宿主拥有 deadline 与 abort 信号, 触发时先置 VM 轮询的共享 interrupt 标志再 `terminate()` `packages/codemode/README.md:380-390` [确认]。
- **结果**: `execute()` 对脚本失败从不 reject; `result.error.kind` 为 `script` / `timeout` / `aborted` / `sandbox` 之一 `packages/codemode/README.md:367-373` [确认]。
- **给模型的声明与发现**: `renderDeclarations()` 把工具与 globals 渲染成 TypeScript 声明放进工具描述 `packages/codemode/README.md:250-264`; 工具很多时用 `DISCOVERY_GLOBALS` / `discover()` 只在 prompt 里列命名空间、让脚本用 `api(...)` 查找 `packages/codemode/README.md:266-285` [确认]。
- **确定性重放**: `sandbox.start()` 固定时间(`Date.now()` 读 `startedAt` 与已处理结果的 `now`, 不回退)、随机(`seed`)、时区(UTC), 取消 `WeakRef`/`FinalizationRegistry`, 结果必须按 1,2,… 的编号严格顺序应用 `packages/codemode/README.md:336-350` [确认]。这是 Durable 能"重启后重跑脚本并喂回日志里的结果"的前提: Durable 的 code mode 扩展把每个脚本拿到的工具结果先写入 journal, 重启后重跑脚本并按序回放 `packages/durable/README.md:477` [确认]。脚本若只剩 parked 的调用(例如等审批), 脚本本身也 park, 不占进程 `packages/durable/README.md:479` [确认]。
- **Durable 侧接线**: `createCodemodeExtension({ sandbox })` 作为扩展装进 registry; 它还加一个 `codemode` prompt 段列出可调工具的命名空间 `packages/durable/README.md:464-473`、`packages/durable/src/codemode/codemode.ts:276` [确认]。

**Roam 怎么用它**: `workerSandbox` 返回 `new CodemodeSandbox({ memoryLimitBytes: CODEMODE_HEAP_BYTES, workerUrl })`, 堆上限 64 MiB `apps/roam/plugins/harness/codemode.ts:20-31`; `sessionCodemode` 包 Durable 的 `createCodemodeExtension({ models: false, ... })`, 沙箱**懒创建**("一个从不跑脚本的 session 不创建沙箱也不加载 wasm"), 输出预算 `maxOutputTokens` 每次脚本读取 `apps/roam/plugins/harness/codemode.ts:33-53` [确认]; 因为 release 里 pi-codemode 默认从自己的模块旁找 worker 文件而打包后找不到, Roam 单独打了个 worker 入口 `apps/roam/src/codemode-worker.ts:1-4` [确认]。

## 取舍与坑

- **Durable 标注为实验性**: README 第一行就是 "Experimental. The API changes without notice between releases" `packages/durable/README.md:3` [确认]。Roam 与它版本锁在同一个 `1.12.0`, 所以 Roam 升级时 Durable 的破坏性变更是一起发的, 不是独立演化。
- **JSONL 存储不适合长跑**: 全部历史驻内存, README 明确建议长时间 agent 用 SQLite `packages/durable/README.md:1069` [确认]。
- **单写者、无跨进程锁**: "One process writes a storage at a time; there is no cross-process locking" `packages/durable/README.md:1093`(Storage 一节) [确认]。这正是 Roam 的 worker 在开 store 前先拿 `processLock`、"前一个 worker 关完才轮到下一个"的原因 `apps/roam/src/worker.ts:1-4` [确认]。
- **SQLite 默认 `synchronous = NORMAL`**: 进程崩溃安全, 断电/主机故障可能丢最新提交 `packages/durable/README.md:1068` [确认]。
- **扩展热替换的语义**: 同名 `install` 原地替换; "已开始的工作沿用它拿到的代码": 运行中的工具调用用旧实现跑完, 下一阶段/请求才用新代码 `packages/durable/README.md:576-586` [确认]。这与 Chord 的"整体原子切换再各对象自择结局"是同一思路的两层。
- **Env 的信任边界**: 部署 daemon 要先让 owner 带外核对 host key 并 `acceptHostKey`; `ssh` 禁转发、禁共享连接、禁用户配置的命令 `packages/env/README.md:15-19,31-34` [确认]。Windows 上 `npx.cmd` 之类批处理被拒(与 Node 无 shell 时一致), 需经 `cmd.exe` 启动 `packages/env/README.md:92-93` [确认]。
- **Codemode 是解释器**: "QuickJS is an interpreter … heavy computation is slower than in V8"; 适合胶水和过滤工具结果 `packages/codemode/README.md:392-396`(Runtime notes) [确认]。Bun 上某些不可中断的内建(如很长的 `indexOf`)可能让 worker 在 abort 后继续算到返回 `packages/codemode/README.md:62` [确认]。
- **Chord 文档量与"已废弃"并存**: `docs/` 共约 2.2 万行(含 29 个 `slice-*.md`), 其中 `layer-2.md` 自标 superseded; 读它时以 `design.md` 为"现行单一表述"(它自己的开头就这么声明)`packages/chord/docs/design.md:3-4` [确认]。

## 未验证与推断

- [推断] "一个 session worker 里恰好一个 Harness、同一个 Chord store": 依据是 harness 运行时的 `open(runtime, …)` 只开一次 `Harness.open` 与一个 `StoreStorage` `apps/roam/plugins/harness/runtime.ts:474-479`; 没读 worker 重启/多对话(subagent、fork)时是否复用同一个 Harness。
- [推断] "Env 与 Roam 的 SSH 机器插件(`pi.ssh`)对接"只读到 `plugins/ssh` 的测试出现 `@earendil-works/pi-env`、api 层再导出 `sshConnection`; `plugins/ssh/server.ts` 本身没读, 它如何建连接未验证。
- [推断] "Env 的 daemon 是 Rust 二进制随 npm 包发布、`bin/` 里带各系统版本": README 写 "ships the daemon for every supported remote system in `bin/`" `packages/env/README.md:31`, 但 `packages/env/daemon/` 的 Rust 源码和 `build-daemon.mjs` 没读; 发布流程未验证。
- [推断] `coding-agent` 的 `codemode` 工具与 Durable 的 `codemode` 扩展共享同一 sandbox 包但各自接线, 依据是依赖列表与 `build:binary` 里单独打包 `src/extensions/codemode/worker.ts` `packages/coding-agent/package.json:35`; `coding-agent` 里 codemode 扩展的源码**未读**。
- 未验证: Chord 的 wire 协议(design §22)、store 的 group commit/迁移、`derive`/`job` 的具体语义、Cloudflare 路径(`@earendil-works/chord/sqlite/cloudflare`、`RemoteCodemodeSandbox`)——只读了 README 与目录层面的声明, 没有实测。
- 未验证: `docs/semantics.md`("结果与 `NodeExecutionEnv` 一致"的具体边界)与 `docs/http.md`; 没读, 因此"一致"仅是 README 的自述。
- 未验证: Durable 的 compaction、hooks 细节(`packages/durable/README.md:717-906`)、Task Graph/Child Tasks 的数据结构; 与 CLI 栈 compaction 的对比见 [第 4 章](04-compaction-context-edit.md) 但本章未展开。
- 未验证: 所有行为描述均来自文档与源码阅读, **没有运行**任何包的测试、构建或示例(内存紧, brief 禁止)。
