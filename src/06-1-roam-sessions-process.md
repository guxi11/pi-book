# 06.1 One Pi per person 与 session worker (进程模型、生命周期、命名、落盘、迁移)

> 对应源码: `earendil-works/pi@v1.12.0` (SHA 145f6b3) · 本章状态: 已读 `apps/roam/docs/{sessions,process,names,base,data,performance,migrate}.md` 并对 `src/{server,worker,supervisor,files,bin}.ts`、`plugins/{runner,sessions,harness}` 核对; `transcript` 的渲染与 `search` 索引未读

## 作用

**结论先行**: 一个 session 在 roam 里是一个叶子 workspace + 一个"agent thing" + 一个按需 fork 的 worker 进程。session 的数据分两处: **server 的 store 里存"人和 agent 选了什么 + worker 报告了什么"**, **worker 自己的 store 里存 Durable 的 conversation / 任务**; 读列表和 header 从不启动 worker, 只有"有人 hold 了 worker 上的对象且准入通过"才会 fork [确认] (`apps/roam/README.md:148-154`, `apps/roam/docs/sessions.md:77-78`, `apps/roam/docs/sessions.md:784-785`)。

本章回答:

1. 一个 session 从创建到 worker 退出经历哪些状态, 谁来重启 / 失败退避 (§结构 的状态图)。
2. worker 是个什么进程: 怎么 fork、怎么和 server 说话、怎么保证同一 session 只有一个 worker (§结构)。
3. 命名与寻址: id、host 地址、插件名、页面地址 (§命名)。
4. 数据落在哪、什么格式、怎么改版本 / 迁移 (§数据与迁移)。
5. 开发流程与性能预算对进程模型的约束 (`process.md`、`performance.md`, §取舍)。

## 关键文件

| 文件:行号 | 职责 | 标注 |
|---|---|---|
| `apps/roam/src/server.ts:642-662` | 路由 `Session` 地址到 worker; `resolve` 里调 `startWorker` | [确认] |
| `apps/roam/src/server.ts:980-995` | `startWorker`: 取当前 runner, 调 `runner.start`, runner 被换掉时重试 | [确认] |
| `apps/roam/src/server.ts:1276-1289` | `admitRoute`: server 放行, worker 互不可达, 人要 `SessionAccess` 非空且 worker 没被拒 | [确认] |
| `apps/roam/src/server.ts:318`, `736` | `IDLE_MS = 5 分钟`, 作为 `workerIdleMs` 默认值 | [确认] |
| `apps/roam/plugins/runner/local-runner.ts:105-121` | `LocalRunner.start`: 每 session 一个操作队列, 先等旧 worker 退出 | [确认] |
| `apps/roam/plugins/runner/local-runner.ts:252-282` | `#fork`: 目录 `<data>/workers/<id>`、锁名、start 消息 | [确认] |
| `apps/roam/plugins/runner/local-runner.ts:64-80`, `308-332` | 启动超时 60 s、失败退避 1 s→10 min、连续两次丢链路判失败 | [确认] |
| `apps/roam/plugins/runner/worker-process.ts:87-93`, `140-200` | worker 进程封装: `starting/running/stopping`, `fork`, IPC link | [确认] |
| `apps/roam/plugins/runner/worker-process.ts:263-310` | 退出分类: clean / lost / crash; 丢链路后 5 s 宽限 | [确认] |
| `apps/roam/plugins/runner/worker.ts:1-40` | worker 侧的空闲定时器 (`idleMs` 内无 hold / 调用 / job 就 `close()`) | [确认] |
| `apps/roam/src/worker.ts:116-156` | worker 启动序列: outdated 检查 → `processLock` → 开 store → 加载插件 → `ready` | [确认] |
| `apps/roam/src/worker.ts:56-112`, `268-296` | 关闭序列: 先关 host 再关 store, 3 s 强退; `end()` / `atEnd` | [确认] |
| `apps/roam/src/supervisor.ts:1-22`, `36-45` | 守护进程: 崩溃退避 1 s 起翻倍到 30 s; 起不来最多重试 5 次 | [确认] |
| `apps/roam/src/files.ts:514-522` | `openPrivateStore`: 0600 文件 + SQLite (`node:sqlite`) 后端 | [确认] |
| `apps/roam/plugins/sessions/session.ts:17-` | session 这个 workspace kind 的 `making` | [确认] |
| `apps/roam/plugins/sessions/start-pass.ts:35-75` | 重启后把"还有活的" session 的 worker 拉起来 (一次 4 个) | [确认] |
| `apps/roam/src/migrate/migrate.ts:1-8` | `pi-roam migrate` 的拷贝-转换-校验-换目录流程 | [确认] |
| `apps/roam/docs/{sessions,process,names,base,data,performance,migrate}.md` | 本章所依据的文档 | [确认] |

