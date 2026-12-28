# 01 总览与包分层

> 对应源码: `earendil-works/pi@v1.12.0` (145f6b3) · 本章状态: 已读 (各包 `package.json` 与 README 逐个读; 包内部实现只读到入口)

本章回答: **这个 monorepo 里有哪些包、分成几条栈、谁依赖谁、装出来的二进制各是什么**。

## 作用

结论先行:

1. 仓库里实际是**两条互相独立的栈**, 只共用底层几个包。**CLI 栈**产出 `pi` 命令 (终端 coding agent); **Roam 栈**产出 `pi-roam` 命令 (多人共享的 web / 桌面工作空间服务端)。两条栈的 `package.json` 里**没有互相依赖**: `pi-coding-agent` 不依赖 `chord` / `pi-durable` / `pi-env`, `pi-roam` 不依赖 `pi-agent-core` / `pi-coding-agent` / `pi-tui` [确认: `packages/coding-agent/package.json:43-50`, `apps/roam/package.json:138-153`]。
2. 共用的是四个"基础件": `pi-schema` (JSON Schema 校验)、`pi-telemetry` (遥测契约)、`pi-ai` (统一 LLM API)、`pi-codemode` (QuickJS 沙箱脚本)。`pi-mcp` 两边都用 [确认: 同上, 加 `packages/durable/package.json:186-191`]。
3. 两条栈的 **agent 循环是各写各的**: CLI 栈用 `pi-agent-core` 的 `runLoop` (见 [02](02-dataflow-hooks.md)), Roam 栈用 `pi-durable` 的 harness; `pi-durable` 不依赖 `pi-agent-core`, 它的源码注释里只是说"和 pi-agent-core 的 agent loop 一样记录请求的 thinking level" (`packages/durable/src/harness/generation.ts:850`) [确认: 依赖; 两套循环的行为差异未对比]。
4. `pi` 的文档与 README 把自己定位为 "minimal, extensible agent harness" (`README.md:15`); 默认不带子 agent 与 plan mode, 靠 extensions / skills / prompt templates / themes 扩展 (`README.md:17-19`) [确认]。

## 关键文件

| 文件:行号 | 职责 | 标注 |
|---|---|---|
| `package.json:5-10` | 根 workspaces: `packages/*`、`apps/*` 与三个 extension 示例 | [确认] |
| `package.json:14` | 根 `build` 的顺序: telemetry → schema → chord → tui → codemode → mcp → ai → durable → env → agent → coding-agent (这是拓扑序的旁证) | [确认] |
| `packages/coding-agent/package.json:9-11` | `pi` 二进制 → `dist/bundle/cli.js` | [确认] |
| `apps/roam/package.json:11-13` | `pi-roam` 二进制 → `dist/pi-roam.js` | [确认] |
| `packages/ai/package.json:64-66` | `pi-ai` 二进制 → `dist/cli.js` | [确认] |
| `packages/coding-agent/src/cli.ts:5-6` / `packages/coding-agent/src/main.ts:111-121` | `pi` 的入口与模式选择 | [确认] |
| `apps/roam/src/bin.ts:1-40` | `pi-roam` 命令入口 (先做 Node 版本守卫, 再解析子命令) | [确认] |
| `packages/chord/README.md:1-12` | Chord: 跨进程对象运行时 | [确认] |
| `packages/durable/README.md:1-10` | Pi Durable: 可恢复 agent harness (标注 Experimental) | [确认] |
| `apps/roam/docs/README.md:1-12` | Roam 总览: 一人一个 Pi、每 session 一个 worker、一切皆插件 | [确认] |
| `AGENTS.md:1-60` | 开发规则 (本章只引用其中与分层相关的几条) | [确认] |

## 依赖

### 包清单与职责

版本 `1.12.0` 对应 `packages/*/package.json` 的 `version` 字段, 内部依赖全部 pin 到同一版本 (lockstep) [确认: 例如 `packages/agent/package.json:26-27`]。

