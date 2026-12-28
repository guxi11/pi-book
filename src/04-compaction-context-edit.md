# 04 compaction 与 context_edit：谁来缩小上下文、按什么顺序、风险在哪

> 对应源码: `earendil-works/pi@v1.12.0` (145f6b3) · 本章状态: 已读（触发、切点、摘要、写回、投影；`context_edit` 的类型、投影、内置用法）

> [!NOTE]
> 区分：**[确认] = pi 1.12.0 源码/文档已有的能力**；**[推断] / 提案 = 本仓库笔记与原型（`prototypes/image-prune`、`pi-image-molt`）的设想，不是 pi 的能力**。

## 作用

pi 有两种"缩小模型看到的上下文"的机制，作用层次不同：

- **compaction**：把旧消息**摘要**成一条 `compactionSummary`，保留最近一段原文；写入一条 `type:"compaction"` 的 session 条目，之后的上下文由"摘要 + 保留区 + 之后的新条目"构成 [确认] (`packages/coding-agent/docs/compaction.md:43-49`)。
- **context_edit**：一条 append-only 的 session 条目，**对某一条早先条目的内容做"省略"或"整体替换"**，只改以后的模型上下文，不改原始历史、UI、用量统计 [确认] (`packages/coding-agent/docs/session-format.md:138-147`)。

两者都发生在"请求发出之前的会话投影"里；还有第三种、不落盘的 `context` 扩展钩子（只改本次请求的副本，第 03.2 章的 image-molt 用的就是它）。

本章回答：compaction 何时触发、怎么选切点、怎么生成摘要、写回什么；`context_edit` 的粒度与投影顺序；对图片的处理能走哪条路、风险在哪。

> [!NOTE]
> 与旧笔记的出入：笔记（`image-prune`）里提到 `context_edit` 时只引用了 issue #13634（"提 `maxRequestBytes` + append-only `context_edit` 丢最老图，实现在个人 fork"）与 #12946（pi-durable 的 ContextEdit）。以 v1.12.0 源码为准，`context_edit` **早已是 pi 核心的 session 条目类型**（0.87.0 引入，`packages/coding-agent/CHANGELOG.md:1203-1217`），`pi-durable` 里另有一个概念相近但独立的 `ContextEdit` 类型 (`packages/durable/src/types.ts:466-478`)。

## 关键文件

| 文件:行号 | 职责 | 标注 |
|---|---|---|
| `packages/coding-agent/src/core/compaction/compaction.ts:120-130` | `CompactionSettings` 与默认值：`reserveTokens=16384`、`keepRecentTokens=20000` | [确认] |
| `packages/coding-agent/src/core/settings-defaults.ts:9-13`, `packages/coding-agent/src/core/settings-manager.ts:900-919` | 默认设置；每项可按 `provider/modelId` 覆盖 | [确认] |
| `packages/coding-agent/src/core/compaction/compaction.ts:267-270` | `shouldCompact`：`contextTokens > contextWindow - reserveTokens` | [确认] |
| `packages/coding-agent/src/core/compaction/compaction.ts:140-262` | 上下文 token 取值：usage 优先，其后消息估算；edit/compaction 之后 usage 失效改为重新估算 | [确认] |
| `packages/coding-agent/src/core/agent-session.ts:883-901`, `packages/coding-agent/src/core/agent-session.ts:1016-1022` | 多轮运行中，下一次 assistant 响应前检查并压缩 | [确认] |
| `packages/coding-agent/src/core/agent-session.ts:2088-2097`, `packages/coding-agent/src/core/agent-session.ts:2172` | 新 prompt 前、每条 assistant 消息结束后的检查 | [确认] |
| `packages/coding-agent/src/core/agent-session.ts:3226-3358` | `_checkCompaction`：overflow / length 恢复与阈值压缩 | [确认] |
| `packages/coding-agent/src/core/agent-session.ts:3372-3470` | `_runAutoCompaction`：准备 → `session_before_compact` → 生成 → `appendCompaction` → `session_compact` | [确认] |
| `packages/coding-agent/src/core/compaction/compaction.ts:353-366`, `packages/coding-agent/src/core/compaction/compaction.ts:791-858` | 合法切点与 `findProjectedCutPoint` | [确认] |
| `packages/coding-agent/src/core/compaction/compaction.ts:861-952` | `prepareCompaction`：基于投影选切点、拆出待摘要消息与 turn 前缀 | [确认] |
| `packages/coding-agent/src/core/compaction/compaction.ts:509-581` | 结构化摘要提示词（首次 / 增量更新） | [确认] |
| `packages/coding-agent/src/core/compaction/compaction.ts:620-644` | `completeSummarization`：摘要请求强制 `cacheRetention:"none"` + 重试 | [确认] |
| `packages/coding-agent/src/core/compaction/compaction.ts:698-770` | `generateSummaryWithUsage`：把对话序列化成文本再让模型总结 | [确认] |
| `packages/coding-agent/src/core/compaction/utils.ts:95-152` | `serializeConversation`：toolResult 截 2000 字符；不含 thinking 与图 | [确认] |
| `packages/coding-agent/src/core/compaction/compaction.ts:954-1062` | `compact()`：普通 / split turn 两种摘要路径，末尾追加文件读写清单 | [确认] |
| `packages/coding-agent/src/core/session-manager.ts:91-104`, `packages/coding-agent/src/core/session-manager.ts:1304-1328` | `CompactionEntry` 与 `appendCompaction`（写入 `systemMessage` 检查点） | [确认] |
| `packages/coding-agent/src/core/session-manager.ts:476-513` | `buildContextEntries`：按最新 compaction 选条目 | [确认] |
| `packages/coding-agent/src/core/session-manager.ts:174-180`, `packages/coding-agent/src/core/session-manager.ts:522-577` | `ContextEditEntry`、`projectContextEntry`、`buildSessionProjection` | [确认] |
| `packages/coding-agent/src/core/session-manager.ts:1410-1445` | `appendContextEdit`：校验目标在当前分支且内容可编辑 | [确认] |
| `packages/coding-agent/src/core/extensions/types.ts:1044-1048`, `packages/coding-agent/src/core/agent-session.ts:1065-1095` | 扩展在 `turn_end` 边界提交 `context_edit` / `compaction` 草稿 | [确认] |
| `packages/coding-agent/docs/compaction.md:85-98` | 溢出/length 恢复：先追加 `context_edit` 省略，再压缩，再重试 | [确认] |
| `packages/ai/src/api/transform-messages.ts:179-200` | 孤儿 tool call 自动补 "No result provided" 的合成结果 | [确认] |