## 依赖

- **向内**: Chord (host / link / `processLock` / store, `apps/roam/src/worker.ts:17-25`)、Durable (session 的 conversation 运行时, `apps/roam/plugins/harness/runtime.ts:478-492`)、`node:sqlite` (`apps/roam/src/files.ts:514-522`, `apps/roam/src/migrate/migrate.ts:12`)。
- **向外**: 所有"要在 session 上做事"的插件 —— harness、transcript、subagents、agent-to-agent、search、backup、html-widgets 等 —— 通过 `SessionControl`、`SessionAccess`、`SessionRemoved` 等 contract 接入 [确认] (`apps/roam/docs/sessions.md:14-18`, `apps/roam/docs/sessions.md:96-105`, `apps/roam/docs/sessions.md:196-227`)。
- **无外部服务**: 本章全部在一台机器内部; Radius 不参与 session 进程模型。

## 结构与流程

### 1. 从"点开 session"到 worker 就绪

```mermaid
sequenceDiagram
  participant P as "页面"
  participant S as "server"
  participant A as "SessionAccess (sessions 插件)"
  participant R as "LocalRunner (runner 插件)"
  participant W as "worker 进程"
  P->>S: "hold Session(s1) 上的对象"
  S->>A: "admitRoute: 这个人对 s1 的 agent thing 有哪些 tick?"
  A-->>S: "null 或 {agentThing, ticks}"
  S->>R: "resolve → startWorker → runner.start"
  R->>R: "该 session 的操作队列: 先等旧 worker 退出"
  R->>W: "fork(worker 入口, IPC) + start 消息 (目录, 锁名, 脚本, idleMs)"
  W->>W: "contracts 与 server 一致? 否则回 outdated 并退出"
  W->>W: "processLock(锁名) 再开 workers/s1/store.sqlite"
  W-->>R: "locked"
  W->>W: "createHost(Session s1) 加载 worker facet"
  W-->>R: "ready (各插件的运行记录)"
  R-->>S: "StartedWorker.link"
  S-->>P: "页面拿到 hold, 经 server 中继到 worker"
```

逐跳证据:

- **准入**: `admitRoute` 对 `server` 恒放行、对 `worker` 恒拒绝 ("a worker reaches no other session's worker"), 对人读 `SessionAccess` 与 `WorkerRefusals`; 答案为 `null` 就拒绝 "no access to this session" [确认] (`apps/roam/src/server.ts:1276-1289`)。`SessionAccess` 由 base 声明、sessions 插件提供, 只读 World 和 store, **从不触碰 worker**; `callerKey` 永远由受信代码填, 不来自输入 [确认] (`apps/roam/docs/sessions.md:164-176`)。
- **解析为启动**: 路由的 `resolve` 经 `RouteRecovery` 包一层再调 `startWorker`; 路由不接管链路时调 `refused()`, runner 把它当作 stop 而非 crash [确认] (`apps/roam/src/server.ts:642-662`, `apps/roam/docs/base.md:230-232`)。
- **队列**: 每个 session 一个 `WorkerQueue`, 操作一次一个; `start` 先 `await queue.worker.gone` 再 fork, 保证"前一个 worker 的退出先被计入" [确认] (`apps/roam/plugins/runner/local-runner.ts:45-61`, `apps/roam/plugins/runner/local-runner.ts:105-121`)。
- **fork**: `fork(runtime.worker.entry, [], { detached: true, serialization: "advanced", stdio: [..., "ipc"] })`, 环境里只给它的编译缓存目录 `NODE_COMPILE_CACHE` (worker 启动第一件事就是从自己的环境里删掉它, 免得 agent 跑的命令污染缓存) [确认] (`apps/roam/plugins/runner/worker-process.ts:152-160`, `apps/roam/src/worker.ts:56-61`)。
- **锁与 store**: worker 先 `processLock(message.lock)` 再开 `<dir>/store.sqlite`, 所以"旧 worker 还没退净"时新 worker 会等在锁上; runner 的 60 s 启动超时会杀掉它并在原因里点名"上一个 worker 仍持有锁" [确认] (`apps/roam/src/worker.ts:122-129`, `apps/roam/plugins/runner/worker-process.ts:168-175`)。
- **outdated**: server 在 start 消息里带上"每个 session 的 agent 都需要的 contract" (`workerContracts()`); worker 发现自己加载的代码与之不同 (checkout 被 pull 但没重启) 就回 `outdated` 并 `exit(0)`, runner 把该 session 记入 `WorkerRefusals`, 页面于是提示"需要重启 Pi" [确认] (`apps/roam/src/worker.ts:118-121`, `apps/roam/docs/base.md:242-247`)。

