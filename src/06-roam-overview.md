# 06 pi roam 总览与架构 (roam 是什么, 和 CLI 栈什么关系)

> 对应源码: `earendil-works/pi@v1.12.0` (SHA 145f6b3) · 本章状态: 已读 `apps/roam` 的 README / docs / `src/` 入口与 manifest; `plugins/` 只读目录与 README, 各插件内部见 06.3 / 06.4

## 作用

**结论先行**: pi roam 不是 pi CLI 的"远程版", 而是同一个 monorepo 里**另起的一条栈**: 一台机器上跑一个常驻 server (称 "a Pi"), 每个 session 一个 worker 进程, 其余功能全是插件 (plugin), 底座是 Chord (对象/插件运行时) 和 Durable (可恢复 agent harness) [确认] (`apps/roam/README.md:3-6`, `apps/roam/docs/README.md:3-11`)。

- **"One Pi per person"**: 每个人在自己机器上跑一个 Pi, 数据落在那台机器上; 别人通过邀请链接登录同一个 Pi, 一个 Pi 里可以有多人、多 group [确认] (`apps/roam/docs/pi-roam.md:6-18`)。Pi 一词有两层含义: session 里的 agent, 以及每个人的那份 Pi Roam 安装 [确认] (`apps/roam/docs/pi-roam.md:9-10`)。
- **一个 session 一个 worker**: session 的 agent 在独立 Node 进程里跑, 与 server 之间走 IPC 链路; worker 空闲 5 分钟自行退出 [确认] (`apps/roam/README.md:148-154`, `apps/roam/src/server.ts:318`)。细节见 [06.1](06-1-roam-sessions-process.md)。
- **除一个很小的 base 外全是插件**: apps、thing 的种类 (kind)、agent 的工具与 prompt、machine、模型 provider 都是插件; 内置插件名以 `pi.` 开头 [确认] (`apps/roam/docs/pi-roam.md:17-18`, `apps/roam/docs/pi-roam.md:61-63`)。插件机制见 [06.3](06-3-roam-plugins.md), Chord / Durable / env / codemode 见 [06.4](06-4-roam-packages.md)。
- **产品定位**: 官方文档自称 "experimental agentic operating system and platform" [确认] (`apps/roam/docs/pi-roam.md:6-7`); 要求 Node >= 26.15.1 [确认] (`apps/roam/package.json:129-131`), 页面需要支持 Navigation API 的浏览器 [确认] (`apps/roam/README.md:5-6`)。
- 本章回答三个问题: (1) roam 由哪些进程和目录组成; (2) 与 CLI 栈 (`coding-agent`) 共用什么、不共用什么; (3) 怎么装、怎么跑。

## 关键文件

| 文件:行号 | 职责 | 标注 |
|---|---|---|
| `apps/roam/README.md:3-6` | 一句话定位: 每人一个 Pi, 每 session 一个 worker, 命令 `pi-roam` | [确认] |
| `apps/roam/docs/README.md:3-16` | 三个 host (server / worker / page)、things 层、"p4" 是开发代号的改名说明 | [确认] |
| `apps/roam/docs/pi-roam.md:1-80` | 给 Pi 内 agent 读的概念总览: place / thing / role / session / app / plugin | [确认] |
| `apps/roam/package.json:11-13` | `bin`: `pi-roam` → `dist/pi-roam.js` | [确认] |
| `apps/roam/package.json:132-167` | 运行时依赖: chord / durable / env / pi-ai / codemode / mcp / schema / pi-images | [确认] |
| `apps/roam/src/app.ts:13-20` | 三种 principal: person / worker / server | [确认] |
| `apps/roam/src/app.ts:38-65` | `KINDS`: 三种 facet 的平台与 host package (server / worker 是 node, web 是 browser) | [确认] |
| `apps/roam/src/server.ts:327` | `startServer`: server 进程的引导 | [确认] |
| `apps/roam/src/server.ts:477-478` | server 的 Chord host, 地址 `Server()` | [确认] |
| `apps/roam/src/server.ts:642-662` | 按 `Session` 地址路由到 worker, `resolve` 里 `startWorker` | [确认] |
| `apps/roam/src/worker.ts:218-229` | worker 的 Chord host, 地址 `Session({ session })`, 连到 server | [确认] |
| `apps/roam/src/supervisor.ts:1-22` | supervisor: 后台 server 的守护进程 | [确认] |
| `apps/roam/src/bin.ts:94-170` | `pi-roam` 命令清单 (USAGE 文本) | [确认] |
| `apps/roam/plugins/package.json:1-11` | 内置插件是**一个** repository, `chord.plugins: ["*"]` | [确认] |
| `apps/roam/docs/install.md:1-33` | 终端安装 (标注 planned): `curl … \| sh`, 两种模式 | [确认] |
| `apps/roam-mac/README.md:1-8`, `apps/roam-windows/README.md:1-8` | 原生 app: 只是一个套着页面的窗口 | [确认] |