| 包 (npm 名) | 目录 | 一句话职责 | 内部依赖 | 二进制 | 标注 |
|---|---|---|---|---|---|
| `@earendil-works/pi-schema` | `packages/schema` | JSON Schema 构造与校验, 编译成闭包, 不用 `eval` (`packages/schema/README.md:3-5`) | 无 | - | [确认] |
| `@earendil-works/pi-telemetry` | `packages/telemetry` | 厂商中立的遥测契约与带类型 schema 工具 (`packages/telemetry/README.md:3-5`) | 无 | - | [确认] |
| `@earendil-works/pi-ai` | `packages/ai` | 统一 LLM API: provider 与模型目录、鉴权、token/成本统计 (`packages/ai/README.md:3`) | schema, telemetry (`packages/ai/package.json:86-87`) | `pi-ai` | [确认] |
| `@earendil-works/pi-agent-core` | `packages/agent` | 有状态 agent: 循环、工具执行、事件流 (`packages/agent/README.md:3`) | ai, schema (`packages/agent/package.json:26-27`) | - | [确认] |
| `@earendil-works/pi-tui` | `packages/tui` | 终端 UI 框架, 差分渲染 (`packages/tui/README.md:3`) | 无 (只有 3 个外部依赖, `packages/tui/package.json:54-58`) | - | [确认] |
| `@earendil-works/pi-mcp` | `packages/mcp` | 独立的 MCP 客户端, 不依赖官方 MCP SDK (`packages/mcp/README.md:3`) | schema (`packages/mcp/package.json:59`) | - | [确认] |
| `@earendil-works/pi-codemode` | `packages/codemode` | 在 QuickJS (WASM) 里跑模型写的 JS, 唯一能力是调用注入的工具 (`packages/codemode/README.md:3`) | 无 | - | [确认] |
| `@earendil-works/pi-coding-agent` | `packages/coding-agent` | `pi` CLI: 内置工具、session、compaction、扩展、四种运行模式 (`packages/coding-agent/package.json:4`) | agent-core, ai, codemode, mcp, schema, tui (`:44-49`) | `pi` | [确认] |
| `@earendil-works/chord` | `packages/chord` | 跨进程对象运行时: 契约、reference、documents、插件热重载 (`packages/chord/README.md:3-12`) | schema, telemetry (`packages/chord/package.json:163-164`) | - | [确认] |
| `@earendil-works/pi-durable` | `packages/durable` | 持久化 agent harness: 回合先落存储再展示, 崩溃后可续 (`packages/durable/README.md:3`) | chord, ai, codemode, schema, telemetry, **pi-images** (外部) (`packages/durable/package.json:186-191`) | - | [确认] |
| `@earendil-works/pi-env` | `packages/env` | Durable 的远程执行环境: 经 SSH 的 Rust 守护进程 + `RemoteExecutionEnv` (`packages/env/README.md:3-9`) | chord, durable (`packages/env/package.json:49-50`) | - | [确认] |
| `@earendil-works/pi-roam` | `apps/roam` | Pi Roam 服务端与 `pi-roam` 命令, 内置插件在 `plugins/` (`apps/roam/README.md:3-8`) | chord, ai, codemode, durable, env, mcp, schema, **pi-images / design-tokens / elanor-\*** (外部) (`apps/roam/package.json:139-152`) | `pi-roam` | [确认] |
| `@earendil-works/pi-evals` | `packages/evals` | coding agent 的行为评测 (vitest-evals); `"private": true` (`packages/evals/package.json:4`) | ai, coding-agent (`:15-16`) | - | [确认] |

补充 (均 [确认]):

- `pi-images` 是**仓库外**的 npm 包 (`@earendil-works/pi-images@0.1.1`), 只在 `package-lock.json` 里作为 registry 依赖出现 (`package-lock.json:1306-1308`); 仓库里没有它的源码目录。`packages/durable` 还把它的路径子导出为 `./images/pi-images` (`packages/durable/package.json:69-85`) [确认]。它的内部实现不在本书范围。
- `apps/roam` 另有 `design-tokens`、`elanor-*` 系列 UI 依赖 (`apps/roam/package.json:140-145`), 同样是仓库外包 [确认]。
- `apps/roam-mac` 与 `apps/roam-windows` 是**原生壳**: 前者 SwiftUI + `WebView` (macOS 26.2+, 仅 Apple Silicon), 后者 C# / WinUI 3 + WebView2; 它们把默认 Pi 的页面装进原生窗口, 不是 npm 包 (`apps/roam-mac/README.md:1-9`, `apps/roam-windows/README.md:1-9`) [确认]。
- Node 版本要求不同: CLI 栈 `>=22.19.0` (`packages/coding-agent/package.json:96`), `apps/roam` `>=26.15.1` (`apps/roam/package.json:130`) [确认]。

### 包依赖图