### 2. worker 的状态与失败恢复

```mermaid
stateDiagram-v2
  [*] --> NoWorker
  NoWorker --> Starting: 有 hold 且准入通过 / 起始 pass 拉起
  Starting --> Running: ready
  Starting --> Failed: 启动超过 60 s / 崩溃 / outdated
  Running --> Idle: 无 hold 无调用无 job, WorkerBusy 为 0
  Idle --> Running: 新的 hold
  Idle --> Exited: 空闲 5 分钟, worker 自己 close
  Running --> Exited: stop / server 关闭 / archive 或删除
  Running --> NoWorker: 丢链路  不算崩溃, 下次 start 重新 fork
  Running --> Failed: 崩溃, 或 60 s 内第二次丢链路
  Failed --> Starting: 退避 1 s 起翻倍到 10 min, 或 retry / apply
  Exited --> NoWorker
  Exited --> Suspended: stop
  Suspended --> Starting: retry
```

- **idle 退出**: runner 的 worker facet 在 `references + calls + jobs + lingering === 0` 且 `WorkerBusy` 总和为 0 时开一个 `idleMs` 的定时器, 到点前再确认一次才 `close()`; 正在 `ending` 的 worker 不由它停 [确认] (`apps/roam/plugins/runner/worker.ts:12-33`)。`idleMs` 默认 5 分钟, 测试服务器 300 ms [确认] (`apps/roam/src/server.ts:318`, `apps/roam/docs/base.md:270-272`)。Durable 里有可运行的 task 或已定的 sleep 时 worker 会保持存活 [确认] (`apps/roam/docs/sessions.md:236-238`)。
- **丢链路 ≠ 崩溃**: server 的 30 s 心跳关了 worker 的链路, 或 worker 自己的心跳 (5 分钟静默, `SERVER_SILENCE_MS`) 关了链路, 都只给 worker 5 s (`GRACE_MS`) 退出, 然后下一次 start 重新 fork; **60 s 内第二次**丢链路才判该 session 失败, 避免紧循环 [确认] (`apps/roam/src/worker.ts:41-48`, `apps/roam/plugins/runner/worker-process.ts:84`, `apps/roam/plugins/runner/local-runner.ts:70`, `apps/roam/plugins/runner/local-runner.ts:297-298`)。
- **崩溃与退避**: 崩溃使 session 失败; 失败自恢复, 退避 `1 s × 2^(n-1)`, `n` 为一小时内连续失败数, 封顶 10 分钟; `retry` 或 apply 立即解除; `stop` 则**挂起** session 直到 `retry` (apply 也不解除) [确认] (`apps/roam/plugins/runner/local-runner.ts:3-12`, `apps/roam/plugins/runner/local-runner.ts:72-80`, `apps/roam/plugins/runner/local-runner.ts:308-332`, `apps/roam/README.md:152-154`)。这样"某个人的输入把 worker 搞崩"不会让该 session 对所有人永久不可用 [确认] (`apps/roam/plugins/runner/local-runner.ts:6-8`)。
- **起始 pass**: runner 或其 wrap 变化时 (包括 server 重启后), sessions 插件清扫"store 里有、A 行没有"的数据, 并启动每个 `pending` (`busy` / 有可运行 task / 有 `wakeAt`) 的 session, 一次最多 4 个, 所以重启后未完成的 compaction 等后台活无需有人打开页面就继续 [确认] (`apps/roam/plugins/sessions/start-pass.ts:35-47`, `apps/roam/docs/sessions.md:236-242`)。
- **关闭顺序**: worker 收到 shutdown / 链路关闭 / SIGTERM 后, 依次 `host.close` → `store.close`, 3 s 内没完成就以 1 退出; 空闲退出走 `WorkerRuntime.close` 先发 `closed` 再退 [确认] (`apps/roam/src/worker.ts:75-115`)。一个正在 `ending` 的 worker 拒绝 reload, 下个 worker 会带新代码 [确认] (`apps/roam/src/worker.ts:158-164`)。

