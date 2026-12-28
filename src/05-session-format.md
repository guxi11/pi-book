# 05 session 格式

> 对应源码: `earendil-works/pi@v1.12.0` (145f6b3) · 本章状态: 已读 (`SessionManager` 全文件扫读; compaction 算法只看与格式有关的部分)

本章回答: **pi 的 session 文件到底长什么样、为什么一个 JSONL 文件里能有"多条分支"、分支 / fork / resume / compaction 各自改了文件的哪里**。

## 作用

结论先行:

1. session 是**追加写的 JSONL**: 第 1 行是 header (`type:"session"`, 不属于树), 之后每行一个 entry, 通过 `id` / `parentId` 连成树; 当前位置 (leaf) 不单独存, **加载时取文件里最后一个 entry 作 leaf** [确认: `packages/coding-agent/src/core/session-manager.ts:43-65`, `:1125-1144`]。
2. 一个文件里可以有多条分支: 回到早先节点继续写, 新 entry 的 `parentId` 指向那个旧节点, 旧 entry 一行不改 [确认: `packages/coding-agent/src/core/session-manager.ts:1629-1634`, `packages/coding-agent/docs/session-format.md:209-222`]。**发给模型的只有 leaf 到根这一条路径** (经 compaction 与 `context_edit` 投影), 其他分支不进请求 [确认: `packages/coding-agent/src/core/session-manager.ts:476-520`, `:546-576`]。
3. 并非所有 entry 都进上下文: `message` / `custom_message` / `branch_summary` / `compaction` 进; `model_change` / `thinking_level_change` / `usage` / `custom` / `label` / `session_info` / `context_edit` 自身不产生消息 [确认: `packages/coding-agent/src/core/session-manager.ts:439-474`]。其中 `context_edit` 不产生消息, 但**改写**它指向的那条 entry 的投影 (见 [04](04-compaction-context-edit.md))。
4. "写盘" 是同步的 `appendFileSync`, 每个 entry 一行, 没有批量缓冲; 但**首个 user/assistant 消息出现之前文件根本不存在** [确认: `packages/coding-agent/src/core/session-manager.ts:1196-1219`]。

## 关键文件

| 文件:行号 | 职责 | 标注 |
|---|---|---|
| `packages/coding-agent/src/core/session-manager.ts:41-55` | `CURRENT_SESSION_VERSION = 3`; `SessionHeader` (`id` / `timestamp` / `cwd` / `parentSession?`) | [确认] |
| `packages/coding-agent/src/core/session-manager.ts:57-195` | `SessionEntryBase` 与全部 entry 接口、`SessionEntry` 联合类型 | [确认] |
| `packages/coding-agent/src/core/session-manager.ts:264-285` | 会话 id (uuidv7) 与 entry id (8 位十六进制, 碰撞检查, 失败回退整 UUID) | [确认] |
| `packages/coding-agent/src/core/session-manager.ts:287-352` | v1→v2 (补 id/parentId)、v2→v3 (`hookMessage`→`custom`) 迁移 | [确认] |
| `packages/coding-agent/src/core/session-manager.ts:390-590` | 路径 / 上下文构造: `buildSessionPath` → `buildContextEntries` → `buildSessionProjection` → `buildSessionContext` | [确认] |
| `packages/coding-agent/src/core/session-manager.ts:630-680` | `loadEntriesFromFile`: 容忍坏行、校验首行 header、补末尾换行 | [确认] |
| `packages/coding-agent/src/core/session-manager.ts:1079-1144` | `newSession` / `_loadEntries` / `_buildIndex` (leaf = 最后一个 entry) | [确认] |
| `packages/coding-agent/src/core/session-manager.ts:1196-1258` | `_persist` (懒创建 + 追加) / `_appendEntry` / `appendMessage` | [确认] |
| `packages/coding-agent/src/core/session-manager.ts:1304-1331` | `appendCompaction`: 记 `firstKeptEntryId` 与系统提示检查点 | [确认] |
| `packages/coding-agent/src/core/session-manager.ts:1629-1680` | `branch` / `resetLeaf` / `branchWithSummary` | [确认] |
| `packages/coding-agent/src/core/session-manager.ts:1682-1795` | `createBranchedSession`: 抽出一条路径写成新文件 (fork / clone 用) | [确认] |
| `packages/coding-agent/src/core/agent-session-runtime.ts:227-393` | `switchSession` / `newSession` / `fork`: 换文件 = 拆旧 runtime、建新 runtime | [确认] |
| `packages/coding-agent/src/core/agent-session.ts:4248-4420` | `navigateTree` (`/tree`): 移动 leaf, 可选写 `branch_summary` | [确认] |
| `packages/coding-agent/docs/session-format.md:1-293` | 官方格式文档 (版本、各 entry 示例、上下文构造) | [确认] |

