# 02 一次输入的数据流与扩展钩子

> 对应源码: `earendil-works/pi@v1.12.0` (145f6b3) · 本章状态: 已读 (CLI 栈主路径; Roam 栈不在本章)

本章回答两个问题: **用户敲下回车之后, 数据经过哪几跳才变成 provider 请求、又怎样回写到 session**; **extension 能在哪些点插手、能改什么、改了会不会落盘**。

## 作用

结论先行:

1. 一次输入要过 **三层**: TUI/模式层 (`InteractiveMode`) → 会话层 (`AgentSession`, coding-agent 包) → 通用循环层 (`Agent` + `runLoop`, agent-core 包) → provider 适配器 (pi-ai 包)。扩展事件几乎全部由会话层的 `AgentSession` 与 `ExtensionRunner` 触发, agent-core 自己不认识 extension, 只暴露回调 (`transformContext`、`beforeToolCall`、`finishTurn`、`onPayload` 等) [确认: `packages/coding-agent/src/core/sdk.ts:396-428`, `packages/coding-agent/src/core/agent-session.ts:741-742`]。
2. 钩子分 **三类落点**: ① 改**输入**文本 (`input`); ② 改**这一次请求** (`context` / `context_with_system` / `before_provider_headers` / `before_provider_request`), 这类改动**不写入 session**, 只影响本次发出的字节; ③ 改**会进 session 的东西** (`message_end` 替换消息、`tool_result` 改工具结果、`turn_end` / `agent_before_settle` 追加 entry)。判断"持久化与否"是写 extension 前最该先想清的事 [确认: 见下文逐项行号]。
3. 所有钩子**按 extension 加载顺序、再按注册顺序串行**执行, 链式传递; handler 抛错一般被 `emitError` 吞掉继续, 唯独 `tool_call` 例外: 抛错等于**拦截该工具调用** (fail-closed) [确认: `packages/coding-agent/src/core/extensions/runner.ts:1262-1280`, `packages/coding-agent/src/core/agent-session.ts:774-798`, `packages/agent/src/agent-loop.ts:771-778`]。

## 关键文件

| 文件:行号 | 职责 | 标注 |
|---|---|---|
| `packages/coding-agent/src/cli.ts:5-6` | 二进制入口: `setupCli()` 后 `main(argv)` | [确认] |
| `packages/coding-agent/src/main.ts:111-121` | `resolveAppMode`: rpc / json / print / interactive 四选一 (非 TTY 自动 print) | [确认] |
| `packages/coding-agent/src/main.ts:1046-1087` | 三种模式的分发: `runRpcMode` / `new InteractiveMode` / `runPrintMode` | [确认] |
| `packages/coding-agent/src/modes/interactive/interactive-mode.ts:3452-3655` | 编辑器 `onSubmit`: 斜杠命令、`!` bash、排队 (steer / followUp)、普通提交 | [确认] |
| `packages/coding-agent/src/modes/interactive/interactive-mode.ts:1417-1420` | 主循环: `getUserInput()` → `session.prompt(userInput)` | [确认] |
| `packages/coding-agent/src/core/agent-session.ts:2257-2305` | `AgentSession.prompt()`: 命令 → 预处理 → 起 run | [确认] |
| `packages/coding-agent/src/core/agent-session.ts:2205-2222` | `_runInputHandlers`: 触发 `input` | [确认] |
| `packages/coding-agent/src/core/agent-session.ts:2037-2084` | `_startRun`: 准备 → `agent.prompt` → 后处理循环 → `agent_settled` | [确认] |
| `packages/coding-agent/src/core/agent-session.ts:2090-2141` | `_prepareRun`: 先 compaction 检查, 再 `before_agent_start`, 组装起始消息 | [确认] |
| `packages/coding-agent/src/core/sdk.ts:396-428` | 构造 `Agent`: 注入 `streamFn` / `onPayload` / `transformContext` 等回调 | [确认] |
| `packages/agent/src/agent-loop.ts:172-330` | `runLoop`: 双层循环 (内层: 工具与 steering; 外层: follow-up) | [确认] |
| `packages/agent/src/agent-loop.ts:390-486` | `streamAssistantResponse`: transform → convert → streamFn → 事件 | [确认] |
| `packages/agent/src/agent-loop.ts:518-680`, `:708-780`, `:862-912` | 工具批执行、`prepareToolCall` (含 `beforeToolCall`)、`finalizeExecutedToolCall` (含 `afterToolCall`) | [确认] |
| `packages/coding-agent/src/core/extensions/runner.ts:1049-1107` | `emitBoundary`: `turn_end` / `agent_before_settle` 的草稿 entry + continue 协议 | [确认] |
| `packages/coding-agent/src/core/extensions/runner.ts:1318-1379` | `emitContext`: `context` 与 `context_with_system` 两阶段 | [确认] |
| `packages/coding-agent/src/core/extensions/types.ts:940-1260` | 事件 payload 类型; 结果类型在 `:1501-1570` | [确认] |
| `packages/coding-agent/src/core/agent-session.ts:1219-1330` | `_handleAgentEvent`: 先发扩展事件, 再通知监听者, 再**写 session** | [确认] |
| `packages/coding-agent/src/core/session-manager.ts:1202-1258` | `_persist` / `_appendEntry` / `appendMessage`: 追加一行 JSON | [确认] |
| `packages/coding-agent/docs/extensions.md:307-411` | 官方事件生命周期图与各钩子顺序 | [确认] |