### 3. server 与 supervisor 层

```mermaid
stateDiagram-v2
  [*] --> Starting
  Starting --> Serving: listening  store 已开, 插件已载入, 端口已绑
  Starting --> GaveUp: 从未 serve 过就失败  直接结束
  Starting --> Retrying: 曾 serve 过, 之后起不来
  Retrying --> Starting: 等 1/2/4/8/16 s
  Retrying --> GaveUp: 第 6 次失败
  Serving --> Starting: 退出码 75  立即重启, 不退避
  Serving --> Backoff: 其他非零退出 = 崩溃
  Backoff --> Starting: 1 s 起翻倍, 上限 30 s
  Serving --> [*]: 退出码 0 = stop
```

- supervisor 只有"曾 serve 过"之后才会重试起不来的 start: `TRIES = 5`, 间隔 1/2/4/8/16 s, 日志是 "the server died before it served (exit 1); starting it again in 1000 ms (1 of 5)" [确认] (`apps/roam/src/supervisor.ts:8-13`, `apps/roam/src/supervisor.ts:45`, `apps/roam/src/supervisor.ts:215-222`)。
- `pi-roam stop` 先问 supervisor, 超过 `--wait` (默认 10 s) 就连 server、supervisor 和 status 里点名的 worker 一起杀 [确认] (`apps/roam/src/bin.ts:218`, `apps/roam/docs/base.md:142-144`)。
- `pi-roam restart` 把"停旧启新"交给一个脱离调用者进程树的 helper (`hand-over.ts`), 原因: agent 在自己的 shell 里跑 restart 时, stop 会杀掉该 session 的 worker, 连带杀掉这条命令本身 [确认] (`apps/roam/docs/base.md:145-153`, `apps/roam/src/hand-over.ts:1-56`)。
- 事件循环被堵 5 s 以上, `pi-roam server` 会记 "the event loop was blocked for N s"; 页面链路在 30 s 静默后关, worker 链路在 5 分钟后关 [确认] (`apps/roam/docs/base.md:196-200`)。

### 4. 命名与寻址

| 层 | 名字怎么来 | 证据 |
|---|---|---|
| Chord host 地址 | `Server()` 和 `Session({ session })`, 后者带类型化的 `SessionId` | `apps/roam/src/api/v1/index.ts:884-887`, `apps/roam/src/server.ts:477-478`, `apps/roam/src/worker.ts:219` [确认] |
| id | 全是 brand 类型 (`WorkspaceId` / `SessionId` / `ThingId` / `PersonId`…); 新 UUID 用 `uuidv7()`, 由 key 派生的用 UUIDv5, 旧 UUIDv4 保持不动; 一个 session 的 id 同时是 workspace id | `apps/roam/docs/names.md:227-260`, `apps/roam/src/api/v1/shared/ids.ts:14-15`, `apps/roam/docs/data.md:43-45` [确认] |
| worker 目录名 | 必须匹配 `^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$`, 且只能是 `workers/` 的直接子目录 | `apps/roam/plugins/runner/local-runner.ts:63-64`, `apps/roam/plugins/runner/local-runner.ts:143-146` [确认] |
| principal | `person` (带 sign-in id) / `worker` (带 session) / `server`; 同一人的手机和电脑是同一个 `callerKey` (`person:<id>`) | `apps/roam/src/app.ts:13-20`, `apps/roam/docs/base.md:48-54` [确认] |
| 插件内的名字 | `<插件名>.<短名>`, 全部 kebab-case; 内置插件 `pi.<目录名>`, `pi.` 与 `earendil.` 保留; agent 看到的工具名是把 `.` 写成 `__`、`-` 写成 `_` | `apps/roam/docs/names.md:167-190` [确认] |
| 业务词汇 | session = 一个 workspace (不是登录); 登录叫 sign-in; root 页面上叫 Global、agent 读到的叫 "Root" | `apps/roam/docs/names.md:11-20`, `apps/roam/docs/names.md:138-155` [确认] |
| 页面地址 | `/at/w/<workspace>…?from=<app>` 是只含 id 的"到达地址", 页面解析后原地换成完整地址; app 由 `?app=` 选, modal 由 `?modal=` 选 | `apps/roam/docs/names.md:94`, `apps/roam/docs/names.md:91-92` [确认] |
| base 路由前缀 | `/_pi-roam/`, 同时挂在旧前缀 `/_p4/` 下 | `apps/roam/src/app.ts:133-141` [确认] |
| agent 读的文档 | `pi:<topic>` (Pi Roam 自己的), 插件 README 用插件名, 其它文档用 `<name>:<topic>` | `apps/roam/docs/names.md:217` [确认] |

