# 03.1 请求体重发与 prompt cache：pi 每轮发多少、缓存省什么

> 对应源码: `earendil-works/pi@v1.12.0` (145f6b3) · 本章状态: 已读（agent loop、各 provider 序列化与缓存字段、cache warming、compaction 的缓存策略）

> [!WARNING]
> **重要声明**：本章所有价格倍率、TTL 数字来自官方文档的文字描述，**本书未抓包实测**，没有任何一个数字是我们自己在线上请求里量出来的。

## 作用

回答三个问题：

1. **pi 每轮请求是不是把整段对话重新发一遍？** 答：pi 在内部**每轮都从 session 重建完整消息列表**；到线上是否整段发出，取决于 provider。多数 provider 路径整段序列化（含全部 base64 图）；两个例外是 Anthropic 官方端点的 *message threads* 与 Codex 的 WebSocket 续传，它们在前缀未变时只发新增部分 [确认]。
2. **prompt cache 省的是什么？** 省的是**模型端对前缀的重复计算 / 计费**（读缓存价低于全价），不是请求体的网络字节：只要不用 threads 或 `previous_response_id` 这类续传，缓存命中的前缀仍要随请求整段上传 [确认：序列化代码逐消息遍历；推断：缓存是服务端行为]。
3. **pi 怎么用 cache_control / cacheRetention？** 见下文"Anthropic 断点位置"与"其他 provider"。

## 关键文件

| 文件:行号 | 职责 | 标注 |
|---|---|---|
| `packages/coding-agent/src/core/agent-session.ts:903-917` | `prepareRequest`：每个请求前用 `sessionManager.buildSessionProjection()` 的 `messages` 重建 `context.messages` | [确认] |
| `packages/agent/src/agent-loop.ts:228-245` | 循环里先调 `prepareRequest`，再 `streamAssistantResponse` | [确认] |
| `packages/agent/src/agent-loop.ts:395-410` | `transformContext`（扩展 `context` 钩子）→ `convertToLlm` → 交给 provider 流函数 | [确认] |
| `packages/ai/src/api/anthropic-messages.ts:81-107` | `resolveCacheRetention` / `getCacheControl`：默认 `short`，`PI_CACHE_RETENTION=long` 或选项 `long` 才带 `ttl:"1h"` | [确认] |
| `packages/ai/src/api/anthropic-messages.ts:1426-1450` | system 文本块逐块带 `cache_control` | [确认] |
| `packages/ai/src/api/anthropic-messages.ts:1460`, `packages/ai/src/api/anthropic-messages.ts:1876` | tools 列表最后一项带 `cache_control`（受 `supportsCacheControlOnTools` 控制） | [确认] |
| `packages/ai/src/api/anthropic-messages.ts:1733-1760` | 最后一条 user/system 消息的最后一个块带 `cache_control` | [确认] |
| `packages/ai/src/api/anthropic-messages.ts:254-300`, `packages/ai/src/api/anthropic-messages.ts:363-387` | message threads：只发新增消息的条件与哈希校验 | [确认] |
| `packages/ai/src/api/anthropic-messages.ts:455-470` | 响应后记录 `prefixCount/prefixHash/replyId` | [确认] |
| `packages/ai/src/api/openai-codex-responses.ts:1460-1510`, `packages/ai/src/api/openai-codex-responses.ts:1545-1551` | Codex WebSocket：`previous_response_id` + 仅发 input 增量 | [确认] |
| `packages/ai/src/api/openai-completions.ts:736-756` | `prompt_cache_key`（仅 api.openai.com 或显式启用）、`prompt_cache_retention:"24h"` | [确认] |
| `packages/ai/src/api/openai-responses.ts:118-137`, `packages/ai/src/api/openai-responses.ts:356-366` | Responses 的 `prompt_cache_retention` / `prompt_cache_options` | [确认] |
| `packages/ai/src/api/bedrock-converse-stream.ts:975-990`, `packages/ai/src/api/bedrock-converse-stream.ts:1191-1200` | Bedrock `cachePoint`，long 时带 `ttl: ONE_HOUR` | [确认] |
| `packages/ai/src/types.ts:485-491` | `Usage`：`cacheRead` / `cacheWrite` / `cacheWrite1h`（仅 Anthropic 报告 1h 分项） | [确认] |
| `packages/ai/src/cache-warming.ts:31-100` | 缓存预热的经济模型与常量 | [确认] |
| `packages/coding-agent/src/core/compaction/compaction.ts:620-644` | 摘要请求强制 `cacheRetention:"none"` | [确认] |
| `packages/coding-agent/docs/models.md:104-112` | `promptCache.{short,long}` 秒数声明；预热需要它 | [确认] |