```mermaid
flowchart BT
    subgraph base["共用基础件"]
        schema["pi-schema"]
        telemetry["pi-telemetry"]
        ai["pi-ai"]
        codemode["pi-codemode"]
        mcp["pi-mcp"]
    end
    subgraph cli["CLI 栈 (pi)"]
        tui["pi-tui"]
        agent["pi-agent-core"]
        coding["pi-coding-agent"]
        evals["pi-evals (private)"]
    end
    subgraph roam["Roam 栈 (pi-roam)"]
        chord["chord"]
        durable["pi-durable"]
        env["pi-env"]
        roamapp["apps/roam: pi-roam"]
    end
    ai --> schema
    ai --> telemetry
    mcp --> schema
    agent --> ai
    agent --> schema
    coding --> agent
    coding --> ai
    coding --> codemode
    coding --> mcp
    coding --> schema
    coding --> tui
    evals --> ai
    evals --> coding
    chord --> schema
    chord --> telemetry
    durable --> chord
    durable --> ai
    durable --> codemode
    durable --> schema
    durable --> telemetry
    env --> chord
    env --> durable
    roamapp --> chord
    roamapp --> durable
    roamapp --> env
    roamapp --> ai
    roamapp --> codemode
    roamapp --> mcp
    roamapp --> schema
```

箭头方向 = "依赖于"(自下而上, 被依赖者在下)。图按各 `package.json` 的 `dependencies` 手工整理 [确认: 边的来源见上表]; 外部包 (`pi-images`、`elanor-*` 等) 与 `apps/roam` 对 `pi-telemetry` 的 devDependency (`apps/roam/package.json:177`) 未画。

### 与 AGENTS.md 的关系

`AGENTS.md` 里与分层相关的约束: 内部与注册表依赖都 pin 精确版本 (`AGENTS.md:76`); 源码用"可擦除的 TypeScript 语法"以便 Node strip-only 模式直接运行 (`AGENTS.md:28`); `packages/ai/src/models.generated.ts` 不许手改, 要改 `packages/ai/catalog/` 再生成 (`AGENTS.md:32`)。`npm run check` 覆盖 `packages/*` 与 `apps/roam` (`AGENTS.md:54`) [确认]。

## 结构与流程

### CLI 栈: `pi` 的装配

```mermaid
flowchart LR
    bin["bin: pi"] --> cli["cli.ts: setupCli, main"]
    cli --> main["main.ts: 解析参数, 选 AppMode"]
    main --> rt["AgentSessionRuntime + createAgentSession (sdk.ts)"]
    rt --> sess["AgentSession"]
    sess --> core["Agent (pi-agent-core)"]
    core --> aiapi["pi-ai: provider 适配器"]
    sess --> ext["ExtensionRunner"]
    sess --> sm["SessionManager (jsonl)"]
    main --> m1["InteractiveMode (pi-tui)"]
    main --> m2["runPrintMode (print / json)"]
    main --> m3["runRpcMode"]
    m1 --> sess
    m2 --> sess
    m3 --> sess
    sess --> codemode["codemode 工具 (pi-codemode)"]
    sess --> mcpc["MCP 服务器 (pi-mcp)"]
```

- 入口: `pi` → `dist/bundle/cli.js` (`packages/coding-agent/package.json:9-11`), 对应源码 `cli.ts` 先 `setupCli()` 再 `main(argv)` (`packages/coding-agent/src/cli.ts:5-6`) [确认]。`dist/bundle` 来自 `build:unbundled` 之后的 `build-coding-agent-bundle.mjs` (`packages/coding-agent/package.json:33-34`) [确认: 脚本名; 打包细节未读]。
- 模式选择: `--mode rpc|json` 优先; 否则 `--print` 或 stdin/stdout 不是 TTY → print; 其余 interactive (`packages/coding-agent/src/main.ts:111-121`)。三种模式在 `:1046`、`:1049`、`:1087` 分发, **共用同一个 `AgentSession`** [确认]。`AgentSession` 之后的一次输入如何流动见 [02](02-dataflow-hooks.md)。
- 内置工具在 `packages/coding-agent/src/core/tools/` (`read` / `write` / `edit` / `bash` / `find` / `grep` / `ls`, 另有 powershell 与渲染) [确认: 目录清单]。`pi-codemode` 以内置 `codemode` 工具的形式接入 (`packages/coding-agent/src/extensions/codemode/tool.ts`), `pi-mcp` 经 `packages/coding-agent/src/core/mcp-servers.ts` 接入 [确认: 文件存在与 import; 工具列表是否默认启用 未验证]。
- `pi-ai` 自带的 `pi-ai` 命令 (`packages/ai/package.json:64-66`) 是库的 CLI, 与 `pi` 无关 [确认: bin 声明; 其功能未读]。

### Roam 栈: `pi-roam` 的装配