## 依赖

**向内 (roam 依赖谁)** [确认] (`apps/roam/package.json:132-167`, `apps/roam/package.json:176-181`):

- `@earendil-works/chord`, `pi-durable`, `pi-env`: Roam 栈核心 (见 06.4)。
- `pi-ai`, `pi-schema`, `pi-mcp`, `pi-codemode`: **与 CLI 栈共用**的包。
- `pi-images` (0.1.1, 不在本仓库 `packages/` 下) 以及前端的 React 19 / Elanor 系列 / CodeMirror / shiki 等; `pi-telemetry` 只在 devDependencies。
- **不依赖** `pi-agent-core`, `pi-coding-agent`, `pi-tui`: 在 `apps/roam` 的 TypeScript 源码里 grep 这三个包名, 只命中插件注释里的"从 CLI 抄来"的说明 (如 `apps/roam/plugins/terminals/terminal-palette.ts:5`、`apps/roam/plugins/model-tools/model-calls.ts:6`), 没有 import [确认]。
- 反向: `packages/coding-agent`、`agent`、`tui` 的 `src/` 里没有引用 `chord` / `pi-durable` / `pi-roam` [确认] (grep 无命中)。

**向外**: `apps/roam-mac`、`apps/roam-windows` 是原生壳, 通过本机 socket / 命名管道和 `pi-roam list --json` 与 Pi 通信, 自己不启动页面逻辑 [确认] (`apps/roam-mac/README.md:1-8`, `apps/roam-windows/README.md:14-15`)。

**外部服务**: Radius (Earendil 的账号 / 远程接入 / 机器登记服务) 是**可选**的: 不接 Radius 一切退回 Pi 自己的地址 [确认] (`apps/roam/docs/radius-sharing.md:1-6`)。`pi-roam login --radius` 走 Radius 设备码登录 [确认] (`apps/roam/src/bin.ts:103-110`)。

## 结构与流程

### 总架构图

一个 Pi = 一份数据目录 + 若干进程。`pi-roam` 命令不走 HTTP, 走数据目录里的 `server.sock` (信任边界是 OS 用户) [确认] (`apps/roam/README.md:130-132`); 浏览器与 app 走 `/chord` WebSocket [确认] (`apps/roam/src/server.ts:505`); server 到 worker 走每个 worker 一条 IPC 链路 [确认] (`apps/roam/docs/base.md:8-14`)。

```mermaid
flowchart TB
  subgraph clients["客户端"]
    PG["浏览器页面 (web facet)"]
    APP["macOS / Windows app (套壳)"]
    CMD["pi-roam 命令"]
  end
  subgraph pi["一个 Pi (一台机器上的一份安装)"]
    SUP["supervisor 守护进程"]
    SRV["server 进程 Server()"]
    SS[("server 的 store.sqlite")]
    subgraph wk["每个 session 一个 worker 进程"]
      W1["worker Session(s1)"]
      W2["worker Session(s2)"]
    end
    WS[("每个 worker 自己的 store.sqlite")]
  end
  PLG["插件: 同一份代码按 server / worker / web 三个 facet 加载"]
  PG -- "WebSocket /chord" --> SRV
  APP -- "套着同一个页面" --> PG
  CMD -- "server.sock" --> SRV
  CMD -- "supervisor.sock" --> SUP
  SUP -- "fork + 崩溃重启" --> SRV
  SRV -- "IPC 链路 + 按需 fork" --> W1
  SRV -- "IPC 链路 + 按需 fork" --> W2
  SRV --- SS
  W1 --- WS
  PLG -.-> SRV
  PLG -.-> W1
  PLG -.-> PG
```