### 5. 数据与迁移

#### 落盘位置

```mermaid
flowchart LR
  subgraph data["数据目录 (data), 0700"]
    SV["server/store.sqlite"]
    WK["workers/SESSION_ID/store.sqlite"]
    PORT["port.json"]
    SOCK["server.sock, supervisor.sock"]
    SRC["plugin-sources/ 与 plugin-copies/"]
    LA["server/last-apply.json"]
  end
  subgraph state["状态目录 (state)"]
    LOG["logs/server.log"]
    ST["start.json (起不来的原因)"]
  end
  subgraph cache["缓存目录 (cache)"]
    CW["workers/ (Node 编译缓存)"]
    V8["v8/ (facet 代码缓存)"]
  end
  subgraph cfg["配置目录 (config), 只读不写"]
    PJ["pi.json"]
    PL["plugins/"]
  end
```

- **server store**: `<data>/server/store.sqlite`, 存 things 层 (workspace / thing / 角色 / 人)、各插件的表、sessions 插件的 A 行 (人选的 model / location / settings 与 worker 报告的 conversations 分开存) [确认] (`apps/roam/src/server.ts:382`, `apps/roam/src/server.ts:407`, `apps/roam/docs/sessions.md:79-95`)。
- **worker store**: `<data>/workers/<session id>/store.sqlite`, 同目录下还有 session 的锁; Durable 的表和文档用 `harnessPlugin.id("durable")` 作 owner 前缀放在这里 [确认] (`apps/roam/plugins/runner/local-runner.ts:383-391`, `apps/roam/src/worker.ts:217`, `apps/roam/plugins/harness/runtime.ts:90-94`)。
- **格式**: 都是 SQLite (`node:sqlite`) 打开的 Chord store, 文件 0600、目录 0700, 且拒绝 home 目录、他人的目录、别人可写的父目录 [确认] (`apps/roam/src/files.ts:514-522`, `apps/roam/docs/base.md:85-97`)。表 / `json(...)` 列 / document / thing value / 共享文本都各带 `version` [确认] (`apps/roam/docs/data.md:14-26`)。
- **scratch 目录**: 没指定目录的 session 会在 "Pi 的数据家族目录/scratch/&lt;session id&gt;" 里得到一个空目录; 没有任何东西会删它 (被拒绝的 make、删 session、fork 都不删) [确认] (`apps/roam/docs/sessions.md:46-52`)。
- **图片** 以引用形式随 transcript 传, 画行时才读字节 [确认] (`apps/roam/docs/sessions.md:786`)。
- **永久删除 session**: 先删 worker 及其数据, 再按插件顺序跑每个 `SessionRemoved` 清理步骤, 最后删 A 行; 某步失败则保留这些行以便重试, 所以每步必须可重入; archive 不跑这些步骤 [确认] (`apps/roam/docs/sessions.md:96-105`)。

#### 改存储格式的规矩

