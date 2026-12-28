# 03.2 pi-image-molt：读完图后换成占位符——设计、实测与结论

> 对应源码: `earendil-works/pi@v1.12.0` (145f6b3) 的 `context` 钩子；被分析的扩展是本书作者自己的 `pi-image-molt` 0.1.1（独立仓库，不在 pi 源码树内，因此它的行号不在本章引用范围）· 本章状态: 设计已读源码；实测数据**全部来自 2026-12-27 的调研笔记**，本章未重跑

## 作用

pi-image-molt 是一个 pi extension，规则只有一条：**在发给模型的那一份消息里，凡是"后面已经有 assistant 回复"的图，换成一行文本占位符；还在途（后面没有 assistant 消息）的图不动；session 文件不改** [确认：扩展源码头注释]。

本章回答：它在哪个钩子介入、怎么替换、实测效果如何、值不值得用。

**结论先行**（证据见下文，措辞按证据强度降级）：

1. **替换确实生效**：请求里的图数与请求体字节明显下降，存档里的图和 tool_use/tool_result 配对不变（2026-12-27 两组实测，样本很小）。
2. **主要降低的是请求体体积，不是 token / 成本**：在 provider 有 prefix cache 的前提下，被重复发送的旧图本来就按读缓存价计费（Anthropic 官方文档倍率 0.1x，未抓包实测），而 DeepSeek 对 512×512 图的计量只有约 180 token/张；实测总费用 $0.00102 对 $0.00103，没有可见差异。
3. **有代价**：模型想"再看一眼"必须重新 `read`；占位符本身也占 token，小图换了甚至更贵；在 `api.anthropic.com` 的 message threads 下可能让该轮从增量退化为全量（[推断]，见下）。
4. 所以本书的判断是：**价值有限，适合"图很多、请求体逼近 provider 体积/张数上限"的场景，不适合作为通用省钱手段**。

## 关键文件

| 文件:行号 | 职责 | 标注 |
|---|---|---|
| `packages/coding-agent/docs/extensions.md:815-829` | `context` 事件文档：每次 LLM 调用前触发、拿深拷贝、不含 system 消息、未改动则保留缓存前缀 | [确认] |
| `packages/coding-agent/src/core/extensions/runner.ts:1318-1345` | `emitContext`：`structuredClone` 后依次跑各 handler，返回新列表或就地修改均可 | [确认] |
| `packages/agent/src/agent-loop.ts:395-404` | `transformContext` 在 `streamAssistantResponse` 里于 `convertToLlm` 之前调用 | [确认] |
| `packages/coding-agent/src/core/sdk.ts:420-425` | `transformContext` 接到 `extensionRunner.emitContext` | [确认] |
| `packages/coding-agent/src/core/tools/read.ts:290-296` | `read` 结果里写入 `Read image file <path> [<mime>]`，占位符依赖它让模型知道图来自哪个文件 | [确认] |
| `packages/ai/src/api/transform-messages.ts:11-13` | pi 自己的"非视觉模型"占位符（`(image omitted: model does not support images)`），与 molt 无关，但同样是请求内替换 | [确认] |
| `packages/ai/src/api/anthropic-messages.ts:323-352`, `packages/ai/src/api/anthropic-messages.ts:363-387` | threads 前缀哈希：改动已发送消息会使哈希不一致 | [确认] |
| 扩展 `src/image-molt.ts`（头注释、`replaceReadImages`、`persist`、`imageMolt`） | 替换规则、占位符、落盘与日志 | [确认]（读过全文，行号不在 pi 源码树内） |
| 笔记 `image-prune`、`molt-usage-guide`、`session-1427-analysis` | 实测数据来源 | 见各表"来源" |

## 依赖

- 向内：只依赖 pi 的 `context` 事件与 `ExtensionAPI` 类型（`import type`，无运行时依赖）；用 node 内置 `crypto/fs`。
- 向外：无。它不修改 session，不依赖 compaction。
- 与其他机制的关系：`context` 钩子发生在 compaction 与 `context_edit` 投影**之后**（见第 4 章）；`blockImages` 与"非视觉模型降级"发生在它**之后**（`convertToLlm` / `transformMessages`）。