各部分的证据:

- **server**: `startServer` 先拿 `server.sock` 当锁, 再开 `<data>/server/store.sqlite`, 建 Chord host (`address: Server()`), 起 HTTP (`/chord`), 再加载插件 [确认] (`apps/roam/src/server.ts:327`, `apps/roam/src/server.ts:407`, `apps/roam/src/server.ts:477-505`, `apps/roam/src/server.ts:815`)。
- **worker**: 由 runner 插件 fork; 先取 session 的 `processLock`, 再开 `<dir>/store.sqlite` 并创建 host (`address: Session({ session })`), 把 IPC 当作到 server 的 link, 然后加载 worker facet 的插件 [确认] (`apps/roam/src/worker.ts:116-144`, `apps/roam/src/worker.ts:209-229`)。
- **路由**: server 用 `host.route(Session, …)` 把"对某个 session 的 worker 的 hold"解析成"启动 (或复用) 该 worker", 准入由 `admitRoute` 决定: server 自己总是放行, worker 之间互相不可达, 人要有 `SessionAccess` [确认] (`apps/roam/src/server.ts:642-662`, `apps/roam/src/server.ts:1276-1289`)。
- **supervisor**: detached 进程, 把 server 当子进程, 崩溃后按 1 s 起指数退避重启 (上限 30 s); 一个数据目录一个 [确认] (`apps/roam/src/supervisor.ts:1-8`, `apps/roam/src/supervisor.ts:36`)。
- **principal**: 只表示身份 (`person` / `worker` / `server`), 不含权限; 权限是数据, 由 things 层的角色表决定 [确认] (`apps/roam/src/app.ts:13-20`, `apps/roam/docs/base.md:48-54`)。

### 三个 host, 同一份插件

一个插件是一个带 `plugin.json` 的目录, 可以按 `server.ts` / `worker.ts` / `web.tsx` 三个 facet 分别在三类 host 上加载; 插件只通过 API (`@earendil-works/pi-roam/v1*`) 引用 base [确认] (`apps/roam/docs/README.md:3-9`, `apps/roam/src/app.ts:38-65`)。

| host | 进程 | facet 文件 | 以谁的身份行事 | 证据 |
|---|---|---|---|---|
| server | 每个 Pi 一个 | `server.ts` | 受信的 server 代码 | `apps/roam/docs/target-api.md:75-79` [确认] |
| worker | 每个 session 一个 | `worker.ts` | 该 session 的 agent | `apps/roam/docs/target-api.md:75-79` [确认] |
| page | 浏览器 | `web.tsx` | 已登录的那个人 | `apps/roam/docs/target-api.md:75-79` [确认] |

### 两条栈的关系

```mermaid
flowchart LR
  subgraph shared["共用"]
    SCH["pi-schema"]
    TEL["pi-telemetry"]
    AI["pi-ai"]
    CM["pi-codemode"]
    MCP["pi-mcp"]
  end
  subgraph cli["CLI 栈"]
    AG["pi-agent-core"]
    TUI["pi-tui"]
    CA["pi-coding-agent  (二进制 pi)"]
  end
  subgraph roam["Roam 栈"]
    CH["chord"]
    DU["pi-durable"]
    EN["pi-env"]
    RO["apps/roam  (二进制 pi-roam)"]
  end
  AG --> AI
  CA --> AG
  CA --> TUI
  CA --> CM
  CA --> MCP
  CH --> SCH
  CH --> TEL
  DU --> CH
  DU --> AI
  DU --> CM
  EN --> CH
  EN --> DU
  RO --> CH
  RO --> DU
  RO --> EN
  RO --> AI
  RO --> CM
  RO --> MCP
  AI --> SCH
  AI --> TEL
  MCP --> SCH
```