- 首个正式版把所有存储定义重置为 version 1; 此后任何存储变更都必须升版本、带 migration、带"打开旧 store"的测试; 比 Chord 记录的版本新的 store 会被拒绝 (对应对象 `broken`, 数据不读) [确认] (`apps/roam/docs/data.md:1-12`, `apps/roam/docs/data.md:29-30`)。
- 旧 store 在对象激活时逐版本迁移 (恢复备份也一样); 数据步骤按 100 行一块跑, 期间该 store 的其它提交都要等 [确认] (`apps/roam/docs/data.md:29-30`, `apps/roam/docs/data.md:317-318`)。
- 改名 = 新表 / 新 kind, 数据不跟着走; 删 kind 不迁移, 它的行变成"没有插件注册的 kind"的不可用行, 插件装回来数据就回来 [确认] (`apps/roam/docs/data.md:47-56`)。
- 例外: **selection store** (插件开关与插件来源) 在 Chord 之前用 SQL 直接读, 所以它的引导列必须永远保持名字和含义不变 [确认] (`apps/roam/docs/data.md:277-300`)。

#### `pi-roam migrate`: 首版前的 Pi → v1

```mermaid
flowchart TD
  A["停掉的 Pi, 数据目录 DATA"] --> B["拷贝到 DATA.migrating (SQLite backup)"]
  B --> C["逐个 store 转换为重置后的 Chord schema"]
  C --> D{"校验通过?"}
  D -- "否" --> E["拒绝或保留拷贝, 原目录不动"]
  D -- "是, 且非 dry-run" --> F["DATA 改名为 DATA.pre-reset-时间"]
  F --> G["拷贝换到 DATA, 缓存搬过去"]
  D -- "是, dry-run" --> H["删掉拷贝, 打印将发生什么"]
```

- 只处理**停掉的** Pi (server 在跑、或有待恢复的 restore 就拒绝); 只认"重置前最后一个构建" (main 的 `4b44326bab`), 更老的数据要先用那个构建启动一次让它自己迁移; 老的备份同步状态、store 的 outbox 和已不存在的内置插件数据 (旧 notes、HTML 页、文档版本) 会被丢弃; 用户插件的数据保持原样 [确认] (`apps/roam/docs/migrate.md:19-36`, `apps/roam/src/migrate/migrate.ts:1-8`)。
- 命令入口是 `pi-roam migrate [--dry-run]`; 没迁移的旧 Pi 启动时会被拒绝并提示这条命令 [确认] (`apps/roam/src/bin.ts:158-162`, `apps/roam/src/bin.ts:426-442`, `apps/roam/docs/base.md:168-170`)。
- 中途被切断 (拷贝已标完成、目录已改名) 的交换由下一次 `migrate` 补完; 回退只能手动: 把 `<data>` 挪开, 把 `.pre-reset-<time>` 改回去, 再用重置前的构建启动 [确认] (`apps/roam/docs/migrate.md:94-102`)。

## 取舍与坑