## 结构与流程

### 在哪介入、怎么替换

```mermaid
sequenceDiagram
  participant S as "session 投影"
  participant H as "context 钩子: image-molt"
  participant C as "convertToLlm"
  participant P as "provider 序列化"
  S->>H: "messages(深拷贝, 无 system)"
  Note over H: 找最后一条 assistant，其之前消息里的 image 块换成文本占位符
  H-->>C: "新列表(无变化则返回 undefined)"
  C->>P: "blockImages / 非视觉降级"
  P-->>P: "整段序列化 base64 或 占位符"
```

规则细节（扩展头注释 [确认]）：

- **判定**：取 `messages` 中最后一条 assistant 的下标，其之前的 user/toolResult 里所有 image 块都替换；之后的（在途）保留。"后面有 assistant 回复"是"模型看过了"的代理判断，报错/中止的回复也算。
- **只换块，不动结构**：只把 image 块换成 text 块，不增删消息，所以 toolCall↔toolResult 配对保持；同一消息里的其他文字（如 `Read image file x.png`）原样保留。
- **占位符**（0.1.1，一行英文）：`read` 来的图 → `[image omitted: already viewed (sha256:<8 位>, <宽>x<高>)]`，路径不重复（路径在上方的 read 调用里）；`pi @file` 附件与无路径的图再加 `. re-read: "<路径>"`。sha256 是**发给模型的那份字节**的哈希（pi 可能已缩放），只用来认"同一张图"，不能校验磁盘原文件。
- **确定性**：输出是消息的纯函数（同 hash → 同占位符，无计数器/时间戳）。这是缓存友好的前提：每张图只在"模型答完后的下一个请求"被换一次，之后每个请求里同一位置字节相同。
- **无路径图的落盘**：用户粘贴/其他工具产出的图写入内容寻址目录（`<agent 目录>/image-molt/<sha256 前 32 位>.<ext>`，目录 0700、文件 0600，临时文件 + rename，写失败则保留原图）。没有清理机制、没有加密——**这是持久落盘，敏感截图会一直留着**。
- **日志**（默认开）：每个请求一行 JSON（图数、替换数、消息列表 JSON 字节前后、估算 token），不含 base64 与路径；`PI_IMAGE_MOLT=0` 关闭扩展。

### 实测数据（全部来自笔记，注明日期与环境）

| 编号 | 日期与环境 | 样本 | 做法 |
|---|---|---|---|
| A | 2026-12-27，mac，pi 1.12.0，mock OpenAI 兼容服务 + 临时配置目录 | 5 次 `read`（7008 字节小图）+ 1 个用户图场景，各跑一遍 | 单元测试 8 项 + 端到端，**无真实 API 调用**；记录每个请求实际发出的 `image_url` 数 |
| B | 2026-12-27 14:42Z，mac，真实 DeepSeek 模型，同一会话 4 轮 | 1 张图（426×104 PNG，约 18 KB），n=1 | 扩展日志 + payload 日志 + session usage |
| C | 2026-12-27，mac，`deepseek-flash`，0.1.1 候选（旧的长占位符），临时配置目录 | 4 张 512×512 PNG（各约 0.7 MB），关/开各 1 次，n=1 | 同一提示逐张 `read`，最后问 img2 主色 |

**A：mock 端到端**（来源：笔记 `image-prune` 的"验证 2"）

| 场景 | 每个请求发出的 image_url 数 | 占位符数 | 与上一请求的公共前缀 |
|---|---|---|---|
| 基线（关闭，5 次 read） | 0,1,2,3,4,5 | 0 | 全复用（只追加） |
| 开启（5 次 read） | 0,1,1,1,1,1 | 0,0,1,2,3,4 | 每个请求只在"新答复的那张图"之后变化 |