边来自各 `package.json` 的依赖: `chord` 依赖 schema + telemetry (`packages/chord/package.json:162-164`); `durable` 依赖 chord / ai / codemode / images / schema / telemetry (`packages/durable/package.json:185-191`); `env` 依赖 chord + durable (`packages/env/package.json:48-50`); `agent` 依赖 ai + schema (`packages/agent/package.json:25-27`); `coding-agent` 依赖 agent / ai / codemode / mcp / schema / tui (`packages/coding-agent/package.json:43-49`); roam 见上节 [确认]。

要点: **agent 循环有两套实现**。CLI 栈的循环在 `pi-agent-core`; Roam 的循环是 Durable (session 的 conversation、模型轮次、工具调用先落盘再显示, 进程挂了可从落盘处恢复) [确认] (`packages/durable/README.md:1-5`)。Roam 在 worker 里用 `Harness.open` 打开 Durable, 并让每个模型请求的 `User-Agent` 以 `pi-roam` 结尾 [确认] (`apps/roam/plugins/harness/runtime.ts:478-488`)。因此第 2 章讲的 CLI 钩子 (extension hooks) 和 roam 的 harness part / hooks 是**两套机制**, 见 [06.2](06-2-roam-harness.md)。

### 目录结构 (`apps/roam/`)

| 目录 | 内容 | 证据 |
|---|---|---|
| `src/` | base: 只放"插件加载前必须存在"的东西; 改它要重启 | `apps/roam/README.md:177-182` [确认] |
| `src/bin.ts`, `server.ts`, `worker.ts`, `supervisor.ts` | 命令 / server / worker / 守护进程的入口 | `apps/roam/README.md:177-178` [确认] |
| `src/files.ts`, `local-socket.ts` | Pi 的目录布局; `server.sock` / `supervisor.sock` (锁 + 命令通道) | `apps/roam/README.md:178-179` [确认] |
| `src/app.ts` | Pi Roam 是什么: API 名、facet 种类、principal | `apps/roam/README.md:179-180` [确认] |
| `src/api/v1/` | 插件能 import 的 API (7 个入口文件 + 子目录) | `apps/roam/docs/base.md:561-600` [确认] |
| `src/things/` | things 层: kind / workspace / 人与组 / tick / World / 列表 / 页面 registry (`ls` 共 207 项) | `apps/roam/README.md:180-182` [确认] |
| `src/config/`, `src/plugin-sources/`, `src/plugin-kit/`, `src/migrate/` | 配置读取 / 插件来源 (npm, git, 目录) / `plugin new` 脚手架 / 数据迁移 | `apps/roam/docs/base.md:31`, `apps/roam/docs/base.md:443-460` [确认] |
| `src/web/` | 页面 base (`PageRoot`、命令与按键等) | `apps/roam/docs/base.md:45` [确认] |
| `plugins/` | 内置插件, 一个 repository、44 个子目录 (如 `runner` `sessions` `harness` `transcript` `coding` `tools` `providers` `environments` `control` `sign-in` `radius`…) | `apps/roam/plugins/package.json:1-11`, `apps/roam/README.md:183-200` [确认] |
| `docs/` | 一手文档; 从 `docs/README.md` 的"按任务读哪些文档"开始 | `apps/roam/docs/README.md:22-27` [确认] |
| `test/`, `bench/` | base 的测试与基准; 插件的测试在各自 `test/` | `apps/roam/docs/README.md:213-216` [确认] |
| `examples/`, `schemas/`, `config/`, `scripts/` | `plugin new` 的产物样例 / JSON schema / 第三方插件用的 tsconfig 与 biome 基线 / 构建脚本 | `apps/roam/package.json:78-90`, `apps/roam/docs/README.md:132-133` [确认] |