## 依赖

- 向内: 消息类型来自 pi-ai (`SystemMessage` / `UserMessage` / `AssistantMessage` / `ToolResultMessage` / `Usage`, `packages/ai/src/types.ts:593-640`) 与 agent-core 的 `AgentMessage` 联合 (含 `bashExecution` / `custom` / `branchSummary` / `compactionSummary`, `packages/coding-agent/src/core/messages.ts:29-70`) [确认]。
- 向外: `AgentSession` 在 `message_end` 时调用 `appendMessage` (见 [02](02-dataflow-hooks.md) 第 8 跳); compaction 与 `/tree` 通过 `appendCompaction` / `branchWithSummary` 写入摘要 entry; 扩展经 `pi.appendEntry()` 写 `custom` entry、`pi.setLabel()` 写 `label` entry (`packages/coding-agent/docs/extensions.md:1683-1752`) [确认]。
- 外部: 文件系统 (默认 `~/.pi/agent/sessions/--<编码后的 cwd>--/<时间戳>_<会话 id>.jsonl`, 目录编码见 `packages/coding-agent/src/core/session-manager.ts:592-597`; 文件名拼接见 `:1099-1102`) [确认]。Roam 栈的 session 存储不同, 见 [06.1](06-1-roam-sessions-process.md)。

## 结构与流程

### 文件生命周期

```mermaid
flowchart TD
    A["SessionManager.create / continueRecent / open"] --> B{"文件已存在?"}
    B -->|"否"| C["newSession: 内存里只有 header, 路径已定但不写盘"]
    B -->|"是"| D["loadEntriesFromFile: 逐行 JSON.parse, 坏行跳过, 首行必须是 session header"]
    D --> E["migrateToCurrentVersion: 版本低则迁移并整体重写"]
    E --> F["_buildIndex: byId 索引, leaf = 最后一个 entry"]
    C --> G["appendXxx: 先入内存, 再 _persist"]
    F --> G
    G --> H{"已有 user 或 assistant 消息?"}
    H -->|"否"| I["不写盘 (model_change 等先留内存)"]
    H -->|"是, 首次"| J["openSync wx: 把内存全部 entry 一次写出"]
    H -->|"是, 之后"| K["appendFileSync: 追加一行"]
    I --> G
    J --> G
    K --> G
```

要点 (均 [确认], 出自 `packages/coding-agent/src/core/session-manager.ts`):

- **懒创建**: `_persist` 在 `flushed=false` 时, 若 `_hasConversation()` (存在 user 或 assistant 消息) 为假就直接 return (`:1202-1207`)。所以会话刚开、`model_change` / `thinking_level_change` / system 消息已经在内存里, 但文件要等到第一条 user 或 assistant 消息才出现; 首次以 `wx` 模式整体写出 (`:1208-1217`), 之后逐条 `appendFileSync` (`:1218-1219`)。交互模式里 "会话文件与 resume 命令在第一个 prompt 写入时才出现" 的注释与此一致 (`packages/coding-agent/src/modes/interactive/interactive-mode.ts:3672-3673`)。
- **写失败回滚内存**: `_appendEntry` 先 push 进 `fileEntries` / `byId` 并移动 leaf, 写盘抛错则 pop 并还原 leaf, 避免出现"指向不存在父节点"的后代 (`:1222-1243`)。
- **读时容错**: 坏 JSON 行直接跳过 (`:619-627`); 首行不是带字符串 `id` 的 `session` 头则当作非 pi 会话返回空 (`:671-677`); 文件末尾缺换行会补一个 `\n` (`:678`)。
- **迁移会重写整个文件**: 版本 < 3 时加载后 `_rewriteFile()` 覆盖原文件 (`:1107-1123`, `:1146-1157`)。这是整个格式里**唯一会改写已有行**的路径。

