---
name: codebase-gitbook
description: 分析一个开源代码仓库并产出图文并茂、带文件:行号证据的 mdBook (中文), 构建并发布到静态站点。用户要"读懂/分析某开源项目并写成书/GitBook/mdBook/教程"、"给某仓库出源码解读"时使用; 不适用于只回答单个源码问题或写 API 文档。
---

# codebase-gitbook

把一个开源仓库分析成一本 mdBook: 每条结论有源码证据, 每章至少一张 Mermaid 图, 可校验、可发布。方法骨架参考 smart-docs (sopaco/deepwiki-rs, MIT) 的分层章节, 但本 skill 自成一体, 不执行外部代码。

## 铁律

1. **证据**: 每个事实结论带仓库相对路径与行号, 写成行内代码 `` `packages/x/src/a.ts:12-30` `` (lint 会核对文件存在、行号不越界)。
2. **标注**: 每条结论后标 `[确认]` (本次读到源码/文档原文) 或 `[推断]` (由代码形状推理, 没读到直接证据)。读不到的写「未验证」, 不编造。数字写来源 (文件:行 / 官方文档 URL / 实测日期)。
3. **版本钉死**: 开头记录仓库 URL + tag + 完整 SHA; 行号只对该 SHA 有效。
4. **公开站点**: 书会公开发布。不放 session 原文、base64、密钥、邮箱、本机用户名/绝对路径 (用 `~/` 或仓库相对路径泛化); lint 会拦。
5. **只读源码**: 不运行被分析项目的安装脚本/构建; 需要实测的结论要么明确标「未实测」, 要么给出可复现命令与日期。

## 流程

1. **拉取并记 SHA**: `git clone --depth 1 --branch <tag> <url> <tmp>`; `git rev-parse HEAD` 写进书首页。不动已有 checkout/submodule。
2. **分层读** (每层读完先写 3-5 行笔记再下一层):
   - L0 manifest/README/AGENTS.md/docs 目录 → 项目目标、包清单
   - L1 各包 package.json 依赖 → 包分层图 (内部依赖边)
   - L2 入口与核心类型 (导出面、主接口、事件类型)
   - L3 关键流程追踪: 选 3-6 条用户最关心的流程, 从入口一路 grep/读到落点, 逐跳记 文件:行
3. **定章节**: 先和提需求的人对齐"关注问题", 章节按问题组织而非按目录; 骨架见 `references/chapter-template.md` 与 `references/book-outline.md`。
4. **脚手架**: `book.toml` (language=zh, site-url 与发布路径一致, 启用 mermaid preprocessor, `mdbook-mermaid install .` 生成 mermaid.min.js / mermaid-init.js)、`src/SUMMARY.md`、章节桩。
5. **并行写章**: 大仓库按"章"切给子 agent, **每人只写自己名下的不同文件**, 共享材料 (SHA、源码路径、模板、笔记) 在 brief 里给, 不让每人重读。每章严格用模板。并行改同一仓库的执行者各用独立 worktree 或确保写集不相交。
6. **集成**: 统一术语、补跨章链接、汇总各章「未验证」成附录, 清洗私密串。
7. **校验** (必须全绿才算完): `scripts/build-and-check.sh <源码根> <book 目录>`
   - `lint-book.mjs`: 章节结构 (作用/关键文件/依赖/未验证 四节 + ≥1 图 + ≥1 [确认] + 引用) · 引用文件存在且行号在范围内 · 私密串扫描
   - `validate-mermaid.mjs`: jsdom + mermaid.parse 校验全部 ```mermaid (无需浏览器; 依赖 `npm i mermaid@<与 book/mermaid.min.js 内置版本一致> jsdom dompurify` 于 `$MERMAID_CHECK_DIR`, 默认 `~/tools/mermaid-check`)
   - `mdbook build`: 0 ERROR/WARN
   - 抽查: 每章随机核 3 条行号, 打开源码确认所指即所述。
8. **发布**: 产物 `book/book/` 拷贝到站点仓库子目录 (如 `pi-book/`), `site-url` 要与子路径一致; 一个 commit 只新增该子目录; 先 `git pull --rebase`。推完用 curl 核对线上 200 与关键资源 (mermaid.min.js)。

## 图的选择 (复用 design-doc-mermaid 的类型选择)

包/模块依赖 → `flowchart`/`graph`; 一次调用的时序 → `sequenceDiagram`; 状态/生命周期 → `stateDiagram-v2`; 数据结构 → `classDiagram`/`erDiagram`; 时间线 → `timeline`。
语法坑: 节点文本含括号/引号/冒号/斜杠要用双引号包裹 `A["foo(bar)"]`; subgraph 标题含空格要 `subgraph id["标题"]`; 不用 HTML 实体; 图别超过 ~25 节点, 超了拆图。

## 参考文件

- `references/chapter-template.md` — 每章固定模板 (复制后填)
- `references/book-outline.md` — 通用章节骨架 + 本次 pi-book 的篇章映射
- `references/author-brief.md` — 派给章节作者子 agent 的 brief 模板