## 依赖

- 向内：provider 流函数来自 `@earendil-works/pi-ai`；会话投影来自 `session-manager.ts`（第 4、5 章）。
- 向外：第 03.2 章的 image-molt 通过 `context` 钩子改变前缀，直接受本章机制影响。
- 外部：Anthropic / OpenAI 的 prompt caching 规则（下文引用官方文档与笔记里的逐字摘录）。

## 结构与流程

### 一轮请求怎么组出来

```mermaid
sequenceDiagram
  participant L as "agent-loop"
  participant S as "AgentSession.prepareRequest"
  participant M as "SessionManager"
  participant X as "extension context 钩子"
  participant P as "provider 序列化"
  L->>S: "prepareRequest(request)"
  S->>M: "buildSessionProjection()"
  M-->>S: "compaction + context_edit 之后的 messages"
  S-->>L: "context.messages = 投影全量"
  L->>X: "transformContext(messages)"
  X-->>L: "改写后的 messages(深拷贝)"
  L->>P: "convertToLlm 后 stream(model, context, options)"
  P-->>L: "整段序列化(Anthropic threads 或 Codex WS 时仅增量)"
```

1. **内部每轮全量重建** [确认]：`prepareRequest` 把 `messages` 设为 `projection.messages`（`packages/coding-agent/src/core/agent-session.ts:905-913`）。1.12.0 的 CHANGELOG 把这点写成破坏性变更："Made `SessionManager` canonical for `AgentSession` provider context. Assigning `session.agent.state.messages` no longer replaces future request history" (`packages/coding-agent/CHANGELOG.md:1211`)。
2. **扩展钩子在投影之后** [确认]：`transformContext` 紧接着在 `streamAssistantResponse` 里调用 (`packages/agent/src/agent-loop.ts:397-404`)；`context` 钩子拿的是 `structuredClone` 的副本 (`packages/coding-agent/src/core/extensions/runner.ts:1318-1321`)。
3. **序列化整段** [确认]：各 provider 的 `convertMessages` 都是对 `transformMessages` 后的整个数组做 `for` 循环（例如 `packages/ai/src/api/openai-completions.ts:1146`、`packages/ai/src/api/anthropic-messages.ts:1369`）。含图时每张图的完整 base64 都在 JSON 里 (见第 03 章)。官方文档对这个现象的描述（Anthropic vision 页 Files API 示例的 Tip，2026-12-28 抓取，逐字）："In multi-turn conversations and agentic workflows, each request resends the full conversation history. If images are base64-encoded, the full image bytes are included in the payload on every turn, which can significantly increase request size and latency as the conversation grows."
4. **例外一：Anthropic message threads** [确认]：`supportsMessageThreads` 默认只对 `api.anthropic.com` 开 (`packages/ai/src/api/anthropic-messages.ts:251`)；beta 头 `message-threads-2026-08-12` (`packages/ai/src/api/anthropic-messages.ts:215`)。源码注释："pi still builds the full request; `prepareThreadRequest()` compares it with the previous request of the session and sends only the new part when nothing earlier changed" (`packages/ai/src/api/anthropic-messages.ts:256-262`)。比较的是请求设置（含 `system`/`tools`/`betas`）加上已发消息的哈希，且**哈希时忽略 `cache_control` 位置**（因为 pi 总把标记打在最新消息上）(`packages/ai/src/api/anthropic-messages.ts:308-352`)；哈希一致才发 `thread:{type:"continue", previous_message_id}` 并省掉 `system`/`tools`，否则 `{type:"create"}` 整段重发 (`packages/ai/src/api/anthropic-messages.ts:363-387`)。官方文档页面本书没有查到对应说明，行为以 pi 源码注释为准；服务端 thread 的保留时长源码注释写"after a few minutes idle"（`packages/ai/src/api/anthropic-messages.ts:290-294`）。
5. **例外二：Codex WebSocket 续传** [确认]：`websocket-cached` / `auto` 传输下，若请求体除 `input` 外与上次相同，且 `input` 以"上次 input + 上次回复项"为前缀，则只发 `previous_response_id` + 新增 input (`packages/ai/src/api/openai-codex-responses.ts:1460-1510`)。`docs/extensions.md` 也提醒 `before_provider_request` 拿到的 payload "may send only the part that is new" (`packages/coding-agent/docs/extensions.md:881`)。

