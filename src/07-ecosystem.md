# 07 生态与参考

> 对应源码: `earendil-works/pi@v1.12.0` (145f6b3); 站点与社区数据抓取日期 **2026-12-28** · 本章状态: 外部数据已在线核对 (来源逐条标注), 仓库内事实已读源码

本章回答: **读完源码之后还能去哪找资料、已有的参考书和本书怎么分工、社区在围着 pi 做什么、pi 和 OpenClaw / dsh 到底什么关系**。

## 作用

结论先行:

1. **官方入口**只有几个: 仓库 (`earendil-works/pi`)、`pi.dev` (CLI / Roam / Durable / Download / Packages / Models / Changelog / Docs)、README 里的 Discord 链接 (`README.md:7` 附近的徽章, 此外 `packages/coding-agent/docs/` 是随版本走的权威文档) [确认: 2026-12-28 抓取 `pi.dev` 导航; `README.md:7`]。
2. **现成的中文参考书** `zhanghandong.github.io/pi-book` 是按"设计决策"组织的 33 章分析, **停在 pi-mono v0.82.1 (2026-07)**, 没有 Roam / Durable / Chord / Codemode / MCP 包 (全文检索 `roam` 命中 0 次); 本书是按"人关注的问题"组织、对准 v1.12.0 的补集, 不是替代 [确认: 2026-12-28 抓取其首页、目录页与 `print.html` 全文]。
3. **社区生态是 npm 包驱动的**: `pi.dev/packages` 当天列出 5,390 个包 (Extensions 2,943 / Skills 327 / Prompts 49 / Themes 79 / 其他 2,207); 下载量前列是 MCP 适配、上下文压缩、子 agent、记忆整理之类核心之外的能力 [确认: 2026-12-28 抓取 `https://pi.dev/packages`, 数字为站点自报]。这与仓库的取舍一致: 核心极小、功能靠 extension, README 明说不带子 agent 与 plan mode (`CONTRIBUTING.md:7`, `README.md:19`) [确认]。注意 **v1.12.0 已内置 MCP 客户端** (`pi mcp add`, `packages/coding-agent/docs/mcp.md:1-17`; 依赖 `pi-mcp`, `packages/coding-agent/package.json:47`), 社区的 MCP 适配包仍有大量下载, 原因未验证 [确认: 内置; 原因 未验证]。
4. **与 OpenClaw / dsh 的关系**: OpenClaw 早期内嵌 pi 的 agent 运行时, 现在已自有运行时, 只在依赖里留了 pi 的 TUI 组件; dsh (DeepSeek Harness) 是独立的"一切皆插件"harness, 经适配器复用 pi-ai 的模型目录与线协议。"一切皆插件"更像 dsh 的口号, "让 agent 自己写扩展、只给 bash"才是 pi 的哲学 [确认: OpenClaw 文档原文与 dsh README 2026-12-28 重新抓取; 其余见下表标注]。

## 关键文件

本章的"关键文件"是**关键来源**表。"核对"列 = 本次是否亲自打开过。