### header 与 entry 类型

header 是第 1 行, 形如 `{"type":"session","version":3,"id":…,"timestamp":…,"cwd":…,"parentSession"?:…}` (`packages/coding-agent/src/core/session-manager.ts:43-49`), 不含 `id/parentId` 以外的树字段; `parentSession` 只在 fork / clone / 带父会话的新会话里出现 (`:1079-1105`, `packages/coding-agent/src/core/agent-session-runtime.ts:333`) [确认]。

其余每行都带 `SessionEntryBase`: `type` / `id` / `parentId` / `timestamp` (ISO 字符串) (`:57-62`)。

| `type` | 定义 | 关键字段 | 进 LLM 上下文? | 谁写 | 标注 |
|---|---|---|---|---|---|
| `message` | `packages/coding-agent/src/core/session-manager.ts:64-67` | `message: AgentMessage` (system / user / assistant / toolResult / bashExecution / custom) | 是, 原样 | `AgentSession` 在 `message_end` (`packages/coding-agent/src/core/agent-session.ts:1285`) | [确认] |
| `thinking_level_change` | `:69-72` | `thinkingLevel` | 否, 但决定恢复时的 thinking level (`:418-435`) | 新建会话 (`packages/coding-agent/src/core/sdk.ts:438`)、切换时 (`packages/coding-agent/src/core/agent-session.ts:2906`) | [确认] |
| `model_change` | `:74-78` | `provider`, `modelId` | 否, 决定恢复时的模型 | `packages/coding-agent/src/core/agent-session.ts:706`, `:2772`, `:2835`, `:2866` | [确认] |
| `usage` | `:80-89` | `kind`, `provider`, `model`, `usage`, `note?` | 否, 只计入 token/成本合计 | `appendUsage` (`:1287`), 扩展 `pi.appendUsage()` | [确认] |
| `compaction` | `:91-104` | `summary`, `firstKeptEntryId`, `tokensBefore`, `details?`, `usage?`, `fromHook?`, `systemMessage?` | 是: 摘要 + 系统提示检查点 | `appendCompaction` (`:1304-1331`) | [确认] |
| `branch_summary` | `:106-117` | `fromId`, `summary`, `details?`, `usage?`, `fromHook?` | 是 (转成 `branchSummary` 消息) | `branchWithSummary` (`:1650-1680`) | [确认] |
| `custom` | `:128-133` | `customType`, `data?` | 否 (扩展自己的状态) | `appendCustomEntry` (`:1333`) | [确认] |
| `custom_message` | `:159-166` | `customType`, `content`, `display`, `details?` | 是 (转成 `custom` 消息) | `appendCustomMessageEntry` (`:1389`) | [确认] |
| `context_edit` | `:175-181` | `targetId`, `replacement` (`null` 或 `{content}`) | 不产生消息; 改写 `targetId` 的投影 | `appendContextEdit` (`:1410`) | [确认] |
| `label` | `:135-140` | `targetId`, `label` (`undefined` 清除) | 否 | `appendLabelChange` (`:1491`) | [确认] |
| `session_info` | `:142-145` | `name?` | 否 | `appendSessionInfo` (`:1347`) | [确认] |

补充 (均 [确认]):