## 依赖

- 向内: `AgentSession` 依赖 agent-core 的 `Agent` 与 pi-ai 的 `Message` / `Model` 类型; `sdk.ts` 用 `ModelRuntime` 把 `streamFn` 接到 pi-ai (`packages/coding-agent/src/core/sdk.ts:405-415`) [确认]。依赖边见 [01 总览](01-overview.md)。
- 向外: RPC / print / JSON / SDK 模式共用同一个 `AgentSession.prompt()` (`packages/coding-agent/src/modes/print-mode.ts:138-142`, `packages/coding-agent/src/modes/rpc/rpc-mode.ts:409-421`), 所以**同一套钩子在所有模式下都生效** [确认]; `how-pi-works.md` 的原话是 "All interfaces use the same agent and session mechanisms" (`packages/coding-agent/docs/how-pi-works.md:39`) [确认]。
- 持久化: session 文件格式见 [05 session 格式](05-session-format.md); compaction 与 `context_edit` 的细节见 [04](04-compaction-context-edit.md); 图片在请求体里的去留见 [03](03-images-context.md)。

## 结构与流程

### 一次输入的逐跳追踪

```mermaid
sequenceDiagram
    autonumber
    participant U as "用户 / TUI"
    participant S as "AgentSession"
    participant X as "ExtensionRunner"
    participant A as "Agent runLoop"
    participant P as "ModelRuntime / pi-ai 适配器"
    participant T as "工具"
    participant M as "SessionManager (jsonl)"

    U->>S: prompt(text)
    S->>S: 以 / 开头则尝试扩展命令 (命中即结束, 不触发 input)
    S->>X: emit input
    X-->>S: continue / transform / handled
    S->>S: 展开 skill 命令与 prompt template
    S->>S: 起 run: 先 compaction 检查
    S->>X: emit before_agent_start
    X-->>S: 追加 custom message / 覆盖 system prompt
    S->>A: agent.prompt(messages)
    A->>A: agent_start, turn_start, 起始消息 message_start/end
    A->>X: context, context_with_system (经 transformContext)
    A->>P: streamFn(model, llmContext)
    P->>X: before_provider_headers
    P->>X: before_provider_request (经 onPayload)
    P-->>A: 流式事件, 同时触发 after_provider_response / provider_stream_event
    A->>S: message_end (assistant)
    S->>X: message_end 可替换消息
    S->>M: appendMessage 追加一行
    A->>T: tool_execution_start, 校验参数
    T->>X: tool_call 可拦截或改 input
    T-->>A: 执行并得到结果
    A->>X: tool_result 可改结果
    A->>S: message_end (toolResult)
    S->>M: appendMessage
    A->>X: turn_end 可追加 entry 并要求续跑
    A->>A: 有 tool call 则回到第 11 步, 否则 agent_end
    S->>X: agent_before_settle, 再 agent_settled
```

逐跳说明 (每跳给出文件:行):