## 依赖

- 向内：`SessionManager`（条目树、投影）、`@earendil-works/pi-ai`（摘要用的 `completeSimple`、`contentText`、`Usage`）、`SettingsManager`。
- 向外：扩展事件 `session_before_compact`（可取消或自带摘要）、`session_compact`、`context` / `context_with_system`、`turn_end` 边界；TUI 的 `/compact`、`/tree`。
- 外部：摘要用的是当前会话模型的一次独立 LLM 调用，产生 usage 并计入会话总计 (`packages/coding-agent/docs/compaction.md:165`)。

## 结构与流程

### 一次请求的投影顺序

```mermaid
flowchart TD
  A["session 条目树(当前分支路径)"] --> B["buildContextEntries: 按最新 compaction 选条目"]
  B --> C["projectContextEntry: 应用每个目标的最新 context_edit"]
  C --> D["prepareRequest: context.messages = 投影结果"]
  D --> E["context 钩子(深拷贝, 不落盘)"]
  E --> F["context_with_system 钩子"]
  F --> G["convertToLlm: blockImages 等"]
  G --> H["transformMessages: 非视觉降级, 补孤儿 tool 结果"]
  H --> I["provider 序列化 -> before_provider_request"]
```

**顺序结论 [确认]：compaction（选条目）→ context_edit（改条目内容）→ `context` 钩子 → `context_with_system` → `convertToLlm` → provider 层 `transformMessages` → 序列化。**

- `buildSessionProjection` 先 `buildContextEntries`（含 compaction 取舍），再**只**从被选中的条目里收集 `context_edit`（`edits` 来自 `contextEntries`），然后逐条投影 (`packages/coding-agent/src/core/session-manager.ts:546-577`)。推论 [确认，由代码结构得出]：目标位于已被摘要覆盖区间的 `context_edit` 不会起作用。
- 之后 `prepareRequest` 用投影结果重置 `context.messages` (`packages/coding-agent/src/core/agent-session.ts:903-917`)，再由 agent loop 调 `transformContext`（扩展 `context` 钩子）(`packages/agent/src/agent-loop.ts:397-404`)；钩子文档与源码一致：`context` 的 `event.messages` 不含 system 消息，处理后 Pi 把 prompt 与工具声明放回 (`packages/coding-agent/docs/extensions.md:815-829`)。
- compaction 反向依赖 edit：`prepareCompaction` 用**投影后**（已应用 edit）的消息决定切点与待摘要内容，`tokensBefore` 也按投影重算 (`packages/coding-agent/src/core/compaction/compaction.ts:861-886`, `packages/coding-agent/docs/compaction.md:83`)；被省略的原始条目不影响切点、摘要、检查点与 token 估算。