### 数据放哪

Pi 把四类文件分开放 (macOS 用 Apple 目录, Linux 用 XDG), 每个 Pi 一套, 默认 Pi 叫 `default`、默认端口 8799、默认只监听 `127.0.0.1` [确认] (`apps/roam/README.md:48-57`, `apps/roam/src/files.ts:69`, `apps/roam/README.md:84`):

| 类 | 内容 | Linux 路径 |
|---|---|---|
| config | `pi.json`、自己的 `plugins/` (人写的, Pi 只读不写) | `$XDG_CONFIG_HOME/pi/server/<name>` |
| data | store、登录态、socket、`plugin-sources/`、`plugin-copies/` | `$XDG_DATA_HOME/pi/pis/<name>` |
| state | `logs/server.log` | `$XDG_STATE_HOME/pi/pis/<name>` |
| cache | Node 编译缓存 | `$XDG_CACHE_HOME/pi/pis/<name>` |

agent 自己用的文件 (`AGENTS.md`、`mcp.json`、`skills/`、`prompts/`) 在每台 agent 干活的机器的 `~/.config/pi` 下 [确认] (`apps/roam/docs/pi-roam.md:48-50`)。

### 命令与安装形态

`pi-roam` 的子命令: 不带参数 (后台启动)、`login` / `logout`、`server` (前台)、`status`、`stop`、`restart`、`apply`、`list`、`paths`、`config [check]`、`plugin new|check|on|off|list|install|remove|update|check-updates|sources`、`restore`、`migrate` [确认] (`apps/roam/src/bin.ts:94-170`)。`restart` 是"换新版本"的唯一方式, 允许从 Pi 内 agent 的 shell 里调用 (靠 helper 进程脱离 worker 的进程树) [确认] (`apps/roam/docs/base.md:145-161`)。

三种装法 (都只写概况):

1. **从 checkout 跑**: `node --conditions=source … apps/roam/src/bin.ts`, 开发循环见 [06.2](06-2-roam-harness.md) 的 developing 一节 [确认] (`apps/roam/docs/developing.md:14-35`)。
2. **终端安装** (文档标 planned): `curl -fsSL https://pi.dev/roam/install.sh | sh`; 默认装 Node + pi-env + Pi Roam 并把 `pi-roam` 链进 `~/.local/bin`; `--machine` 只装 pi-env 守护进程 [确认] (`apps/roam/docs/install.md:1-33`, `apps/roam/docs/install.md:241-262`)。
3. **原生 app**: macOS 版 (SwiftUI + WebView, macOS 26.2+, 仅 Apple Silicon) 和 Windows 版 (WinUI 3 + WebView2) 都只是显示某个 Pi 页面的窗口; Mac 版自带一份 runtime, 不往 PATH 放 `pi-roam` [确认] (`apps/roam-mac/README.md:1-8`, `apps/roam/docs/migrate.md:70-72`, `apps/roam-windows/README.md:1-8`)。Windows 版**从不自己启动 Pi** [确认] (`apps/roam-windows/README.md:14-15`)。

### 概念速查 (pi-roam.md 的骨架)

- **place / thing**: workspace 是"地方", 最顶层叫 Global (代码里叫 root); thing 是某个 kind 的一条记录 (文档、指令、SSH 主机、模型 provider 登录…), 住在某个 workspace [确认] (`apps/roam/docs/pi-roam.md:20-28`, `apps/roam/docs/names.md:11-23`)。
- **role**: Viewer < Participant < Editor < Admin (或 None); 某处的 role 向下继承, Private 的地方例外; 各 kind 的 tick (Read / Write / Use…) 各自写明"从哪个 role 起有" [确认] (`apps/roam/docs/pi-roam.md:30-35`)。
- **session**: 一个叶子 workspace, 里面是主 agent 和它起的 subagent, 各有自己的 conversation; session 的 agent 是该 session 的 Editor、对"上面传下来的东西"最多是 Participant [确认] (`apps/roam/docs/pi-roam.md:37-52`)。注意 Roam 里 "session" 和 "sign-in" 是两回事, 登录叫 sign-in [确认] (`apps/roam/docs/names.md:11-20`)。
- **code mode**: agent 的大部分工具藏在 code mode 后面, 用 `api("<namespace>")` 查工具、在脚本里调用 [确认] (`apps/roam/docs/pi-roam.md:45-47`)。
- **app**: 占满页面的东西 (Home、Coding, 以及插件加的) [确认] (`apps/roam/docs/pi-roam.md:54-57`)。