### Anthropic 断点位置与 TTL

```mermaid
flowchart LR
  A["tools 列表(末项)"] --> B["system 文本块"]
  B --> C["历史消息(无标记)"]
  C --> D["最后一条 user 消息的末块"]
  A -. "cache_control" .-> A
  B -. "cache_control" .-> B
  D -. "cache_control" .-> D
```

- **标记位置** [确认]：system 的每个文本块、tools 的最后一项、最后一条 user/system 消息的最后一个块；OAuth 模式下 system 有两个块（Claude Code 身份句 + 实际 system），都带标记 (`packages/ai/src/api/anthropic-messages.ts:1426-1450`, `packages/ai/src/api/anthropic-messages.ts:1733-1760`)。所以 OAuth 下最多 4 个断点（2 system + tools + 末尾消息）[推断：数源码里的标记点；官方文档上限为 4，见下]。
- **TTL** [确认]：`getCacheControl` 返回 `{type:"ephemeral"}`，只有 retention 为 `long` 且 compat 允许时才加 `ttl:"1h"`；`none` 时不带标记 (`packages/ai/src/api/anthropic-messages.ts:96-107`)。默认 retention 是 `short`，即**不带 ttl 字段 = Anthropic 默认 5 分钟**（默认值来自官方文档，本书未实测）。环境变量 `PI_CACHE_RETENTION=long` 开启"extended provider prompt caching where supported" (`packages/coding-agent/docs/environment-variables.md:88`)。
- 所有断点同一 TTL，因此不会触碰"1h 必须在 5m 之前"的排序规则（官方规则见下）[推断]。
- **用量字段** [确认]：`usage.cacheRead` / `cacheWrite`，Anthropic 额外回填 `cacheWrite1h` = `ephemeral_1h_input_tokens` (`packages/ai/src/api/anthropic-messages.ts:879`, `packages/ai/src/api/anthropic-messages.ts:1025`)。

### 官方文档里的价格与规则（未抓包实测）

来源：Anthropic prompt caching 页，URL https://platform.claude.com/docs/en/build-with-claude/prompt-caching；下列逐字引文由调研笔记于 **2026-12-28** 从该页抓取记录（页面前约 80k/168k 字符为逐字读取），本章未重新抓取。

- "Cache write tokens with a 5-minute TTL are 1.25 times the base input tokens price." / 1 小时 TTL 为 2 倍 / "Cache read tokens are 0.1 times the base input tokens price (see the table footnote for per-model exceptions)."
- 例外：脚注里个别新模型读取倍率更低（笔记记录为 0.05x、0.025x，未逐模型核实）。
- "Cache entries with longer TTL must appear before shorter TTLs (that is, a 1-hour cache entry must appear before any 5-minute cache entries)."
- "You can define up to 4 cache breakpoints"；回看窗口 20 个 block。
- 混用计费：按 A（最后命中处）、B（其后最后一个 1h 断点）、C（最后断点）分段计费。
- 图与缓存：笔记 2026-12-27 记录同页 "What invalidates the cache" 一节：增删图使 messages 层缓存失效、命中要求 "100% identical prompt segments, including all text and images"（该句本章未重新抓取，作为旁证使用）。
- Claude Code 的默认 TTL：调研笔记 `claude-code-cache-capture` 对本机 claude 二进制做了静态字符串检索，看到 `ENABLE_PROMPT_CACHING_1H`、`FORCE_PROMPT_CACHING_5M` 与设置项描述 `Unset = automatic (5 minutes unless ENABLE_PROMPT_CACHING_1H=1)`，据此判断默认 5m、1h 需显式开启。**该笔记自述并未做抓包**（本机无 API key、走订阅登录），断点个数/位置、是否重发历史、usage 5m/1h 分项均**未验证**；因此本书不对 Claude Code 的缓存行为做任何结论，只记录字符串证据。