### compaction：触发

- **阈值** [确认]：`contextTokens > contextWindow - reserveTokens`，默认 `reserveTokens=16384`（`packages/coding-agent/src/core/compaction/compaction.ts:126-130`、`packages/coding-agent/src/core/compaction/compaction.ts:267-270`）。`reserveTokens` 只决定"何时开始"，摘要请求用模型输出上限（必要时缩小使输入输出不超窗）(`packages/coding-agent/docs/compaction.md:35`)。
- **contextTokens 来源**：最近一条有效 assistant 的 `usage.totalTokens`（缺省则四项相加）+ 其后消息的 chars/4 估算 (`packages/coding-agent/src/core/compaction/compaction.ts:140-143`, `packages/coding-agent/src/core/compaction/compaction.ts:196-225`)；若分支上出现了比该 usage 更新的 `context_edit` 或 `compaction`，则整个投影重新估算 (`packages/coding-agent/src/core/compaction/compaction.ts:227-262`)；此时图片每张按 1200 token（第 03 章）。
- **检查点** [确认]：① 多轮运行中，工具结果入历史后、下一次 assistant 响应前 (`packages/coding-agent/src/core/agent-session.ts:892-901`, `packages/coding-agent/src/core/agent-session.ts:1016-1022`)；② 新 prompt 开始前 (`packages/coding-agent/src/core/agent-session.ts:2092-2096`)；③ 每条 assistant 消息结束后 (`packages/coding-agent/src/core/agent-session.ts:2172`)；④ provider 报上下文溢出或 `stopReason:"length"` 时 `overflow` 恢复，只重试一次 (`packages/coding-agent/src/core/agent-session.ts:3252-3320`, `packages/coding-agent/docs/compaction.md:37-39`)；⑤ 手动 `/compact [指令]` (`packages/coding-agent/src/core/agent-session.ts:3043`)。
- 虚拟模型的路由后检查、`enabled=false` 直接跳过 (`packages/coding-agent/src/core/agent-session.ts:3227-3228`)。

### compaction：切点

- **合法切点**：user、assistant、bashExecution、custom、branchSummary、compactionSummary；**永不切在 toolResult 上**——"they must stay with their tool call" (`packages/coding-agent/src/core/compaction/compaction.ts:353-366`, `packages/coding-agent/docs/compaction.md:128-136`)。
- **算法**：从最新往回累计 `estimateTokens`，累计 ≥ `keepRecentTokens`（默认 20000）处向后取最近的合法切点，再把紧邻的、不产生上下文的元数据条目并入 (`packages/coding-agent/src/core/compaction/compaction.ts:791-858`)。图片按 1200 token 计入预算（第 03 章）。
- **split turn**：单个用户消息跨度本身超过预算时，切点落在 assistant 上；此时生成"历史摘要"与"turn 前缀摘要"两份并合并 (`packages/coding-agent/docs/compaction.md:100-126`, `packages/coding-agent/src/core/compaction/compaction.ts:982-1043`)。
- **恢复性省略的特例**：若切点之后的"后缀"只含已被 `context_edit` 省略的 assistant 尝试，切点可前移，让超预算的输入被摘要而省略编辑仍保留 (`packages/coding-agent/src/core/compaction/compaction.ts:820-845`, `packages/coding-agent/docs/compaction.md:138`)。

### compaction：摘要生成与写回

```mermaid
sequenceDiagram
  participant A as "AgentSession"
  participant P as "prepareCompaction"
  participant E as "扩展 session_before_compact"
  participant G as "compact / generateSummary"
  participant M as "SessionManager"
  A->>P: "pathEntries + settings"
  P-->>A: "firstKeptEntryId, messagesToSummarize, turnPrefix, tokensBefore"
  A->>E: "可取消, 或直接给出 summary"
  E-->>A: "cancel / compaction / 无"
  A->>G: "投影消息 -> serializeConversation -> LLM"
  G-->>A: "summary + usage + readFiles/modifiedFiles"
  A->>M: "appendCompaction(summary, firstKeptEntryId, tokensBefore, ...)"
  M-->>A: "新 compaction 条目(含 systemMessage 检查点)"
  A->>A: "emit session_compact, 重建上下文"
```