**1. 模式层 → 会话层。** 入口 `cli.ts` 调 `main()` (`packages/coding-agent/src/cli.ts:5-6`), `resolveAppMode` 按 `--mode` / `--print` / TTY 选模式 (`packages/coding-agent/src/main.ts:111-121`) [确认]。交互模式里, 编辑器 `onSubmit` 先处理 `/settings`、`/model`、`/quit` 等内置命令和 `!` / `!!` bash (`packages/coding-agent/src/modes/interactive/interactive-mode.ts:3452-3620`); 正在 compaction 或流式输出时, 普通文本不直接开新 run, 而是排队 / 以 `streamingBehavior: "steer"` 调 `prompt()` (`:3624-3641`); 其余走 `onInputCallback` 交给主循环的 `getUserInput()` (`:3646-3654`, `:4578-4590`), 主循环再调 `session.prompt()` (`:1417-1420`) [确认]。bash 命令走独立的 `user_bash` 事件 (`packages/coding-agent/src/core/extensions/runner.ts:1282`), 不经 `prompt()` [确认]。

**2. `prompt()` 的预处理顺序。** `prompt()` 先判断: 文本以 `/` 开头且允许展开时, 先试扩展命令, 命中就执行 handler 并**直接返回, 不触发 `input`** (`packages/coding-agent/src/core/agent-session.ts:2266-2273`, `:2388-2410`); 否则进入 `_preparePrompt`: 先 `input` 钩子, 再展开 `/skill:name` 与 `/template` (`:2314-2345`) [确认]。这个顺序与官方文档一致 (`packages/coding-agent/docs/extensions.md:311-320`) [确认]。若此刻已在流式输出, 文本被 `_queuePrompt` 排进当前 run (steer / followUp), 不触发 `before_agent_start` (`:2284-2292`) [确认]。

**3. 起 run 与 `before_agent_start`。** `_startRun` 把会话标成忙碌, 调 `_prepareRun` (`packages/coding-agent/src/core/agent-session.ts:2037-2050`); `_prepareRun` 先检查上一条 assistant 消息是否需要 compaction (`:2090-2096`), 再 `emitBeforeAgentStart` (`:2099`)。handler 看到的事件带当前 `systemPrompt` (只读渲染结果) 与可原地改的 `systemPromptOptions`; 返回 `{ message }` 会作为 custom message 追加到起始消息之后, 返回 `{ systemPrompt }` 会整体覆盖本次 system prompt (`packages/coding-agent/src/core/extensions/runner.ts:1440-1490`, `packages/coding-agent/src/core/extensions/types.ts:1554-1558`) [确认]。起始用户消息在此之后才组装, 图片在 `before_agent_start` 之后才做 resize 归一化 (`packages/coding-agent/src/core/agent-session.ts:2112-2119`) [确认]。

**4. 进入 agent-core。** `this.agent.prompt(messages)` (`packages/coding-agent/src/core/agent-session.ts:2063`) → `Agent.prompt` → `runAgentLoop` (`packages/agent/src/agent.ts:451`, `packages/agent/src/agent-loop.ts:111-134`): 发 `agent_start`、`turn_start`, 起始消息各发一对 `message_start/end` [确认]。`AgentSession` 订阅了 `Agent` 的全部事件 (`packages/coding-agent/src/core/agent-session.ts:573`), 在 `_handleAgentEvent` 里**先把对应的扩展事件发出去, 再通知监听者, 最后才写 session** (`:1262-1264`, `:1267-1285`) [确认]。这个顺序就是 `message_end` 钩子能"改写后再落盘"的原因。

**5. 每轮请求前: `context` 两阶段。** `runLoop` 内层循环每轮: (可选) `prepareNextTurn` → 把 steering / 预备消息逐条发 `message_start/end` 并推入 context (`packages/agent/src/agent-loop.ts:191-225`) → `prepareRequest` (`:227-246`) → `streamAssistantResponse`。其中 `transformContext(messages)` (`:399-401`) 在 sdk 里接到 `runner.emitContext` (`packages/coding-agent/src/core/sdk.ts:421-425`)。`emitContext` 先对消息 `structuredClone`, 依次交给各 `context` handler (只看到去掉 system 的对话, 可返回新数组或原地改, pi 之后恢复 system 与工具状态); 然后再交给 `context_with_system` handler (看到完整 transcript, 输出**原样发送**, 删掉开头的 system 消息会报错但仍按 handler 输出走) (`packages/coding-agent/src/core/extensions/runner.ts:1318-1379`) [确认]。这一步的结果**只用于本次请求, 不回写 agent state 与 session** —— `streamAssistantResponse` 里 `messages` 是局部变量, 之后 `context.messages` 仍是原数组 (`packages/agent/src/agent-loop.ts:395-410`, `:430-477`) [确认]。