- **system 消息就是 `message` entry**, 没有独立的"prompt 状态"entry: 第一次请求前由 `_prepareRun` 把 `_preparePromptAndToolLoadout` 产生的 system 消息放到起始消息之前 (`packages/coding-agent/src/core/agent-session.ts:2137-2139`), 之后 system prompt 或工具集变化以**补丁式** system 消息追加 (`sections` 按名替换、`null` 删除; `toolsAdded` / `toolsRemoved`) (`packages/ai/src/types.ts:593-609`, `packages/coding-agent/docs/session-format.md:78-90`)。
- `context_edit` 只能指向**当前活动分支上**的 user / assistant / toolResult / custom_message entry, 否则抛错 (`packages/coding-agent/src/core/session-manager.ts:1410-1436`); 同一目标多次编辑以活动分支上最后一条为准 (`:546-576`, `edits.set(entry.targetId, entry)` 按路径顺序覆盖)。
- `custom` 与 `custom_message` 的区别是**是否进上下文**, 不是"谁写的" (`:119-133`, `:147-166`)。
- 另有两类 `AgentMessage` 角色只存在于内存或由其它 entry 派生: `compactionSummary` / `branchSummary` 是读 `compaction` / `branch_summary` entry 时现造的消息 (`:439-474`), 不会作为 `message` entry 出现 (`appendMessage` 的注释明确禁止直接写入, `:1243-1246`) [确认]。

### 树与 leaf

```mermaid
graph TD
    H["header (不在树里)"]
    M["model_change"] --> T["thinking_level_change"] --> S["message: system"] --> U1["message: user 1"]
    U1 --> A1["message: assistant (toolCall)"] --> R1["message: toolResult"] --> A2["message: assistant"]
    A2 --> U2["message: user 2 (旧分支)"] --> A3["message: assistant"]
    A2 --> U3["message: user 3 (新分支)"] --> A4["message: assistant"] --> L["label"] --> C["compaction"] --> U4["message: user 4 (leaf)"]
```

`getTree()` 以 `parentId` 建树: `parentId` 为 `null` 或指向自己的当根; 找不到父节点的"孤儿"也当根; 同级按时间排序 (`packages/coding-agent/src/core/session-manager.ts:1579-1625`) [确认]。**多根是合法的**: `resetLeaf()` 把 leaf 置 `null`, 下一个 entry 的 `parentId` 就是 `null` (`:1641-1643`); `branchWithSummary(null, …)` 同理 (`:1650-1680`) [确认]。

### 最小示例 (自行构造, 非真实 session)

下面是上图对应的 JSONL, 字段按类型定义裁剪过 (省略 `usage` 明细与长文本; 时间戳、id 为虚构)。每行一个 JSON 对象, 这里为排版把 `message` 内容缩短:

```jsonl
{"type":"session","version":3,"id":"0190-demo","timestamp":"2026-01-01T10:00:00.000Z","cwd":"~/demo"}
{"type":"model_change","id":"01a00001","parentId":null,"timestamp":"2026-01-01T10:00:00.010Z","provider":"anthropic","modelId":"claude-x"}
{"type":"thinking_level_change","id":"01a00002","parentId":"01a00001","timestamp":"2026-01-01T10:00:00.020Z","thinkingLevel":"off"}
{"type":"message","id":"01a00003","parentId":"01a00002","timestamp":"2026-01-01T10:00:01.000Z","message":{"role":"system","content":"You are a coding assistant.","sections":{"cwd":"~/demo"},"toolsAdded":[{"name":"read","description":"Read a file","parameters":{}}],"timestamp":1767261601000}}
{"type":"message","id":"01a00004","parentId":"01a00003","timestamp":"2026-01-01T10:00:01.100Z","message":{"role":"user","content":[{"type":"text","text":"list the files"}],"timestamp":1767261601100}}
{"type":"message","id":"01a00005","parentId":"01a00004","timestamp":"2026-01-01T10:00:03.000Z","message":{"role":"assistant","content":[{"type":"toolCall","id":"call_1","name":"read","arguments":{"path":"."}}],"api":"anthropic-messages","provider":"anthropic","model":"claude-x","usage":{"input":10,"output":5,"cacheRead":0,"cacheWrite":0,"totalTokens":15,"cost":{"input":0,"output":0,"cacheRead":0,"cacheWrite":0,"total":0}},"stopReason":"toolUse","timestamp":1767261603000}}
{"type":"message","id":"01a00006","parentId":"01a00005","timestamp":"2026-01-01T10:00:03.200Z","message":{"role":"toolResult","toolCallId":"call_1","toolName":"read","content":[{"type":"text","text":"a.ts b.ts"}],"isError":false,"timestamp":1767261603200}}
{"type":"message","id":"01a00007","parentId":"01a00006","timestamp":"2026-01-01T10:00:05.000Z","message":{"role":"assistant","content":[{"type":"text","text":"Two files."}],"api":"anthropic-messages","provider":"anthropic","model":"claude-x","usage":{"input":30,"output":4,"cacheRead":10,"cacheWrite":0,"totalTokens":44,"cost":{"input":0,"output":0,"cacheRead":0,"cacheWrite":0,"total":0}},"stopReason":"stop","timestamp":1767261605000}}
{"type":"message","id":"01a00008","parentId":"01a00007","timestamp":"2026-01-01T10:01:00.000Z","message":{"role":"user","content":[{"type":"text","text":"add tests"}],"timestamp":1767261660000}}
{"type":"message","id":"01a00009","parentId":"01a00008","timestamp":"2026-01-01T10:01:09.000Z","message":{"role":"assistant","content":[{"type":"text","text":"Done (first attempt)."}],"api":"anthropic-messages","provider":"anthropic","model":"claude-x","usage":{"input":50,"output":8,"cacheRead":30,"cacheWrite":0,"totalTokens":88,"cost":{"input":0,"output":0,"cacheRead":0,"cacheWrite":0,"total":0}},"stopReason":"stop","timestamp":1767261669000}}
{"type":"message","id":"01a0000a","parentId":"01a00007","timestamp":"2026-01-01T10:02:00.000Z","message":{"role":"user","content":[{"type":"text","text":"add tests with vitest"}],"timestamp":1767261720000}}
{"type":"message","id":"01a0000b","parentId":"01a0000a","timestamp":"2026-01-01T10:02:10.000Z","message":{"role":"assistant","content":[{"type":"text","text":"Done (vitest)."}],"api":"anthropic-messages","provider":"anthropic","model":"claude-x","usage":{"input":60,"output":9,"cacheRead":40,"cacheWrite":0,"totalTokens":109,"cost":{"input":0,"output":0,"cacheRead":0,"cacheWrite":0,"total":0}},"stopReason":"stop","timestamp":1767261730000}}
{"type":"label","id":"01a0000c","parentId":"01a0000b","timestamp":"2026-01-01T10:02:20.000Z","targetId":"01a00007","label":"before-tests"}
{"type":"compaction","id":"01a0000d","parentId":"01a0000c","timestamp":"2026-01-01T10:30:00.000Z","summary":"User listed files, then asked for vitest tests; done.","firstKeptEntryId":"01a0000a","tokensBefore":109,"systemMessage":{"role":"system","content":"You are a coding assistant.","timestamp":1767263400000}}
{"type":"message","id":"01a0000e","parentId":"01a0000d","timestamp":"2026-01-01T10:31:00.000Z","message":{"role":"user","content":[{"type":"text","text":"now document it"}],"timestamp":1767263460000}}
```

怎么读这份示例 (推演, 对应 `buildContextEntries` 的规则 `packages/coding-agent/src/core/session-manager.ts:476-520`) [确认: 规则; 示例本身为构造]:

- 文件最后一行是 `01a0000e`, 所以加载后 leaf = `01a0000e`。leaf → 根的路径是: `01a00001 … 01a00007 → 01a0000a → 01a0000b → 01a0000c → 01a0000d → 01a0000e`; `01a00008` / `01a00009` 是被放弃的旧分支 (它们的 `parentId` 虽然也指向 `01a00007`, 但不在 leaf 路径上), 不会进请求。
- 路径上有 compaction `01a0000d`, 其 `firstKeptEntryId = 01a0000a`: 送给模型的是 `[compaction (系统检查点 + 摘要), 01a0000a, 01a0000b, 01a0000c (label, 无消息), 01a0000e]`; `01a00003` 的 system 消息在 firstKept 之前, 被 compaction 里的 `systemMessage` 检查点取代; 更早的 `01a00004…01a00007` 只以摘要形式存在。
- `label` 指向 `01a00007`, 但标签本身是**追加在当前 leaf 之后的新 entry** (`parentId` = 当时的 leaf), 不会改动 `01a00007` 那一行 (`packages/coding-agent/src/core/session-manager.ts:1491-1517`)。