1. **准备** [确认]：`prepareCompaction` 若叶子已是 compaction 条目则返回 `undefined`；有上一次 compaction 时，摘要区间从它保留区的起点开始（保证老消息被再摘要进去），并把上一摘要作为 `previousSummary` 迭代更新 (`packages/coding-agent/src/core/compaction/compaction.ts:861-933`, `packages/coding-agent/docs/compaction.md:83`)。
2. **序列化为文本** [确认]：把消息转成 `[User]:` / `[Assistant]:` / `[Assistant tool calls]:` / `[Tool result]:` 文本；toolResult 超 2000 字符截断；thinking 被省略（避免摘要请求比被摘要上下文还大）；图在 `contentText` 里被丢弃 (`packages/coding-agent/src/core/compaction/utils.ts:95-152`)。
3. **提示词** [确认]：固定结构 Goal / Constraints & Preferences / Progress(Done, In Progress, Blocked) / Key Decisions / Next Steps / Critical Context；有旧摘要时用"保留已有信息、更新进度"的增量提示词 (`packages/coding-agent/src/core/compaction/compaction.ts:509-581`)。
4. **缓存与重试** [确认]：摘要请求强制不写缓存并走统一重试 (`packages/coding-agent/src/core/compaction/compaction.ts:620-644`)；失败、`length` 截断、模型试图调工具都会抛错而不写检查点 (`packages/coding-agent/src/core/compaction/compaction.ts:587-596`, `packages/coding-agent/src/core/compaction/compaction.ts:745-750`)。
5. **文件清单** [确认]：摘要末尾追加 `readFiles` / `modifiedFiles` (`packages/coding-agent/src/core/compaction/compaction.ts:1045-1046`)，同时存进 `details`。
6. **写回** [确认]：`appendCompaction` 追加 `CompactionEntry`：`summary`、`firstKeptEntryId`（`null` 时用自身 id = 保留区为空）、`tokensBefore`、`details`、`usage`、`fromHook`，以及当前完整的 `systemMessage`（prompt + 工具声明检查点）(`packages/coding-agent/src/core/session-manager.ts:91-104`, `packages/coding-agent/src/core/session-manager.ts:1304-1328`)。旧条目**不删除**，只是 `buildContextEntries` 不再选它们 (`packages/coding-agent/src/core/session-manager.ts:476-513`)。
7. **扩展介入点** [确认]：`session_before_compact` 可 `cancel`，或返回自己的 `compaction` 结果（此时 `fromHook=true`，不调默认摘要）(`packages/coding-agent/src/core/agent-session.ts:3399-3430`, `packages/coding-agent/src/core/extensions/types.ts:840-851`)。

### context_edit：粒度与语义

- **数据**：`{type:"context_edit", targetId, replacement}`；`replacement===null` 表示该条目不进模型上下文，否则 `{content}` 只替换内容、保留 role 与元数据 (`packages/coding-agent/src/core/session-manager.ts:174-180`, `packages/coding-agent/src/core/session-manager.ts:522-543`) [确认]。
- **粒度 = 一条条目**：目标可以是 user、assistant、toolResult 消息条目或 `custom_message`；其他类型（含 compaction、usage）会被 `appendContextEdit` 拒绝 (`packages/coding-agent/src/core/session-manager.ts:1410-1440`)。**不是按图、也不是按 turn**：想只去掉一条 toolResult 里的图，就得用一个新的 content 数组整体替换该条目的内容；想处理一整个 turn，需对 turn 里每条目各追加一条 edit [确认：由类型与校验推出]。
- **分支相关**：同一目标多次编辑取当前分支上最新一条；切到编辑之前的位置会看到原内容 (`packages/coding-agent/docs/session-format.md:147`)。目标必须在当前分支 (`packages/coding-agent/src/core/session-manager.ts:1419-1423`)。
- **内置用法**：① 溢出/length 恢复时对"被放弃的 assistant 尝试"追加省略 (`packages/coding-agent/docs/compaction.md:85-98`)；② 扩展在 `turn_end` 边界提交草稿，示例是省略上一条回复并追加一条隐藏的 `custom_message` 要求重答 (`packages/coding-agent/docs/extensions.md:715-745`)；草稿类型限 `custom`、`custom_message`、`context_edit`、`compaction` (`packages/coding-agent/docs/extensions.md:746`)。

## 取舍与坑

### 三种"缩上下文"手段对比（含对图片的适用性）