**6. 转换与 provider 请求。** `convertToLlm` 把 pi 内部消息 (bashExecution、custom、compactionSummary 等) 转成标准 `Message[]` (`packages/agent/src/agent-loop.ts:404`, `packages/coding-agent/src/core/messages.ts:157`); sdk 在其外包了一层 `blockImages` 过滤 (`packages/coding-agent/src/core/sdk.ts:285-289`, 注释称 defense-in-depth) [确认]。随后 `streamFn` (`packages/agent/src/agent-loop.ts:412`) 调到 `modelRuntime.streamSimple` (`packages/coding-agent/src/core/sdk.ts:405-415`)。在 pi-ai 的 `Models` 层先解析鉴权并合并 headers, **`before_provider_headers` 在这里触发** (`packages/ai/src/models.ts:925-966`, 具体在 `:952`), handler 原地改 `headers`, `null` 值删除该 header (`packages/coding-agent/src/core/extensions/types.ts:966-973`) [确认]。

**7. `before_provider_request`。** 每个 provider 适配器在构造好请求体之后、发 HTTP 之前调用 `options.onPayload(params, model)`, 返回非 `undefined` 就**整体替换** payload; 例如 Anthropic 适配器 `packages/ai/src/api/anthropic-messages.ts:809-812`, OpenAI Responses `packages/ai/src/api/openai-responses.ts:207`, Bedrock `packages/ai/src/api/bedrock-converse-stream.ts:316` [确认: 这三处读过; 其余适配器 grep 出同形调用, 未逐个读]。sdk 把它接到 `runner.emitBeforeProviderRequest` (`packages/coding-agent/src/core/sdk.ts:365-369`), handler 链式传递 `payload` (`packages/coding-agent/src/core/extensions/runner.ts:1381-1410`) [确认]。**payload 是 provider 专用格式** (Anthropic Messages、OpenAI Responses 等各不相同), 所以改它的 extension 要自己按 `model.api` 适配 [推断: 依据各适配器 `params` 类型不同]。响应侧: HTTP 响应到达时触发 `after_provider_response` (`packages/coding-agent/src/core/sdk.ts:370-379`, 适配器里 `packages/ai/src/api/anthropic-messages.ts:848`), 每个解析出的流事件触发 `provider_stream_event` (`packages/coding-agent/src/core/sdk.ts:381-394`) [确认]; 二者只观察, 不能改 [确认: 返回值未被使用]。

**8. 响应流 → `message_end` → 落盘。** 流式过程中 `streamAssistantResponse` 发 `message_start`、一串 `message_update`、最终 `message_end` (`packages/agent/src/agent-loop.ts:425-477`)。会话层收到 `message_end` 后: ① `emitMessageEnd` 让 handler 链式返回替换消息 (必须保持 role; 替换以**原地改对象**的方式生效, 使 agent state、监听者与随后的持久化看到同一份) (`packages/coding-agent/src/core/agent-session.ts:1406-1424`, `:1454-1475`, `packages/coding-agent/src/core/extensions/runner.ts:1164-1201`); ② 随后 `appendMessage` 写入 session (`packages/coding-agent/src/core/agent-session.ts:1267-1285`) → `_appendEntry` 先更新内存再 `_persist` (`packages/coding-agent/src/core/session-manager.ts:1222-1245`) → **`appendFileSync` 追加一行 JSON** (`:1217-1219`) [确认]。注意 `_persist` 在会话里还没有 user/assistant 消息时**不写文件** (`:1196-1215`), 首次写入是整体 `wx` 创建 [确认]。