### 其他 provider

- **OpenAI Chat Completions**：`prompt_cache_key` 取 `sessionId`，默认只对 `api.openai.com`（或 long 且兼容）发；long 时 `prompt_cache_retention:"24h"` (`packages/ai/src/api/openai-completions.ts:736-756`) [确认]。兼容服务里还有 `cache_control` 式标记 (`packages/ai/src/api/openai-completions.ts:996-1005`)，细节未逐项核。
- **OpenAI Responses**：`prompt_cache_key` + `prompt_cache_retention:"24h"` 或显式模式 `prompt_cache_options`（long 时 `ttl:"30m"`）(`packages/ai/src/api/openai-responses.ts:118-137`, `packages/ai/src/api/openai-responses.ts:356-366`) [确认]。
- **Bedrock**：`cachePoint`，long 时 `ttl: ONE_HOUR` (`packages/ai/src/api/bedrock-converse-stream.ts:975-990`) [确认]。
- **Mistral / Codex**：只在有 `sessionId` 且 retention 非 `none` 时启用会话级缓存路由 (`packages/ai/src/api/mistral-conversations.ts:527`, `packages/ai/src/api/openai-codex-responses.ts:277`) [确认]。

### 缓存预热与缓存失效提示

- **cache warming** [确认]：为保持缓存不过期，pi 可在 TTL 的 90% 处重放上一请求（`maxTokens:1`）(`packages/ai/src/cache-warming.ts:46-52`, `packages/ai/src/cache-warming.ts:74-80`)。是否值得由 `evaluateCacheWarming` 的期望收益决定：`continuationProbability × missCost − warmCost ≥ 0.05` 美元才预热 (`packages/ai/src/cache-warming.ts:83-110`)；空闲期续命概率写死 0.15、上限 30 分钟 (`packages/ai/src/cache-warming.ts:31-44`)。设置 `cacheWarming` 默认 `idle`，仅在模型声明了 `promptCache` 秒数时可用 (`packages/coding-agent/docs/settings.md:24-26`, `packages/coding-agent/docs/models.md:104-112`)。
- **缓存失效提示** [确认]：`notices.cacheMisses`（默认 false）在"某次响应重新计费了大量缓存，例如切模型或空闲过久之后"时显示提示 (`packages/coding-agent/docs/settings.md:20`)，实现 `collectCacheMisses` 在 `packages/coding-agent/src/core/cache-stats.ts:166`。说明 pi 把缓存失效当一等成本。
- **摘要请求不写缓存** [确认]：`completeSummarization` 强制 `cacheRetention:"none"`，因为"one-off summaries"不会被复用 (`packages/coding-agent/src/core/compaction/compaction.ts:629-634`; 文档 `packages/coding-agent/docs/compaction.md:23`)。

## 怎么自己验证（可复现，本书未做线上抓包）

要回答"某次请求到底发了多少、缓存读了多少"，不需要抓网络包，pi 自带两个观察点：

1. **session 里的 usage**：每条 assistant 消息带 `usage.input / output / cacheRead / cacheWrite`（`packages/ai/src/types.ts:485-491`）；交互里 `/session` 汇总。累计 Input 等于各请求 `input+cacheRead+cacheWrite` 之和（第 03.2 章用这个关系核对过一个会话，逐项吻合）[确认：笔记实测 2026-12-27]。
2. **`before_provider_request` 钩子**：扩展在 provider payload 构造完、发出前拿到它（`packages/coding-agent/docs/extensions.md:881` 所在小节，官方示例 `examples/extensions/provider-payload.ts`）。本仓库 `tools/payload-log.ts` 就是一个只记录不改写的小扩展：每个请求一行 `{n, messages, bytes, images, placeholders}`。注意文档提醒：续传类 provider 拿到的可能只是增量，所以用它判断"整段重发"时要先确认走的不是 threads / WS 续传。