### 分支、fork、clone、resume 各改了什么

| 操作 | 入口 | 对文件的影响 | 标注 |
|---|---|---|---|
| `/tree` 选一个旧 entry 继续 | `packages/coding-agent/src/core/agent-session.ts:4248` → `branch(newLeafId)` (`:4398`) | **不写任何东西**, 只改内存里的 `leafId` (`packages/coding-agent/src/core/session-manager.ts:1629-1634`); 下一个 `appendXxx` 以它为 `parentId` 才形成分支 | [确认] |
| `/tree` 并生成摘要 | `branchWithSummary` (`packages/coding-agent/src/core/agent-session.ts:4380-4387`) | 追加一个 `branch_summary` entry: `parentId` = 目标节点, `fromId` = 离开前的 leaf; 可再追加 `label` | [确认] |
| `/fork` (从某条 user 消息前分叉) | `packages/coding-agent/src/core/agent-session-runtime.ts:297-393` → `createBranchedSession(parentId)` | **新建一个文件**: header 带 `parentSession` 指向原文件, 只含 root→目标的路径 (label 重建), 原文件不变; 若目标是首条消息之前则建空新会话 | [确认] |
| `/clone` | `packages/coding-agent/src/modes/interactive/interactive-mode.ts:5916-5924` → `fork(leafId, {position:"at"})` | 同上, 目标是当前 leaf, 即复制整条活动分支 | [确认] |
| `--continue` / `/resume` | `findMostRecentSession` (按文件 mtime 取最新, `:754-773`) / `switchSession` (`packages/coding-agent/src/core/agent-session-runtime.ts:227-253`) | 只读; 取消旧 runtime、按新文件重建 runtime, 触发 `session_before_switch` / `session_start` 事件 | [确认] |
| `/new` | `packages/coding-agent/src/core/agent-session-runtime.ts:261-295` | 新建 `SessionManager`, 文件待首条消息才出现 | [确认] |
| 旧版本文件被打开 | `_loadEntries` (`packages/coding-agent/src/core/session-manager.ts:1107-1123`) | 迁移后**重写整个文件** | [确认] |

`createBranchedSession` 有两个细节 (`packages/coding-agent/src/core/session-manager.ts:1682-1795`) [确认]: ① `label` entry 会被摘出路径再统一追加到末尾 (因为 label 本身是树节点, 删掉它要把后代重新连到前一个非 label 节点); ② `compaction` 的 `firstKeptEntryId` 若指向被摘掉的 label, 会被改指向替代节点, 自指 (self-retaining, `firstKeptEntryId === id`) 的则保持。

### 与 compaction 的关系

- compaction **只追加一个 `compaction` entry, 不删不改旧 entry** (`packages/coding-agent/src/core/session-manager.ts:1304-1331`; 官方: "The original entries remain in the session tree", `packages/coding-agent/docs/how-pi-works.md:31`) [确认]。
- 它记录 `firstKeptEntryId` (保留区间的起点) 与 `tokensBefore`; 阈值与保留量的默认值是 `reserveTokens=16384`、`keepRecentTokens=20000` (`packages/coding-agent/src/core/compaction/compaction.ts:126-130`) [确认]。**"保留 0 条" 的写法**: `appendCompaction` 收到 `firstKeptEntryId=null` 时把它设成自己的 `id` (`:1319`) [确认]。
- 它还把**当时完整的 system 消息检查点**存进 `systemMessage` (`:1311`, `:1326`), 重建上下文时它成为首条 system 消息, 并丢弃保留区间里的旧 system 消息 (`:476-520`, `:439-474`) [确认]。这使得"补丁式 system 消息"不必从头重放 (推断见末节)。
- `buildContextEntries` 取路径上**最后一个** compaction; 如果更早的 compaction 恰好落在最新 compaction 的保留区间里, 它会被保留进列表, 但 `buildSessionProjection` 对 index>0 的 compaction 不产出消息 (`:546-576`, 注释 `:561-565`) [确认]。
- 估算上下文大小时用的是 `buildSessionProjection` 的结果, 即**已经折叠了 compaction 与 `context_edit` 的消息** (`packages/coding-agent/src/core/agent-session.ts:886`, `:1082-1085`) [确认]。细节见 [04](04-compaction-context-edit.md)。