- **性能预算直接塑造了进程模型**: 每个 session worker 在 release 构建下稳定后的 USS 不得超过 55 MiB; 手段是 worker 只加载自己的 bundle (不含 server 代码)、provider 懒加载、V8 的 `--liftoff-only` / `--optimize-for-size` / `--max-semi-space-size=4` 等标志、图片处理库在一波图片后立即 gc [确认] (`apps/roam/docs/performance.md:101-112`, `apps/roam/src/install.ts:85-92`)。从源码跑的 worker 内存约为 release 的两倍, 所以只有 release bench 检查预算 [确认] (`apps/roam/docs/performance.md:105-107`)。一个 worker facet 只要 import 了 `/v1/server` 就会把 Chord 的 HTTP 栈拖进每个 worker [确认] (`apps/roam/docs/base.md:654-662`)。
- **store 是同步 SQLite**: 一次查询会阻塞所在进程的事件循环; 因此 "列表和 header 绝不为了显示而启动 worker, 不读 A 或 worker" 是硬规则 [确认] (`apps/roam/docs/base.md:638-640`, `apps/roam/docs/sessions.md:772-776`)。
- **"期望"与"观察"分开存**: `model` / `location` / `settings` 是人和 agent 的选择, `conversations` 是 worker 报告的; 报告永远不写选择。选择必须经 A 的方法, 直接改 Durable 会被 harness 覆盖; 发送和选择模型无序到达, 所以紧接着选模型之后的发送可能仍用旧模型 [确认] (`apps/roam/docs/sessions.md:79-83`, `apps/roam/docs/sessions.md:107-115`, `apps/roam/docs/sessions.md:775`)。
- **报告要过围栏**: worker 的报告带 Chord 的 `ctx.incarnation` (绝不取自报告内容) 和 server 持有的 `seq`, 防止旧 worker 冒充当前 worker [确认] (`apps/roam/docs/sessions.md:229-234`, `apps/roam/docs/sessions.md:806-812`)。
- **Stop 的语义**: Stop 先等 harness 的各部分就绪 (Durable 的 abort 会恢复整个 harness), 然后在三次独立提交里依次: 记一次 stop、abort、保存被撤回的人的消息; 它停的是"到达时正在跑的那个 run", 刚结束之后到的 Stop 会停下一个 [确认] (`apps/roam/docs/sessions.md:152-162`)。
- **开发流程的几条硬约束** (`process.md`): 小提交直进 main; 改 base / things / harness 要先 ping 维护者并经评审; 改 Chord / Durable 或 `/v1*` API 要维护者同意; 文档与代码同一提交; 改了插件能用的东西必须同时给出 recipe、`ui-extension-points.md` 行和被改错的句子; 不得 `--no-verify`、不得 `pkill -f` [确认] (`apps/roam/docs/process.md:11-35`, `apps/roam/docs/process.md:44-62`, `apps/roam/docs/process.md:99-101`, `apps/roam/docs/process.md:134-150`)。文档里引用代码用"文件名 + 名字", **不用行号**, 因为行号随提交漂移 [确认] (`apps/roam/docs/process.md:50-52`) —— 这也是本书必须钉死 SHA 的原因。
- **评审流程**: 落地 → 部署到团队测试 Pi → 提出需求的人在桌面和手机上看 → 迭代 → 两个全新 agent 评审 (一个看设计与简洁, 一个看正确性与健壮性, 只读 + 针对每个发现写失败测试) → 对"插件 / agent 能用"的改动再做一次"docs probe" (只给文档、不给源码的 agent 照着写代码, 它猜的地方就是文档缺的地方) [确认] (`apps/roam/docs/process.md:103-132`)。
- **改名遗留的坑**: 旧版环境变量 `P4_*` 已不再读取, 设了会在 `pi-roam server` 启动时给一行警告指向新的 `PI_ROAM_*` 变量 [确认] (`apps/roam/docs/base.md:28`)。

## 未验证与推断

- 未验证: 以上状态图是按 `local-runner.ts` / `worker-process.ts` 的注释与代码读出的, **没有运行过**; 退避参数 (1 s→10 min、60 s、5 s 宽限) 来自常量与注释, 未做故障注入实测。
- [推断] "Idle ↔ Running" 两个状态在代码里不是显式枚举 —— `WorkerProcess.status` 只有 `starting` / `running` / `stopping` (`apps/roam/plugins/runner/worker-process.ts:91`), "Idle" 是我按 `idle()` 判定函数归纳的一个中间态, 图里为便于理解才画出。
- [推断] "page 对 worker 的 hold 经 server 中继" —— 依据 `apps/roam/docs/base.md:8-14` 的示意图 ("relays clients' holds and calls") 和路由代码形状, 没追到中继的具体实现文件。
- 未验证: `transcript` 插件的 live store / 行重建、`search` 的索引、`backup` 对 worker store 的同步细节 (`docs/sessions.md` 的相应章节本章没展开)。
- 未验证: 与 `docs/names.md` 中"页面地址"相关的 `?app=` / `?modal=` 路由解析代码 (`src/things/destination.ts`, `modal-routes.ts` 等) 没读源码, 仅引文档。
- 未验证: `pi-roam migrate` 的实际转换规则 (`src/migrate/reset-rules.ts`、`convert-store.ts`) 没读, 只写了文档与 `migrate.ts` 头注释所述的流程; 也没有用旧数据实跑。
- 与已有笔记的关系: `notes/mac-install.md` 记录 mac 上 pi-roam 装在 `Application Support/Pi/Install`, 而 `docs/install.md` 示意的目录名是小写 `install/` (`apps/roam/docs/install.md:243-246`); macOS 默认大小写不敏感, 视为同一目录, 未在机器上核对。