**9. 工具调用。** 助手消息含 tool call 时 (stopReason 为 `length` 的截断消息会被整批判失败而不执行, `packages/agent/src/agent-loop.ts:271-283`), `executeToolCalls` 逐个 (或并行) 处理 (`:518-680`): 先发 `tool_execution_start` (`:552-557`), `prepareToolCall` 找工具、校验参数, 然后调 `beforeToolCall` → `tool_call` 钩子 (`:737-760`; 会话层 `packages/coding-agent/src/core/agent-session.ts:774-798`)。handler 可 `{ block: true, reason }` 拦截, 或**原地改 `event.input`** 改参数 (`packages/coding-agent/src/core/extensions/types.ts:1512-1522`) [确认]; handler 抛错 → `prepareToolCall` 的 `catch` 把它变成 error 工具结果, 即同样不执行 (`packages/agent/src/agent-loop.ts:771-778`) [确认]。执行完 `afterToolCall` → `tool_result` 链式改 `content / details / structuredContent / isError / usage` (`:862-912`, 会话层 `packages/coding-agent/src/core/agent-session.ts:800-840`, runner 合并逻辑 `packages/coding-agent/src/core/extensions/runner.ts:1203-1260`) [确认]。会话层在 `tool_result` 钩子**之后**才对结果里的图片做 resize 归一化, 所以 extension 注入的图片也会被处理 (`packages/coding-agent/src/core/agent-session.ts:820-826`) [确认]。工具结果转成 `toolResult` 消息, 同样走 `message_start/end` → 落盘 (`packages/agent/src/agent-loop.ts:933-951`)。

**10. turn 结束与继续。** 一个 turn = 一次请求 + 其工具调用。agent-core 在发 `turn_end` 事件**之前**先调 `finishTurn` 回调 (`packages/agent/src/agent-loop.ts:288-296`); 会话层把它接到 `_dispatchTurnEndBoundary`, 即 `turn_end` 扩展事件在这里触发, payload 带 `message` / `toolResults` 与它们已落盘的 entry id (`packages/coding-agent/src/core/agent-session.ts:1002-1012`, `:962-996`, `packages/coding-agent/src/core/extensions/types.ts:1123-1131`)。handler 通过返回 `{ entries, continue }` **追加 `custom` / `custom_message` / `context_edit` / `compaction` 草稿 entry**, 并可要求再续一轮; 同一事件内后一个 handler 能看到前面提议的 entries 与预览出的上下文 (`packages/coding-agent/src/core/extensions/runner.ts:1049-1107`, `packages/coding-agent/src/core/extensions/types.ts:1030-1090`) [确认]。这是扩展在 run 内改 session 内容的**结构化通道** (另有 `message_end` / `tool_result` 的替换) (`context_edit` 草稿落盘见 `packages/coding-agent/src/core/agent-session.ts:1078-1079`) [确认]。

**11. 收尾: 重试 / compaction / settle。** `agent.prompt` 返回后 `_startRun` 进入后处理循环: `_handlePostAgentRun` 判断 provider 错误重试、`_checkCompaction`、是否还有排队消息 (`packages/coding-agent/src/core/agent-session.ts:2143-2179`); 都没有则 `_runBeforeSettleBoundary` 触发 `agent_before_settle` (可再追加 entry 并要求继续, `:2181-2203`); 最终 `finally` 里发 `agent_settled` (`:2078-2080`, `:1194-1216`)。因此 **`agent_end` 不是"空闲"信号, `agent_settled` 才是** (`packages/coding-agent/docs/extensions.md:336`) [确认]。compaction 的两个检查点: run 开始前 (`_prepareRun` 内) 与下一个 turn 请求前 (`prepareNextTurnWithContext` → `_compactBeforeNextAssistantResponse`, `:892`, `:1014-1021`) [确认]。

### 钩子速查表

"持久化?"一列: 改动是否会写进 session 文件。