## 取舍与坑

- **leaf 不落盘。** `/tree` 切到旧节点但没发新消息就退出, 下次 resume 的 leaf 仍是**文件里最后一个 entry**, 而不是你离开时站的位置 [推断: 依据 `branch()` 只改内存 `leafId` (`packages/coding-agent/src/core/session-manager.ts:1629-1634`) 与 `_buildIndex` 取最后一个 entry 为 leaf (`:1128-1134`); 没有实测]。想"固定"分支位置, 要写点什么 (例如打 label 或发消息)。
- **"追加写" 的例外是迁移。** 只有 v1/v2 → v3 迁移会 `_rewriteFile()` 重写整个文件 (`:1146-1157`); 手工改文件、`/fork` 改的是**新文件**, 不动旧文件。
- **entry id 只有 8 位十六进制**, 同一文件内做碰撞检查 (`:277-285`); 跨文件不保证唯一, 所以 `/fork` 出来的文件里 id 与原文件相同 (路径条目原样复制, `:1705-1717`)。引用 entry 时要连同 session id 一起用 [推断: 依据 `generateId` 只查本文件 `byId`; `createBranchedSession` 复用原 id]。
- **孤儿 entry 当根。** 手工删行或损坏会让 `parentId` 悬空, `getTree()` 把它当根 (`:1597-1601`); 但 `buildSessionPath` 沿 `parentId` 走到索引里找不到就**停下** (`:405-410`), 后果是上下文被截断而不报错 [确认: 代码行为; 实际影响为推断]。
- **文件含完整对话与工具输出**, 导出 / 分享前要自己审 (`packages/coding-agent/docs/sessions.md:76`) [确认]。本书示例全部为构造数据, 不含真实 session。
- **官方文档与代码有一处措辞差异**: 文档称 compaction 的 `firstKeptEntryId` "required", 代码接口类型是 `string` (`:91-96`) 而草稿 entry 允许 `null` (`packages/coding-agent/src/core/extensions/types.ts:1050-1056` 的 `CompactionEntryDraft`); 落盘前统一成非空字符串 (`:1319`), 两者不矛盾 [确认]。

## 未验证与推断

- [推断] "leaf 不落盘, resume 回到文件最后一个 entry" —— 依据: `branch()` 与 `_buildIndex` 的代码形状; 未实测 `/tree` 后重开会话。
- [推断] compaction 的 `systemMessage` 检查点用来避免重放补丁式 system 消息 —— 依据: 字段注释 "Complete prompt and tool state at this compaction boundary" (`packages/coding-agent/src/core/session-manager.ts:102-103`) 与 `buildContextEntries` 丢弃保留区间 system 消息的行为; 设计动机本身未在源码中找到明文。
- [推断] 跨文件 entry id 可能重复 —— 依据同上。
- 未验证: `usage` entry 的隐藏逻辑 (官方称"Pi 隐藏于会话树"), 只确认了类型与写入函数, 未读 UI 侧过滤。
- 未验证: `bashExecution` 消息 (`!` 命令) 的落盘位置 (`packages/coding-agent/src/core/agent-session.ts:4181`, `:4213` 调 `appendMessage`, 其与 leaf 的交互在流式期间会先排队, 细节未读)。
- 未验证: `readSessionHeader` 的 1 MiB 扫描上限等发现逻辑 (`packages/coding-agent/src/core/session-manager.ts:682-750`) 仅粗读。
- 未实测: 示例 JSONL 没有真的喂给 `SessionManager` 解析; 其合法性来自对照类型定义。