| 来源 (URL / 文件:行) | 内容 | 核对 | 标注 |
|---|---|---|---|
| `README.md:15-21` | pi 自述: minimal harness、不带子 agent / plan mode、可嵌入 (OpenClaw 为真实集成案例) | 2026-12-28 读 | [确认] |
| `CONTRIBUTING.md:7` | "pi's core is minimal": 不属于核心的功能应做成 extension | 2026-12-28 读 | [确认] |
| `README.md:11` | 新贡献者的 issue / PR 默认自动关闭, 维护者每日复查 | 2026-12-28 读 | [确认] |
| https://pi.dev | 首页: 导航 CLI / Roam / Durable / Download / Packages / Models / Changelog / Docs / GitHub; 横幅 "We've shipped Pi Roam" | 2026-12-28 抓取 | [确认] |
| https://pi.dev/docs/latest | 官方文档站; 侧栏含 Session File Format、Compaction Reference、RPC、SDK、Pi AI / Pi Durable / Pi Roam 等 | 2026-12-28 抓取 | [确认] |
| https://pi.dev/packages | 包目录: 5,390 个包; Official 仅 `@earendil-works/pi-voice`、`@earendil-works/pi-radius` | 2026-12-28 抓取 | [确认] |
| https://pi.dev/roam 、 https://pi.dev/durable | Roam: "Alpha · Open source"; Durable: `npm i @earendil-works/pi-durable` | 2026-12-28 抓取 | [确认] |
| https://zhanghandong.github.io/pi-book/ | 参考书首页; 版本基线 v0.82.1 (2026-07-25) | 2026-12-28 抓取 | [确认] |
| https://github.com/ZhangHanDong/pi-book | 参考书源码仓库: MIT, 367 star, 最后推送 2026-08-15 | 2026-12-28 GitHub API | [确认] |
| https://lucumr.pocoo.org/2026/1/31/pi/ | Armin Ronacher《Pi: The Minimal Agent Within OpenClaw》(2026-01-31): "what's under the hood of OpenClaw is a little coding agent called Pi" | 2026-12-28 抓取 | [确认] |
| https://github.com/openclaw/openclaw/blob/main/contributing/agent-runtime-architecture.md | "OpenClaw owns the built-in agent runtime" | 2026-12-28 抓取原文 | [确认] |
| https://github.com/deepseek-ai/deepseek-harness | dsh: "Everything is a Plugin", MIT, 默认分支 `master`, README 标明 developer preview 与"兼容性会破坏" | 2026-12-28 API + README | [确认] |
| `notes/compare-openclaw-dsh.md` | 本仓库对三者的完整对比 (2026-12-27 写) | 部分复核 (见下) | [确认: 复核项]; 其余沿用笔记, 未重验 |
| `notes/image-prune.md` | 图片裁剪相关社区实现的调研 (2026-12-27) | 沿用笔记 | 见"社区项目" |

## 依赖

- 向内: 本章引用 [01](01-overview.md) 的包分层、[02](02-dataflow-hooks.md) 的扩展钩子、[03](03-images-context.md) 的图片方案; 外部事实依赖 `pi.dev`、GitHub API 与几篇文章, **都是会变的**, 所以表里都带抓取日期。
- 向外: 无 (末章)。
- 外部服务: GitHub 公开 API (未登录, 60 次/小时限额内, 仅取 `stargazers_count` / `pushed_at` / `license`)、`pi.dev` 页面、`raw.githubusercontent.com`。

## 结构与流程

### 生态地图

```mermaid
flowchart LR
    subgraph official["官方 (Earendil)"]
        repo["earendil-works/pi: CLI, Roam, Durable"]
        site["pi.dev: docs, packages, changelog"]
        pk["@earendil-works/pi-voice, pi-radius"]
    end
    subgraph community["社区"]
        npm["pi packages: extensions, skills, prompts, themes"]
        book["zhanghandong/pi-book (v0.82.1)"]
        blog["博客: Armin Ronacher 等"]
    end
    subgraph neighbors["相邻项目"]
        oc["OpenClaw"]
        dsh["dsh: DeepSeek Harness"]
    end
    repo --> site
    site --> npm
    pk --> npm
    repo -. "早期内嵌 agent 运行时, 现仅留 pi-tui" .-> oc
    repo -. "pi-ai 模型目录与线协议" .-> dsh
    book -. "分析 v0.66, 对照 v0.82.1" .-> repo
    blog -. "介绍 pi 与 OpenClaw 的关系" .-> oc
```

虚线是"本次读到的叙述性依据", 实线是仓库 / 站点的结构关系 [确认: OpenClaw、dsh 两条虚线见下文; 参考书一条见其首页的版本基线说明]。

### 本书与参考书 (pi-book) 的篇章对照

参考书目录 (2026-12-28 抓取 `toc.html`) 分九篇共 33 章。按主题对照:

| 主题 | 参考书章节 | 本书章节 | 差异 |
|---|---|---|---|
| 包分层 | 第 2 章「包不是项目」(7 个包: ai / agent / tui / coding-agent / sqlite-node / server / evals) | [01](01-overview.md) | 本书 v1.12.0 是 **12 个 `packages/*` 包 + 3 个 `apps/*` (其中 `apps/roam` 是 npm 包, 另两个是原生壳)**, 分 CLI 与 Roam 两条栈; 参考书的 `pi-server` / `pi-storage-sqlite-node` 在本版本目录里已不存在 [确认: `package.json:5-10` 与 `packages/` 目录清单] |
| agent 循环 / 钩子 | 第 8-10 章 (`agentLoop`、工具执行、`Agent`) 与第 15 章 (Extension) | [02](02-dataflow-hooks.md) | 本书给**逐跳时序与每个钩子的触发行号 / 能否持久化**; 参考书偏设计动机。本版新增了 `context_with_system`、`agent_before_settle`、`turn_end` 的 entry 草稿协议等 [确认: `packages/coding-agent/src/core/extensions/types.ts:940-1130`] |
| session | 第 11 章「会话树」 | [05](05-session-format.md) | 本书含 v3 格式、`context_edit` / `usage` / `compaction.systemMessage`、构造示例 |
| compaction | 第 12 章 | [04](04-compaction-context-edit.md) | 本书加了 `context_edit` 与图片相关 |
| 图片 / 缓存 | (无专章) | [03](03-images-context.md) 及子章 | 本书专题 |
| TUI / RPC / SDK | 第 24-27 章 | (未单列) | 本书只在 [01](01-overview.md) 提模式分发 (`packages/coding-agent/src/main.ts:1046-1087`); 要看这些请读官方 `packages/coding-agent/docs/rpc.md`、`sdk.md` |
| Roam / Durable / Chord | **无** | [06](06-roam-overview.md) 及子章 | 参考书写作时这些包尚不存在或未纳入 (全文 `roam` 检索 0 次) |
| 设计哲学 | 第 30-32 章 | (未单列) | 本书不做哲学章; 想读"为什么极简"请读参考书 |
| mom / pods / web-ui | 第 27-29 章 (标注为历史快照) | 无 | 这三个包在 v1.12.0 目录里不存在 [确认: `packages/` 清单] |

使用建议: **要设计动机读参考书, 要对准 1.12.0 的行号与新增机制读本书**。两者冲突时以本书的"文件:行 + 版本"为准, 参考书自己也声明核心分析基于 v0.66.0 再对照 v0.82.1 (首页"版本基线"一节) [确认]。

### 社区项目 (笔记里出现过的, 本次已核对的)

| 项目 | 做什么 | 数据 (日期, 来源) | 标注 |
|---|---|---|---|
| `pi-mcp-adapter` | 给 pi 加 MCP 的社区适配 extension (v1.12.0 核心已内置 MCP, 见 `packages/coding-agent/docs/mcp.md:1-17`; 二者关系未读) | 3,085,212 次/月下载 (2026-12-28, pi.dev/packages 自报) | [确认: 数字为站点自报, 未与 npm 交叉验证] |
| `billion-context` | 上下文压缩插件 | 2,684,190 次/月 (同上) | [确认: 同上] |
| `pi-subagents` | 子 agent / 多 agent 工作流 (官方不内置子 agent, `README.md:19`) | 842,321 次/月 (同上) | [确认: 同上] |
| `Don-Yin/pi-image-compact` | 超字节预算时丢最老的图 | 1 star, MIT, 最后推送 2026-12-11 (GitHub API 2026-12-28) | [确认] |
| `LiHtCocoa/pi-image-context` | 滑动窗口保留最新 N 张图, 内容寻址落盘 | 0 star, MIT, 最后推送 2026-12-04 (同上) | [确认] |
| `guxi11/pi-image-molt` | 回复后把图换成占位符, 不改存档 (本书 [03.2](03-2-image-molt.md)) | 0 star, MIT, 最后推送 2026-12-27 (同上) | [确认] |