| 事件 | 触发点 (文件:行) | payload 要点 | 能改什么 | 持久化? | 标注 |
|---|---|---|---|---|---|
| `input` | `packages/coding-agent/src/core/agent-session.ts:2205-2222` → `packages/coding-agent/src/core/extensions/runner.ts:1538-1577` | `text` / `images` / `source` (interactive·rpc·extension) / `streamingBehavior` | 返回 `{action:"transform", text, images?}` 改写; `{action:"handled"}` 吞掉 (短路, 不起 run); 链式 | 间接: 改写后的文本成为用户消息 | [确认] |
| `before_agent_start` | `packages/coding-agent/src/core/agent-session.ts:2099` → `packages/coding-agent/src/core/extensions/runner.ts:1440-1490` | `messageType` user/custom, `prompt`, `images`, `systemPrompt` (只读), `systemPromptOptions` (可原地改) | `{message}` 追加 custom message; `{systemPrompt}` 覆盖本 run 的 system prompt; 改 `systemPromptOptions.selectedTools` 改工具集 | custom message 会落盘; system prompt 变化以 system 消息补丁落盘 | [确认] |
| `context` | `packages/agent/src/agent-loop.ts:399-401` → `packages/coding-agent/src/core/extensions/runner.ts:1318-1349` | `messages` (无 system, 已 `structuredClone`) | 返回新数组或原地改; 链式 | **否** (仅本次请求) | [确认] |
| `context_with_system` | 同上 `:1351-1379` | 含 system 的完整 transcript | 返回 `{messages}`, 输出原样发送; 掉了开头 system 会报错 | **否** | [确认] |
| `before_provider_headers` | `packages/coding-agent/src/core/sdk.ts:344-347` → `packages/ai/src/models.ts:952` | `headers` | 原地改, 返回值被忽略; `null` 删除 | 否 | [确认] |
| `before_provider_request` | `packages/coding-agent/src/core/sdk.ts:365-369` → 各适配器 `onPayload` (如 `packages/ai/src/api/anthropic-messages.ts:809`) | provider 专用 `payload` | 返回非 `undefined` 即整体替换; 链式 | 否 | [确认] |
| `after_provider_response` | `packages/coding-agent/src/core/sdk.ts:370-379` | `status`, `headers` (含错误与重试的每次响应) | 仅观察 | 否 | [确认] |
| `provider_stream_event` | `packages/coding-agent/src/core/sdk.ts:381-394` | 解析后、归一化前的原始流事件 | 仅观察 | 否 | [确认] |
| `message_end` | `packages/coding-agent/src/core/agent-session.ts:1454-1475` → `packages/coding-agent/src/core/extensions/runner.ts:1164-1201` | 终态 `message` (user/assistant/toolResult/custom) | 返回 `{message}` 替换, **role 必须不变**; 链式 | **是** (替换发生在 `appendMessage` 之前) | [确认] |
| `tool_call` | `packages/agent/src/agent-loop.ts:737` → `packages/coding-agent/src/core/agent-session.ts:774-798` → `packages/coding-agent/src/core/extensions/runner.ts:1262-1280` | `toolName`, `toolCallId`, `input` | `{block, reason, terminate}`; 原地改 `input`; 抛错 = 拦截 | 否 (但 assistant 消息里的原 tool call 不变) | [确认] |
| `tool_result` | `packages/agent/src/agent-loop.ts:873` → `packages/coding-agent/src/core/agent-session.ts:800-840` → `packages/coding-agent/src/core/extensions/runner.ts:1203-1260` | `content`, `details`, `structuredContent`, `isError`, `usage` | 返回部分字段; 换 `content` 而不给 `structuredContent` 会丢弃后者; 链式 | **是** (结果消息写入 session) | [确认] |
| `turn_end` | `packages/coding-agent/src/core/agent-session.ts:1002-1012` → `packages/coding-agent/src/core/extensions/runner.ts:1049-1107` | `turnIndex`, `message`, `toolResults`, entry id, 草稿 `entries`/`continue`/`context` 预览 | `{entries, continue}` | **是** (草稿 entry 经 `_commitBoundaryDrafts` 落盘) | [确认] |
| `agent_before_settle` | `packages/coding-agent/src/core/agent-session.ts:2181-2203` | 同上, 带 `outcome` | 同上; 被 abort 时跳过 | **是** | [确认] |
| `agent_settled` | `packages/coding-agent/src/core/agent-session.ts:1194-1216` | `aborted` | 仅观察; 真正的"空闲"信号 | 否 | [确认] |
| `user_bash` | `packages/coding-agent/src/modes/interactive/interactive-mode.ts:7433` → `packages/coding-agent/src/core/extensions/runner.ts:1282-1311` | `command`, `excludeFromContext`, `cwd` | `{operations}` 换执行后端或 `{result}` 整体接管 | 否 (bash 结果由会话层另行写入) | [确认: 触发点; 持久化细节 未验证] |

其余事件 (`session_start`、`session_before_*`、`session_compact`、`model_select`、`ui_prompt_*` 等) 属生命周期 / 会话操作类, 见官方 `packages/coding-agent/docs/extensions.md:411-470` 的表; 本章不展开。

### 钩子的组合语义