- 命令: `pi-roam` → `dist/pi-roam.js` (`apps/roam/package.json:11-13`), 源码 `apps/roam/src/bin.ts` 第一件事是 `import "./minimum-node.ts"` 做 Node 版本守卫 (`:6`) [确认]。子命令包括 `start / login / logout / server / status / stop / restart / apply / list / paths / config / plugin ...` (`apps/roam/README.md:13-60`) [确认]。
- 形态: "一人一个 Pi": 一台机器上一个 server, **每个 session 一个 worker 进程**, 其余功能都是插件; 插件作为 facets 跑在三个宿主上 (server / session worker / 页面) (`apps/roam/docs/README.md:3-9`) [确认]。内置插件在 `apps/roam/plugins/` (40 余个目录, 如 `coding`、`sessions`、`terminals`、`mcp`、`subagents`、`radius`、`ssh`、`backup` 等) [确认: 目录清单; 各插件职责未逐个读]。
- 下层: Chord 提供跨进程对象与插件热重载, Durable 提供 agent 运行时, pi-env 提供远程执行 (`apps/roam/docs/README.md:3-5`, `packages/env/README.md:3-9`) [确认]。
- 细节在 [06 pi roam](06-roam-overview.md) 及其子章。

### 谁在用谁 (一眼看懂的口诀)

| 想改的东西 | 去哪个包 |
|---|---|
| provider / 模型 / 鉴权 | `pi-ai` (`packages/ai/src/api/*` 适配器, `providers/*` 目录) |
| agent 循环 / 工具执行语义 | CLI: `pi-agent-core` (`packages/agent/src/agent-loop.ts`); Roam: `pi-durable` (`packages/durable/src/harness/`) |
| `pi` 的命令、session、compaction、扩展事件 | `pi-coding-agent` (`packages/coding-agent/src/core/`) |
| 终端渲染 | `pi-tui` (`packages/tui/src/tui.ts`) |
| Roam 的页面 / 插件 / 命令 | `apps/roam` |

[推断: 此表由上文各条整理, 各行目录均读过存在, "该改哪"是经验判断]

## 取舍与坑

- **两套 agent 循环并存**: 改 CLI 的循环语义不影响 Roam, 反之亦然; 但共用的 `pi-ai` 变更会同时影响两边 [确认: 依赖关系; "影响"为推断]。读源码时先分清自己在哪条栈, 否则会把 `packages/agent` 与 `packages/durable/src/harness` 混为一谈。
- **`pi-images` 在仓库外**, 且被 durable 与 roam 同时依赖; 想看图片处理细节要看 npm 包而不是本仓库 [确认]。与 [03](03-images-context.md) 里 CLI 栈的图片路径 (`packages/coding-agent/src/utils/`) 是两回事。
- **Node 版本分裂**: `pi` 支持 Node 22.19+, `pi-roam` 要 26.15.1+ (`apps/roam/README.md:5`)。同机装两者时, 官方的 roam 安装脚本自带运行时 (本仓库笔记 `notes/mac-install.md` 记录了在 mac 上的实际结果) [确认: engines; 自带 Node 的说法来自笔记, 此处未重新核对源码]。
- **旧参考书的分层图已过时**: `zhanghandong/pi-book` 描述的 v0.82.1 是 7 个包 (ai / agent / tui / coding-agent / storage-sqlite-node / server / evals), 没有 chord / durable / env / codemode / mcp / schema / telemetry 与 `apps/roam` (见 [07](07-ecosystem.md)); 本书以 v1.12.0 为准 [确认: 该书第 2 章原文与本仓库目录对比]。
- **evals 是 private 的**, 依赖 `pi-coding-agent` 全量, 不会随 npm 发布 (`packages/evals/package.json:4`, `:15-16`) [确认]。

## 未验证与推断

- [推断] "两条栈互不依赖" 只基于 `package.json` 与 `grep` 结果: `apps/roam` 与 `packages/durable` 的源码里没有对 `pi-agent-core` / `pi-coding-agent` 的 import (仅有两处注释提到 pi-coding-agent / pi-agent-core, 见 `apps/roam/plugins/model-tools/model-calls.ts:6`、`apps/roam/plugins/terminals/terminal-palette.ts:5`); 没做全仓 import 图分析。
- [推断] `apps/roam` 把 `pi-telemetry` 放在 devDependencies (`apps/roam/package.json:177`) 意味着运行时通过 Chord / Durable 间接使用; 未验证。
- [推断] 表中 "pi-mcp 两边都用": 对 CLI 栈确认 (`packages/coding-agent/package.json:47`), 对 Roam 栈只看到 `apps/roam/package.json:151` 的依赖声明, 未读 `apps/roam/plugins/mcp` 的实现。
- 未验证: `pi-images` 的功能与版本策略 (它不在本仓库)。
- 未验证: `dist/bundle` 的构建内容 (是否内联 `node_modules`) 只读到脚本名。
- 未验证: 各包 README 里的数字 (如 `pi-schema` "8.5 KB minified and gzipped"、"2,222 of 2,223 tests") 来自文档自述, 未复核。
- 未实测: 没有构建或运行任何包 (整机内存受限, 按约定只读源码)。