star 数反映热度而非质量; 小项目 0-1 star 很常见。"没有找到现成的、带保留最近 N 张且不改存档的成熟包" 这条结论来自 `notes/image-prune.md` (2026-12-27), **未在今天重搜**, 标 [推断]。

### 与 OpenClaw / dsh 的对比结论 (核对后)

下表保留 `notes/compare-openclaw-dsh.md` 的核心结论, 并标注本次复核结果。

| 问题 | 结论 | 复核 |
|---|---|---|
| OpenClaw 与 pi 的关系 | 早期以 pi 的 agent 运行时为内核; **现在自有运行时** | 复核: OpenClaw 文档原文 "OpenClaw owns the built-in agent runtime" (2026-12-28), Armin 文章 "what's under the hood of OpenClaw is a little coding agent called Pi" (2026-01-31) [确认] |
| 何时切换 | 笔记未查清 | 未验证 (本次也未查) |
| "一切皆插件"属谁 | dsh 的口号 | 复核: dsh README "built on an **everything-is-a-plugin** architecture" (2026-12-28) [确认]; 仓库描述 "Everything is a Plugin." (GitHub API) |
| dsh 复用 pi 的什么 | 经 `llm-pi-ai` 适配器用 pi-ai 的 catalog 与线协议, agent 循环自研 | 沿用笔记 (引 `packages/llm/README.md`), **本次未重读**, 标 [推断] |
| 安全姿态 | pi 全放行 (无内置沙箱) < OpenClaw (默认宿主执行, 有 approvals) < dsh (默认带沙箱) | 沿用笔记; pi 一侧见官方 `packages/coding-agent/docs/security.md` 与 [Run Pi safely] 导航 [确认: 文档存在]; 另两者未重读 |
| 热度 | pi ≈ 13 万 star、OpenClaw ≈ 39.7 万、dsh ≈ 30.2 万 | 2026-12-28 GitHub API: pi 130,151、OpenClaw 396,965、dsh 301,551 [确认] |

## 取舍与坑

- **外部数字会过期**: 下载量是"过去 30 天"滚动值, star 是当天快照; 引用请带日期。`pi.dev/packages` 的数字是页面自报, 与 npm 官方统计可能有差。
- **参考书章节号不是稳定锚点**: 其目录文件名 (如 `ch26b-sdk.html`) 与章名对不上整数序号, 引用请用章名 + 基线版本。
- **OpenClaw 的叙述存在二手信息**: 改名史、创始人去向等来自第三方报道 (见笔记), 本书不采用; 只采用一手文档原文。
- **仓库 README 说"新贡献者的 issue / PR 默认自动关闭"** (`README.md:11`): 想给官方提需求, 先读 `CONTRIBUTING.md` (`:7`)。社区实现通常以 extension 形式发布, 而不是进核心 [确认]。
- **同名混淆**: `dsh` 在 GitHub 上还有同描述的副本与第三方前端 (笔记 2026-12-27 记录), 引用请带 `deepseek-ai/deepseek-harness` 全名 [推断: 沿用笔记, 本次未再搜]。

## 未验证与推断

- [推断] "没有成熟的图片保留最近 N 张的现成包" —— 依据: `notes/image-prune.md` 2026-12-27 的搜索; 今天未重搜。
- [推断] dsh 复用 pi-ai 的细节 (`llm-pi-ai`) —— 依据: 笔记引用的包 README; 本次只重读了 dsh 主 README 的开头。
- 未验证: OpenClaw 脱离 pi agent core 的具体版本 / 日期; 其当前是否仍支持订阅 OAuth。
- 未验证: `pi.dev/packages` 数字与 npm 官方下载统计是否一致。
- 未验证: Earendil 接手 pi 的时间与细节 (笔记称搜索结果单一来源); 本章不使用该说法。
- 未验证: Discord 社区的活跃度与内容 (只确认 README 里有邀请链接)。
- 未验证: 参考书各章的具体行号引用在 v1.12.0 是否仍成立 (它们对应 v0.66.0 / v0.82.1)。