## 取舍与坑

- **base / plugin 的分界决定了"改什么要重启"**: 改插件文件 `pi-roam apply` 就热更新 (server、运行中的 worker、页面一起重载, 在跑的调用用旧代码跑完); 改 `src/` 或 Chord 属于 base, apply 只会提示 "restart needed" [确认] (`apps/roam/docs/base.md:278-290`)。
- **改名遗留**: 开发代号 "p4" 已改为 pi-roam, 但线上值 / 存储值 / 代码名 (`PiRoamPrincipal`) 里仍有 `p4`, base 路由同时挂在 `/_pi-roam/` 和旧的 `/_p4/` 下, 为的是兼容旧桌面 app [确认] (`apps/roam/docs/README.md:13-16`, `apps/roam/src/app.ts:133-141`)。读源码时看到 `p4` 不必惊讶。
- **Windows 仍在进行中**: README 说每条命令都会先提示 "Pi Roam on Windows is in progress", 且 SSH host 在 Windows 上被拒绝 [确认] (`apps/roam/README.md:134-137`)。
- **首版数据重置**: 首个正式版把所有存储定义重置为 version 1, 之前的 Pi 要先 `pi-roam migrate` 才能启动, 见 [06.1](06-1-roam-sessions-process.md) [确认] (`apps/roam/docs/migrate.md:1-8`)。
- **文档体量**: `apps/roam/docs` 共约 2.6 MB, 其中 `target-api.md` 1.2 MB、`things-decisions.md` 约 370 KB、`recipes.md` 约 230 KB; 官方 README 明确要求"不要整篇读" `target-api.md` 与 `things-decisions.md` [确认] (`apps/roam/docs/README.md:22-24`)。

## 未验证与推断

- 未验证: 终端安装脚本 `https://pi.dev/roam/install.sh` 的实际内容与线上状态 —— 文档自己标了 "planned", 本章只引用 `docs/install.md` 对它的描述, 没有下载或执行。
- 未验证: 页面 (`src/web/`、各插件 `web.tsx`) 的运行效果, 没起浏览器; "Chrome 102 / Safari 26.2 / Firefox 147" 的浏览器下限只引自 README, 未实测 (`apps/roam/README.md:5-6`)。
- [推断] "roam 是 CLI 的并列产品而非上层封装" —— 依据: 包依赖图里 `apps/roam` 不依赖 `pi-agent-core` / `pi-coding-agent` / `pi-tui`, 且二者 agent 循环实现不同; 官方有没有"路线图上会合并"的说法没读到。
- [推断] `plugins/` 下 44 个子目录就是 44 个内置插件 —— 依据: `ls -d plugins/*/` 的计数加 `plugins/package.json` 的 `"*"` 通配; 未逐个核对每个目录都有 `plugin.json`。
- 未验证: Radius 一侧的实现 (账号、远程接入、机器登记) 不在本仓库, 本章只写 roam 侧对它的调用点。
- 与已有笔记的关系: `notes/overview.md` 曾把"roam 源码仓库位置"列为待查 (当时 `earendil-works/pi-roam` 返回 404), 现已确认在 monorepo 的 `apps/roam` (`apps/roam/package.json:2-10`); 笔记里"roam 与 Durable 的关系待核实"也已确认: roam 直接依赖并在 worker 里运行 Durable (`apps/roam/package.json:132-167`, `apps/roam/plugins/harness/runtime.ts:478-488`)。