- 开启时请求消息总数 17 → 13（openai-completions 序列化把 tool 图放进独立 user 消息，图被换掉该消息不再生成）；每个请求里 assistant `tool_calls` 数 = tool 消息数（5=5），配对完整；存档里 image 块仍是 5 个、占位符 0 个。
- 用户图（`@file`）场景：图先落盘再引用，store 里恰有 1 个文件，权限 0700/0600，文件名前缀与图字节 sha256 前 32 位一致。
- 局限（笔记自述）：只测了 openai-completions 序列化；Anthropic / Responses / Gemini 是推断；缓存只比较了请求体公共前缀（必要条件），没测真实 `cached_tokens`。

**B：真实模型一个会话的 4 个请求**（来源：笔记 `session-1427-analysis`，payload 日志）

| 请求 n | 消息数 | 请求体 | 发出的图 | 占位符 | usage in / cacheRead |
|---|---|---|---|---|---|
| 1 | 2 | 6084 B | 0 | 0 | 1318 / 384 |
| 2 | 5 | 31482 B | 1 | 0 | 424 / 1792 |
| 3 | 6 | 8116 B | 0 | 1 | 703 / 1792 |
| 4 | 8 | 9339 B | 0 | 1 | 325 / 2560 |

- 图在 n=2 发出（在途），n=3 起被占位符替换，请求体少约 23 KB；扩展日志两行 `{"replaced":1}` 对应 n=3、n=4；存档里仍有 image，占位符 0 → **替换生效**（已证实）。
- **token 无法区分替换与否**：笔记估算该小图约 200 token、占位符（旧版含两份长路径）约 150–250 token，相当，判据只能是 payload 字节 / 图数 / 占位符数，不是 token。cacheRead 在 n=3 持平、n=4 上升与"前缀在图处分叉、占位符确定性使其后可复用"相符，但 DeepSeek 缓存是 best-effort，只作旁证。
- 另一个更早的会话（同环境同扩展）当时没有日志，笔记结论是"严格说仍是未直接证实"，本章不采用。

**C：4 张 512×512，关/开对照**（来源：笔记 `molt-usage-guide` 末节）

| | molt 关 | molt 开 |
|---|---|---|
| 每个请求实际发出的图 | 1,2,3,4 | 1,1,1,1（占位符 0,1,2,3） |
| 请求体（payload 日志） | 0.9 → 3.8 MB 逐轮涨 | 约 0.93–0.98 MB 持平 |
| 真实 usage 合计 | in=2003, cacheRead=5760 | in=1986, cacheRead=4992 |
| 总费用 | $0.00102 | $0.00103 |
| 存档图块 / 占位符 | 4 / 0 | 4 / 0 |

- 请求体缩小约 75% 是确定的；两次都答对 "green"（开启时答案来自先前回答里的文字还是重新 `read`，笔记未记录）。
- token/费用几乎没差：按 (in+cacheRead) 逐轮增量，关闭比开启每轮多约 136 token（净值，已扣占位符约 46），即**一张 512×512 图约 180 token**；两次运行缓存冷热不同（第一次 `in=971` 冷启动），费用对比被它干扰。
- 样本量：n=1，4 张图，单模型，单次运行。**不足以得出统计结论**，只能说"这个量级下看不到 token/费用差异"。
- 笔记另记：read 占位符约 58 字符≈15 token，按 w×h/750 的粗估公式，小于约 105×105 px 的图换了反而多花 token（请求体仍变小）；该观察基于估算公式，不是实测。

### 为什么"价值有限"

```mermaid
flowchart TD
  A["旧图留在历史里"] --> B{"provider 有 prefix cache?"}
  B -- "是" --> C["每轮按读缓存价重复计费(Anthropic 文档 0.1x, 未抓包)"]
  B -- "否" --> D["每轮按全价重复计费"]
  C --> E["molt 省下: 0.1 x 图 token x 剩余轮数(很小)"]
  D --> F["molt 省下: 全价 x 图 token x 剩余轮数"]
  A --> G["请求体每轮上传全部 base64"]
  G --> H["molt 省下: 网络字节, 避开体积/张数上限"]
```

