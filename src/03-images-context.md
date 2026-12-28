# 03 图片与上下文：图在 history 里长什么样、算多少 token

> 对应源码: `earendil-works/pi@v1.12.0` (145f6b3) · 本章状态: 已读（序列化、read 工具、缩放、token 估算、compaction 对图的处理均已逐处核对）
> 厂商 token 公式查阅日期: 2026-12-28（见 [各家图片 token 公式](#各家图片-token-公式官方文档)）

## 作用

本章回答四个问题：

1. **图在 session / 内存历史里是什么形态？** 一个 `{type:"image", data:<base64>, mimeType}` 内容块，直接躺在 user 消息或 toolResult 消息的 `content` 数组里，base64 字符串原样存进 session 文件、原样随每次请求序列化 [确认] (`packages/ai/src/types.ts:464-468`, `packages/ai/src/types.ts:613`, `packages/ai/src/types.ts:677`)。
2. **pi 自己怎么估算图的 token？** 本地估算对每张图一律按 `4800` 字符 = 1200 token 计，与图的真实尺寸无关；有 provider 回报的 usage 时优先用 usage [确认] (`packages/coding-agent/src/core/compaction/compaction.ts:276-293`)。
3. **进入历史之前 pi 会不会缩图？** 会，默认长边 ≤ 2000 px、base64 < 4.5 MiB，且"只在入历史时缩一次"，之后切模型也不重缩 [确认] (`packages/coding-agent/src/utils/image-resize-core.ts:32-39`, `packages/coding-agent/docs/models.md:102`)。
4. **图对 compaction / 上下文估算的影响？** 图按固定 1200 token 进切点预算；摘要请求里图被丢掉，只剩文字；保留尾部里的图仍会原样重发 [确认]（见下文）。

一句话结论：**pi 核心不会自动把旧图从请求里拿掉**。1.12.0 里唯一自动替换图的情形是"模型不支持图"（按请求替换为占位文本，不写 session）和用户显式开启的 `images.blockImages`；`inputLimits.images.maxPerRequest` 这类硬上限在核心里只有 schema，没有消费方（classifier 路径除外）[确认]。

## 关键文件

| 文件:行号 | 职责 | 标注 |
|---|---|---|
| `packages/ai/src/types.ts:464-468` | `ImageContent` 定义：`data` 为 base64，`mimeType` 如 `image/png` | [确认] |
| `packages/ai/src/types.ts:613` | `UserMessage.content` 可为 `(TextContent \| ImageContent)[]` | [确认] |
| `packages/ai/src/types.ts:677` | `ToolResultMessage.content` 同样可含图 | [确认] |
| `packages/ai/src/api/transform-messages.ts:11-13` | 三条占位文本常量（非视觉模型 / 错误结果里的图） | [确认] |
| `packages/ai/src/api/transform-messages.ts:62-84` | `downgradeUnsupportedImages`：模型 `input` 不含 `image` 时，把图换成占位文本，仅作用于本次请求 | [确认] |
| `packages/ai/src/api/transform-messages.ts:30-40` | `splitErrorToolResultImages`：Anthropic 不接受 error tool_result 里带图，图改到本轮所有 tool_result 之后发送 (#10794) | [确认] |
| `packages/ai/src/api/anthropic-messages.ts:149-158` | Anthropic 序列化：`{type:"image", source:{type:"base64", media_type, data}}` | [确认] |
| `packages/ai/src/api/openai-completions.ts:1190-1206` | OpenAI Chat Completions：user 图 → `image_url: {url: "data:<mime>;base64,<data>"}` | [确认] |
| `packages/ai/src/api/openai-completions.ts:1322-1385` | 同一路径下 tool 结果里的图被挪到紧随其后的一条独立 user 消息 ("Attached image(s) from tool result:") | [确认] |
| `packages/ai/src/api/openai-responses-shared.ts:95-110` | Responses：toolResult 图 → `input_image`，`detail: "auto"` | [确认] |
| `packages/ai/src/api/google-shared.ts:245-258`, `packages/ai/src/api/google-shared.ts:320-350` | Gemini：`inlineData`；toolResult 的图按模型是否支持多模态 functionResponse 决定嵌入还是另起 user 轮 | [确认] |
| `packages/ai/src/api/mistral-conversations.ts:783`, `packages/ai/src/api/mistral-conversations.ts:840-843` | Mistral：`image_url` data URI | [确认] |
| `packages/coding-agent/src/core/compaction/compaction.ts:276-308` | `ESTIMATED_IMAGE_CHARS = 4800`；`estimateTokens` = 字符数 / 4 | [确认] |
| `packages/coding-agent/src/core/tools/read.ts:280-305` | `read` 读到图片时：`processImage` → 文本注释 + image 块 | [确认] |
| `packages/coding-agent/src/utils/image-resize-core.ts:32-39`, `packages/coding-agent/src/utils/image-resize-core.ts:74-100` | 默认 2000×2000、4.5 MiB、JPEG 质量 80；已在限内则原样返回 | [确认] |
| `packages/coding-agent/src/utils/image-resize-core.ts:131-168` | 超限后：先缩到 maxWidth/Height，PNG/JPEG 取小者，仍超则降 JPEG 质量，再每轮 ×0.75 缩尺寸，直到 1×1 | [确认] |
| `packages/coding-agent/src/utils/image-resize.ts:117-125` | `formatDimensionNote`：缩放后给模型一句"原图 WxH、显示为 wxh、坐标乘以 k" | [确认] |
| `packages/coding-agent/src/core/agent-session.ts:2225-2252` | 用户 prompt 图片（`@file`、粘贴）入历史前经 `processImage` | [确认] |
| `packages/coding-agent/src/core/agent-session.ts:820-827` | 工具结果里的图（扩展/MCP/截图类）入历史前经 `normalizeToolResultImages` | [确认] |
| `packages/coding-agent/src/core/sdk.ts:287-318` | `images.blockImages=true` 时，转换 LLM 消息时把所有图换成 `Image reading is disabled.` | [确认] |
| `packages/ai/src/providers/model-schema.ts:96-108` | `inputLimits.images.{resize,maxPerMessage,maxPerRequest}` 与 `maxRequestBytes` 的 schema | [确认] |
| `packages/coding-agent/docs/models.md:83-102` | 文档原文：图只编码一次；硬上限字段"Pi does not yet rewrite or reject history based on them" | [确认] |

## 依赖

- 向内：`@earendil-works/pi-ai` 提供 `ImageContent` 与各 provider 序列化；`coding-agent` 的 `read` 工具与 `agent-session` 负责入历史前的缩放（`packages/coding-agent/src/utils/image-resize.ts` 通过 worker 或进程内 Photon/WASM 实现 [确认]，见 `packages/coding-agent/src/utils/image-resize.ts:100-110`）。
- 向外：compaction（估算、切点、摘要）、扩展 `context` 钩子（可改写发给模型的那一份）、`before_provider_request`（看到最终 payload）。
- 外部：各模型厂商的图片计费规则（下文）；本章没有任何一项是抓包实测，厂商数字全部来自官方文档。

## 结构与流程

### 一张图的生命周期

```mermaid
flowchart TD
  A["图的来源: read 工具 / 用户 @file 或粘贴 / 其他工具(截图, MCP)"] --> B["processImage / normalizeToolResultImages: 缩放 + 转码"]
  B --> C["ImageContent 写入 session 条目(base64 原样)"]
  C --> D["每次请求: session 投影 -> context 钩子 -> convertToLlm"]
  D --> E{"模型 input 含 image?"}
  E -- "否" --> F["downgradeUnsupportedImages: 换占位文本(仅本次请求)"]
  E -- "是" --> G["provider 序列化: 每家一种 JSON 形态"]
  G --> H["请求体里带完整 base64"]
```

1. **入口缩放** [确认]：`read` 在 `packages/coding-agent/src/core/tools/read.ts:286-300` 先 `processImage`，再把文件名写进文字注释 `Read image file <path> [<mime>]`（源码注释说明目的是"多张图后模型分不清哪张是哪张"）。尺寸被缩过时 `formatDimensionNote` 追加坐标换算提示。用户图走 `packages/coding-agent/src/core/agent-session.ts:2225-2252`；其他工具产出的图走 `packages/coding-agent/src/core/agent-session.ts:820-827`，注释写明"oversized images make the provider reject the whole conversation, so normalize them once as they enter history" (`packages/coding-agent/src/utils/tool-result-images.ts:12-30`)。
2. **每模型的缩放档位** [确认]：`inputLimits.images.resize` 可按模型覆盖 `maxWidth/maxHeight/maxBytes/jpegQuality`（`packages/ai/src/providers/model-schema.ts:80-98`），`read` 优先用当前模型的 resize 配置 (`packages/coding-agent/src/core/tools/read.ts:288`)。文档称之为 "cache-safe resize profile applied before a new image enters conversation history" (`packages/ai/src/providers/model-schema.ts:96-98`)：历史里的图一旦编码就不再变，避免切模型时改写历史、破坏缓存前缀。
3. **settings 开关** [确认]：`images.autoResize`（默认 true，"Resize images to at most 2000 by 2000 pixels before sending them to a model"）与 `images.blockImages`（默认 false）见 `packages/coding-agent/docs/settings.md:116-117`、默认值 `packages/coding-agent/src/core/settings-defaults.ts:40-41`。注意文档措辞是"发给模型前"，但源码里缩放发生在**入历史时**（上面第 1 点），不是每次请求时 [确认]。
4. **序列化形态** [确认]（图的字节在请求里都是完整 base64，没有哪家做 `file_id` 引用）：

| Provider API | 形态 | 位置 |
|---|---|---|
| anthropic-messages | `image` 块，`source.type="base64"` | `packages/ai/src/api/anthropic-messages.ts:149-158`；只有图没有字时补文字 `(see attached image)` (`packages/ai/src/api/anthropic-messages.ts:194-200`) |
| openai-completions | user 图 → `image_url` data URI；tool 图 → 另起一条 user 消息 | `packages/ai/src/api/openai-completions.ts:1190-1206`, `packages/ai/src/api/openai-completions.ts:1348-1385` |
| openai-responses | `input_image` + `detail:"auto"` | `packages/ai/src/api/openai-responses-shared.ts:95-110`, `packages/ai/src/api/openai-responses-shared.ts:338-356` |
| google | `inlineData{mimeType,data}` | `packages/ai/src/api/google-shared.ts:245-258` |
| mistral | `image_url` data URI | `packages/ai/src/api/mistral-conversations.ts:783` |

   Chat Completions 路径的副作用：tool 结果里的图会让请求多出一条独立 user 消息；图被换成占位符后这条消息不再生成（第 03.2 章实测里请求消息数 17 → 13 即源于此）。

### session 文件里的形态

- session 是 JSONL，一行一个条目；消息条目形如 `{"type":"message","message":{role,content,...}}`，图片块是 `{"type":"image","data":"<base64>","mimeType":"image/png"}`，**原样在文件里**（字段名见 `packages/ai/src/types.ts:464-468`，条目外壳见第 5 章）[确认：类型与本仓库调研笔记中的实际观察一致]。
- 因此一张图在磁盘上约占 4/3 倍原字节（base64），且每次读取 session、导出 HTML/JSONL 都带着它；后续章节里 molt 的"存档不改"意味着文件体积不降，只降发给模型的那一份 (见 [03.2](03-2-image-molt.md))。
- assistant 消息带 `usage`（`input / output / cacheRead / cacheWrite / totalTokens`），这是判断"一张图到底花了多少 token"的唯一可信来源：用相邻两个请求 `input+cacheRead+cacheWrite` 的增量，扣掉新增文字的估算，余下近似为图的 token（第 03.2 章实测用的就是这个差分法，误差在几十 token 量级）[推断：方法来自笔记，误差为笔记自估]。

### 本地 token 估算

- `estimateTextAndImageContentChars` 遍历内容块：text 按字符数，**image 块固定加 `ESTIMATED_IMAGE_CHARS = 4800`**；`estimateTokens` 再 `ceil(chars/4)`，即每张图 **1200 token** [确认] (`packages/coding-agent/src/core/compaction/compaction.ts:276-293`，user/toolResult/custom 分支见 `packages/coding-agent/src/core/compaction/compaction.ts:298-345`)。函数注释自称 "conservative (overestimates tokens)"。
- 估算只在没有 provider usage 时兜底：`estimateContextTokens` 取最近一条有效 assistant usage（`totalTokens`，缺省则 `input+output+cacheRead+cacheWrite`）加上其后消息的估算 (`packages/coding-agent/src/core/compaction/compaction.ts:140-143`, `packages/coding-agent/src/core/compaction/compaction.ts:196-225`) [确认]。
- 在最近一次 `context_edit` 或 `compaction` 之后，旧 usage 不再可信，改为对整个投影重新估算——此时每张保留的图都按 1200 计 (`packages/coding-agent/src/core/compaction/compaction.ts:227-262`) [确认]。
- 与真实值的偏差 [推断，依据：下节公式 + 第 03.2 章实测]：Anthropic 标准档 512×512 的图 ≈ ⌈512/28⌉² = 361 token（按官方公式计算得到），DeepSeek 实测约 180 token/张（见 03.2），都远低于 1200；大图（≥1568 px 长边）可能高于或接近。所以**估算只影响"何时触发 compaction / 切点落在哪"，不影响计费**。

## 各家图片 token 公式（官方文档）

查阅日期 **2026-12-28**。这些是官方文档的描述，**本书未抓包实测**。抓取方式的限制：页面较长时抓取工具只逐字返回前约 4 万字符，其余为模型摘要，下面逐条标明"逐字"或"摘要"。

### Anthropic

- URL: https://platform.claude.com/docs/en/build-with-claude/vision
- 公式（摘要，非逐字；章节 "Resolution and token cost"）："Each patch is a 28×28-pixel block of the image, referred to as a visual token. An image, therefore, costs `⌈width / 28⌉ × ⌈height / 28⌉` visual tokens."
- 档位表行（摘要）：`| Standard | All other models | 1,568 px | 1,568 |` 与 `| High-resolution | Claude 4.7 and later models | 2,576 px | 4,784 |`；两列数字的含义（长边像素上限 / token 上限）抓取结果没带表头，属 [推断]。同页另有一句（摘要）："High-resolution images can use up to roughly three times more visual tokens than the same image on a standard-tier model."
- 请求上限（逐字，"Request limits"）："100 for each request on the API, for models with a 200k-token context window"；600 张对应其余模型（该句被抓取边界截断，补全部分为摘要）。
- 历史里的图也计入（摘要）："All `image` blocks in the request count toward this threshold, including images from earlier conversation turns that you resend and images nested inside `tool_result` content"；单请求超 20 张时每张图的尺寸上限更严（摘要，需缩到长边 ≤ 3000 px 或 ≤ 20 张）。
- 与"每轮重发"直接相关的一句（逐字，Files API 示例的 Tip）："In multi-turn conversations and agentic workflows, each request resends the full conversation history. If images are base64-encoded, the full image bytes are included in the payload on every turn, which can significantly increase request size and latency as the conversation grows."
- 页面未写最后更新日期；关于图与 prompt caching 的关系，该页**未找到**（缓存页的说法见 [03.1](03-1-cache.md)）。

### OpenAI

- URL: https://developers.openai.com/api/docs/guides/images-vision
- 两套算法，按模型而异。**patch 制**（逐字，"Patch-based image tokenization"）："Some models tokenize images by covering them with 32px x 32px patches."，`patch_count = ceil(width/32)×ceil(height/32)`，再 "Multiply the patch count by the model's multiplier and round up to get the billable image input tokens."；页面表中多数当前模型倍率为 1.2，旧的 mini/nano 为 1.5 – 2.46（按页面原样，模型名未逐一核实）。
- **tile 制**（逐字，"Tile-based image tokenization"）：`detail: "low"` 时 "an image costs only the model's base tokens, regardless of dimensions."；否则先缩到 2048×2048 内、最短边 > 768 则缩到 768，"Count the 512px squares needed to cover the image. Each square uses the model's tile tokens."，再加 base tokens；例如 gpt-4o / gpt-4.1 为 base 85 / tile 170。
- 限制（逐字，"Image input requirements"）："Up to 512 MB total payload per request"、"Up to 1,500 images per request"、"up to 30,000 patches per image after applying the resizing rules"。
- `detail`（逐字）：取值 `low`、`high`、`original`、`auto`，默认 `auto`；"`low` does not always use fewer tokens than `high`."
- 页面无最后更新日期。

### Google Gemini

- URL: https://aistudio.google.com/docs/tokens（`ai.google.dev/gemini-api/docs/tokens` 301 到此），及 https://aistudio.google.com/docs/image-understanding。
- 逐字（tokens 页，"Count multimodal tokens"）："Images ≤384 pixels in both dimensions count as 258 tokens. Larger images are tiled into 768x768 pixel tiles, each counting as 258 tokens."
- image-understanding 页：内联请求上限（逐字）"Inline image data limits your total request size (text prompts, system instructions, and inline bytes) to 20MB."；`media_resolution` 控制"每张图/每帧的最大 token 数"（摘要），具体档位与 token 数**未查到**；单请求图片数 3600 为摘要，未逐字核实。该页的 crop-unit 公式摘要语法不完整，**不采信**。
- 页面无最后更新日期。

### 其他

DeepSeek、Mistral、Bedrock 等的图片计费本章**未验证**。第 03.2 章里 DeepSeek `deepseek-flash` 对 512×512 PNG 的实测增量约 180 token/张，来自 pi 的 usage 差分，是一次单样本观测，不是官方公式。

## 图对 compaction 的影响

- **切点预算**：`findProjectedCutPoint` 倒序累计 `estimateTokens`，累计 ≥ `keepRecentTokens`（默认 20000）即定切点 (`packages/coding-agent/src/core/compaction/compaction.ts:791-858`)。一张图计 1200，所以 17 张图就足以占满 20k 预算——图多的会话，"保留的最近上下文"在消息条数上会比文字会话短得多 [确认，算术：17×1200=20400]。
- **摘要请求里没有图**：`serializeConversation` 对 user 与 toolResult 取 `contentText(msg.content,"")`，而 `contentText` 只拼 `type==="text"` 的块 (`packages/coding-agent/src/core/compaction/utils.ts:121-152`, `packages/ai/src/utils/text.ts:6-12`)；toolResult 文字再截到 2000 字符 (`packages/coding-agent/src/core/compaction/utils.ts:95`)。所以被摘要的那段历史里，图只能通过**助手当时说过的话**留下痕迹 [确认]。
- **保留尾部的图原样重发**：切点之后的消息整条保留，含图（compaction 不改写保留区内容）；用户在 issue 里报告过"压缩后尾部的图仍会触发 413"（见 [03.2](03-2-image-molt.md) 的背景），本书未复现 [推断]。
- **context_edit 之后的估算**：见上节，usage 失效后每张图重新按 1200 估 [确认]。

## 取舍与坑

- **没有核心级的"旧图剔除"**：`docs/models.md` 明说 `maxRequestBytes`、`images.maxPerMessage`、`images.maxPerRequest` "Pi does not yet rewrite or reject history based on them" (`packages/coding-agent/docs/models.md:102`)；在 `packages/ai/src`、`packages/agent/src`、`packages/coding-agent/src` 里 grep `maxPerRequest`，唯一的读取方是 classifier 图片路径 `packages/ai/src/api/system-one-shared.ts:142`，chat 路径无消费 [确认]。因此 issue 里"图超过 provider 张数上限整轮 400"这类问题，1.12.0 仍需扩展或用户自己处理。
- **非视觉模型的占位只在请求里替换**：`downgradeUnsupportedImages` 作用在 `transformMessages` 的副本上 (`packages/ai/src/api/transform-messages.ts:101`)，session 里仍是原图，所以切回视觉模型后图又回来了 [确认]。
- **`@file` 图先不缩，进 `AgentSession` 后再缩**：`packages/coding-agent/src/main.ts:265` 调 `processFileArguments(..., {autoResizeImages:false})`，注释说明"AgentSession resizes these after extension hooks select the request model" [确认]。
- **估算偏大 ≠ 少花钱**：1200 token/张只用于本地决策；账单按 provider 的 usage。

## 未验证与推断

- [推断] "512×512 ≈ 361 token（Anthropic）"：由官方公式手算，未抓包验证；公式本身来自抓取摘要而非逐字。
- [推断] Anthropic 档位表两列含义（长边 px / token 上限）：抓取结果缺表头。
- [推断] "压缩后保留尾部的大量图可能触发 413"：依据 issue 描述（见 03.2），本书未复现。
- 未验证：Bedrock、Mistral、DeepSeek、Cloudflare Workers AI 等的图 token 规则；各 provider 在图片过多时返回的具体错误码。
- 未验证：`ai.google.dev` 页面 `media_resolution` 各档位的具体 token 数。
- 未实测：本章所有 provider 序列化路径只读了源码；除 openai-completions（见 03.2 的 mock 实测）外没有发真实请求验证线上形态。