| | compaction | `context_edit`（核心能力） | `context` 钩子（扩展，不落盘） |
|---|---|---|---|
| 持久化 | 写 `compaction` 条目 | 写 `context_edit` 条目 | 不写；每次请求重算 |
| 粒度 | 切点之前的全部 → 摘要 | 单条目：省略或整体换内容 | 任意（拿到整个消息数组副本） |
| 可回溯 | 原条目仍在 session；`/tree` 可回到之前 | 同左，且分支相关 | 原样（本就不改） |
| 对图的处理 | 摘要里没有图；保留区里的图原样重发 | 可把某条 toolResult 的 image 块换成文字，需自己构造 content | 随时按规则换（image-molt 的做法） |
| 对缓存 | 整个前缀改变（摘要在 system 之后第一条） | 从目标条目起之后的前缀改变 | 同左；规则需**确定性**才可复用 |
| 谁来触发 | pi 自动 / `/compact` / 扩展 | 扩展、恢复逻辑 | 扩展 |

### 风险

- **破坏 cache 前缀** [确认/推断]：无论 compaction 还是 edit，被改位置之后的前缀都不再与上次请求一致。compaction 的摘要请求自己不写缓存 (`packages/coding-agent/src/core/compaction/compaction.ts:632`)，但压缩后的第一条真实请求要重写整个新前缀；官方文档对"改历史使缓存失效"的说法见第 03.1 章。edit 越靠近历史尾部代价越小，越靠近开头越大 [推断]。
- **tool_use / tool_result 配对**：compaction 的切点规则保证 toolResult 不被单独切走 [确认]。`context_edit` 对 toolResult 的 `null` 省略会留下"孤儿" tool call——pi 在 provider 层 `transformMessages` 里为孤儿 tool call 补一条内容为 "No result provided" 的合成 tool 结果 (`packages/ai/src/api/transform-messages.ts:179-200`) [确认]，所以不会因配对缺失直接 400，但模型会看到一条"没有结果"，语义被改变。对图的处理应**替换块内容**而不是省略整条（image-molt 的做法）[推断]。
- **usage 失效 → 估算漂移**：分支上有比最近 usage 更新的 edit/compaction 时，pi 不再信任 provider usage，改为 chars/4 + 每图 1200 估算整个投影 (`packages/coding-agent/src/core/compaction/compaction.ts:227-262`, `packages/coding-agent/src/core/agent-session.ts:3328-3332`)。图多的会话里这个估算偏大（第 03 章），可能让压缩比按真实 usage 更早触发 [推断]。
- **可回溯性**：compaction 与 edit 都不删原条目，所以导出、`/tree`、计费仍可见（`packages/coding-agent/docs/compaction.md:98`）；但**模型自己看不到**被摘要掉或被替换掉的内容，图的像素信息通过摘要无法恢复（摘要输入里本来就没有图）[确认]。
- **压缩不处理"保留区里的大图"**：切点按 token 估算保留最近 ~20k，里面的图原样重发；如果问题是请求体过大（413）而非 token，压缩未必解决 [推断，依据：保留区不被改写 + 第 03 章估算]。

### 若用 context_edit 实现"读完图换占位符"——**提案，非 pi 现有功能**

- 与 image-molt 的差异 [推断]：edit 是持久条目，不依赖每次请求重算的确定性，天然前缀稳定；但每替换一张图就要追加一条 edit 条目（对应一条 toolResult/user 消息），session 文件变长，原图 base64 仍在文件里（体积不降）；且需在 `turn_end` 边界或自行调用 `appendContextEdit`。issue #13634 提议的正是"append-only context_edit 丢最老图"，实现在个人 fork（来源：笔记，2026-12-27，未复核）。
- 当前仓库的原型与 molt 选的是 `context` 钩子，理由见第 03.2 章：不写 session、不引入新条目、规则与存档解耦。**两条路各有取舍，本书没有做 context_edit 版的实现或实测。**

## 未验证与推断

- [推断] `context_edit` 若指向已被摘要覆盖的条目不起作用：由 `buildSessionProjection` 只从被选中条目收集 edit 推出，未单独写测试验证。
- [推断] edit 的缓存代价随位置变化、compaction 后首个请求要重写新前缀：由"前缀必须逐字一致"的官方描述推出，未抓包。
- [推断] 估算偏大可能使压缩更早触发：依据 1200 token/图与真实 usage 的差距（第 03 章），没有构造会话复现。
- 未验证：`session_before_compact` 扩展自带摘要时对 `firstKeptEntryId` 的校验细节；`/tree` 分支摘要（branch summarization）对图与 edit 的处理只在 `packages/coding-agent/src/core/compaction/branch-summarization.ts:230` 看到同样按 edit 投影，未通读。
- 未验证：`pi-durable`（roam 栈）的 `ContextEdit` 与核心 `context_edit` 的互通关系；本章只确认两个类型各自存在。
- 提案部分（用 `context_edit` 做图片替换）没有实现，也没有实测。