`ExtensionRunner` 对每个事件用 `snapshotEventHandlers` 取 handler 快照, 按"扩展加载顺序 → 注册顺序"逐个 `await` (`packages/coding-agent/src/core/extensions/runner.ts:1109-1139` 等) [确认]。官方把行为归为六种模式 (通知 / 原地改 / 链式 / 门 / 边界 / 末位覆盖) (`packages/coding-agent/docs/extensions.md:412-425`) [确认]。**同步串行意味着慢 handler 会直接拖慢流式事件**: `message_update` 每个 token 都 `await` 所有 handler (`packages/coding-agent/src/core/agent-session.ts:1445-1453`), 文档也明说"通知类 handler 不要做慢活" (`packages/coding-agent/docs/extensions.md:425`) [确认]。

## 取舍与坑

- **`context` 不落盘, 因此也不影响 compaction 的判定。** compaction 看的是 session 投影 (`buildSessionProjection`), 不是 `context` 钩子的输出 (`packages/coding-agent/src/core/agent-session.ts:892`, `:3226`) [推断: 依据 `_compactBeforeNextAssistantResponse` 接收的是 `turn.context` 而非 `emitContext` 的结果; 没有逐行追到 token 估算]。想让改写**持久**并影响后续轮次, 要走 `turn_end` / `agent_before_settle` 的 `context_edit` 草稿 (见 [04](04-compaction-context-edit.md))。
- **`before_provider_request` 的 payload 是各家私有格式**, 且适配器自己会在 `onPayload` 之后再做 thread / 续传准备 (`packages/ai/src/api/anthropic-messages.ts:809-818`) [确认]; 在这一层改前缀会让 prompt cache 失效, 与 [03.1](03-1-cache.md) 的结论相关。
- **`tool_call` 改参数靠"原地改 `input`", 返回值只用来拦截** (`packages/coding-agent/src/core/extensions/types.ts:1512-1522`)。而 `emitToolCall` 是"最后一个返回真值的 handler 的结果"生效, 遇到 `block` 立即短路 (`packages/coding-agent/src/core/extensions/runner.ts:1262-1280`) [确认]。
- **`tool_call` 之前的 `tool_execution_start` 已经发出**, 所以被拦截 / 校验失败的调用也会有 start 与 end 一对; 要观察"所有最终化的调用"应订阅 `tool_execution_end` (`packages/coding-agent/docs/extensions.md:369`) [确认]。
- **`message_end` 替换是"原地改对象" (`delete` 全部 key 再 `Object.assign`)** (`packages/coding-agent/src/core/agent-session.ts:1406-1424`), 持有旧引用的代码会看到被改写后的内容; 不能换 role [确认]。
- **早期笔记的行号已漂移。** 旧笔记 `notes/pi-packages.md` 把 `input` 钩子 (`emitInput` 调用) 记在 `AgentSession` 的第 2215 行附近、`prompt()` 在第 2257 行; 现在 `prompt()` 仍在 `:2257`, 但 `input` 已移入 `_preparePrompt` → `_runInputHandlers` (`:2205-2222`, `:2314-2345`), `before_agent_start` 在 `_prepareRun` 的 `:2099`。以本章为准 [确认]。

## 未验证与推断

- [推断] "`context` 钩子的改写不进 session 也不影响 compaction 的本地估算" —— 依据: `emitContext` 只在 `transformContext` 路径调用, 估算走 `buildSessionProjection`; 没有运行时实测。
- [推断] 各 provider 适配器的 `payload` 类型各不相同, 故跨 provider 的 `before_provider_request` 需要按 `model.api` 分支 —— 依据: 适配器各自的 `params` 类型; 只读了 Anthropic / OpenAI Responses / Bedrock 三处。
- 未验证: 每个适配器是否都**恰在发 HTTP 之前**调用 `onPayload` (grep 到十余处调用, 只读了 3 处上下文); Azure 适配器对 `onPayload` 做了包装 (`packages/ai/src/providers/azure.ts:20-23`), 行为未细读。
- 未验证: `user_bash` 的结果如何写入 session (`bashExecution` 消息, 注释称"persisted elsewhere", `packages/coding-agent/src/core/agent-session.ts:1288`; 实际写入点 `:4181`、`:4213` 未细读)。
- 未验证: 并行工具执行路径 (`executeToolCallsParallel`, `packages/agent/src/agent-loop.ts:592-680`) 下 `tool_call` / `tool_result` 的交错顺序, 仅读了顺序路径。
- 未实测: 本章所有行为均来自读源码, 没有运行 pi。