建议的对照实验设计（未执行）：同一提示、同一模型各跑两次，只改 `PI_CACHE_RETENTION`（`short` / `long`），比较 `cacheWrite`、`cacheWrite1h` 与第二轮起的 `cacheRead`；再在 `api.anthropic.com` 与一个不带 threads 的网关上各跑一次，比较 payload 字节的逐轮增长。这些都是**计划，不是结果**。

## 小结

| 问题 | 结论 | 依据 |
|---|---|---|
| pi 内部每轮是否重建全量消息 | 是 | `packages/coding-agent/src/core/agent-session.ts:903-917` |
| 线上是否整段重发 | 默认是；Anthropic 官方端点（threads）与 Codex WS 在前缀未变时只发增量 | `packages/ai/src/api/anthropic-messages.ts:363-387`, `packages/ai/src/api/openai-codex-responses.ts:1460-1510` |
| 默认缓存 TTL | Anthropic 路径不带 ttl（官方默认 5 分钟）；`long` 才带 `1h` | `packages/ai/src/api/anthropic-messages.ts:96-107` |
| 缓存省什么 | 模型端重复计算与计费，不省上传字节 | 序列化逐消息遍历 + 官方倍率（未抓包） |
| 改历史的代价 | 从被改消息起之后的缓存失效；threads 下还会退化为全量重发 | 官方 "What invalidates the cache"（笔记摘录）+ 哈希逻辑（推断） |

## 取舍与坑

- **缓存不省上传字节**：除上述两个续传例外，缓存命中的前缀仍要随请求体整段上传。图多的会话请求体可达数 MB（第 03.2 章 mock 实测：关闭替换时请求体 0.9 → 3.8 MB 逐轮增长），这是 image-molt 能"降体积"的原因；但命中缓存的图在计费上只按读缓存价（Anthropic 文档 0.1x），所以降体积≠同比降成本。
- **threads 与改历史相互作用** [推断]：`context` 钩子若改动已发送过的较早消息（例如把旧图换成占位符），`hashThreadPrefix` 比对失败，下一请求退化为 `{type:"create"}` 整段重发。依据：哈希覆盖"已发消息"全体 (`packages/ai/src/api/anthropic-messages.ts:308-352`)，不一致即走 `createThreadRequest` (`packages/ai/src/api/anthropic-messages.ts:387`)。这意味着在 `api.anthropic.com` 上，每次替换都会让该轮请求体从"只发增量"变回"全量"一次。**本书没有在线上验证**。
- **`PI_CACHE_RETENTION=long` 是按请求生效的 provider 选项**，不是全局缓存开关；1h 写入价是 5m 的 1.6 倍（2x / 1.25x，官方文档数字），会话短时反而更贵 [推断：由上述倍率算术得出]。
- **thinking 预算也会决定能否预热**：budget 型 thinking 的 `budget_tokens` 随 `max_tokens` 变，重放会使缓存键不同，所以这类请求被判为不可重放 (`packages/ai/src/cache-warming.ts:62-72`) [确认]。

## 未验证与推断

> [!NOTE]
> 以下 [推断] 与「未验证」条目是本章证据边界；外部数字均未抓包实测。
>
> - 未验证（全书）：所有倍率与 TTL 数字均来自官方文档文字，未抓包；pi 在真实 Anthropic 请求里的 `usage.cache_creation` 分项、命中率均未实测。
> - 未验证：Claude Code 的断点数量、位置、是否重发历史（见上；笔记自述未抓包）。
> - 未验证：Anthropic message threads 的服务端语义（保留时长、与 prompt cache 的关系）——只有 pi 源码注释，官方文档未查到。
> - [推断] "改较早消息会让 threads 退化为整段重发"：由源码哈希逻辑推出，未在线上复现。
> - [推断] OAuth 模式最多 4 个断点：按源码标记点计数。
> - 未验证：OpenAI 兼容服务里 `cache_control` 式标记 (`packages/ai/src/api/openai-completions.ts:996-1005`) 的各厂商支持情况。