- **有缓存时省得少** [推断，依据：官方倍率 + 第 03.1 章]：被替换的图在每个后续请求里本来按读缓存价计费。以 Anthropic 标准档一张 ~1568 token 的图为例，每轮读价约等于 157 个全价 token（1568×0.1）；扣掉占位符约 15–50 token 后，每轮、每张净省约 100 个全价 token 量级。倍率与 token 数都来自官方文档，未抓包实测，算术仅作量级判断。
- **替换那一轮的代价** [推断]：molt 在"模型答完的下一请求"替换，此时图所在消息接近历史尾部，缓存失效的后缀很短，所以一次性代价小——这正是"回复后即换"比"超限才批量换最老图"更便宜的原因；但如果图被留到很久以后才换，则会使其后整段前缀失效。
- **体积收益是真实的**：请求体从逐轮增长（实测 C：0.9 → 3.8 MB）变为持平，对"被 413/超张数上限"的场景有意义。第 03 章已记录：核心 1.12.0 不消费 `maxPerRequest`/`maxRequestBytes`，所以这类问题只能由扩展兜底 (`packages/coding-agent/docs/models.md:102`)。
- **threads 下的额外代价** [推断]：在 `api.anthropic.com`，pi 用 message threads 只发增量；替换会改动已发送的较早消息，使前缀哈希失配，该轮改走 `create` 全量请求 (`packages/ai/src/api/anthropic-messages.ts:323-352`, `packages/ai/src/api/anthropic-messages.ts:363-387`)。若每轮都有新图被替换，则每轮都全量上传一次（但上传的是占位符版，体积小）。**未在线上验证**。

## 取舍与坑

- **失去"再看一眼"**：用户接着追问同一张图（对比、局部、坐标），必须再 `read` 一次。对"按截图连续操作"的任务，每步多一次往返。
- **重读可能失败**：`read` 来的图靠原路径重读；原文件被改/删/是系统临时文件时重读拿不到当时的图。笔记里观察到粘贴图落在系统临时目录且无程序保证保留（macOS 系统清理规则本书未实测），所以占位符里的路径不是保证。
- **隐私**：无路径图被持久落盘，无 GC、无加密。
- **与上游的关系**（来源：笔记 `image-prune` A 节，2026-12-27 GitHub 只读调研）：维护者在 issue #4642 回复"pi can not automatically know which big part of the payload it should remove. that is provider/model/task specific"，建议用扩展；#10162（图张数超 provider 上限报 400）仍 open；CONTRIBUTING 要求核心保持精简。同类扩展有 `pi-image-compact`（字节超限才换，且会改写 session 文件）等；没有找到"回复后即换 + 内容寻址 + 不改存档"的现成包。这些是 2026-12-27 的外部事实，本章未复核。
- **原型 vs 发布包**：本仓库 `prototypes/image-prune` 是早期原型（含 `PI_IMAGE_PRUNE_*` 变量），已被 `pi-image-molt` 取代；本章以后者为准。

## 未验证与推断

- 未验证：Anthropic / Responses / Gemini 序列化路径下 molt 的行为（只测过 openai-completions）；真实 provider 的 `cached_tokens` 随替换的变化。
- 未验证：n=1 的实测不构成统计结论；DeepSeek 的缓存是 best-effort，冷热会干扰费用对比。
- [推断] 有缓存时节省量级：官方倍率 × 估算 token，未抓包。
- [推断] threads 下替换会触发整段 `create`：由源码哈希逻辑推出。
- [推断] "后面有 assistant 消息 = 模型已看过"是代理判断，错误/中止回复也算。
- 未验证：与 `pi-image-compact` 同时加载时的交互；并发 pi 进程同时写同一 store；TUI 显示。
- 未验证：外部 issue 状态与第三方包版本信息（2026-12-27 的快照）。
