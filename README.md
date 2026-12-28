# pi 源码解读 (v1.12.0)

pi（[earendil-works/pi](https://github.com/earendil-works/pi)）v1.12.0 的中文源码解读 mdBook：CLI 栈与 Roam 栈、一次输入的数据流与扩展钩子、图片与上下文（含 prompt cache）、compaction 与 `context_edit`、session 格式、pi roam、生态。

在线阅读：<https://guxi11.com/pi-book/>

## 版本与证据约定

- 被分析源码：`earendil-works/pi` tag `v1.12.0`，commit `145f6b3a1f9239e82e587ad60a17290227ae1b55`。书中所有 `路径:行号` 只对该 commit 有效。
- 每条结论标 **[确认]**（读到源码/文档原文）或 **[推断]**；读不到的写「未验证」，汇总见附录 A。

## 构建

需要 [mdBook](https://github.com/rust-lang/mdBook) 0.5.x、[mdbook-mermaid](https://github.com/badboy/mdbook-mermaid) 0.17.x（图用浏览器端 mermaid 渲染）、[mdbook-pagetoc](https://github.com/slowsage/mdbook-pagetoc) 0.3.x（右侧页内目录）：

```bash
mdbook build        # 产物在 book/
mdbook serve
```

`mermaid.min.js` / `mermaid-init.js` 由 `mdbook-mermaid install .` 生成（已提交）。线上构建见 `.github/workflows/pages.yml`（CI 下载官方 release 二进制并校验 sha256，再部署到 GitHub Pages）。

## 说明

本书由自建的 `codebase-gitbook` skill 的流程产出，skill 随仓库放在 [`skill/codebase-gitbook/`](skill/codebase-gitbook)。外部事实（官方文档价格/倍率、社区项目热度等）写明了来源与查阅日期；未抓包实测的数字在正文中明确标注。

## 主题

- 自写的「暖纸色」主题 `theme/warm.css`（无新依赖，仅 `additional-css`）：覆盖 mdBook 内置 **light**（米白纸色、深棕灰正文、陶土橙链接/强调）与 **coal**（暖深棕底、奶油字）两套变量；默认 light，系统深色时 coal；rust / navy / ayu 保持内置，主题菜单不变。
- 排版：正文 18px、行高 1.75、正文宽约 880px，中文友好字体栈（PingFang SC / Noto Sans CJK SC 等），代码 15px。
- 右侧页内目录：mdbook-pagetoc（≥1560px 宽度显示，贴在正文右缘外侧，不压正文）。
- 提示框：使用 mdBook 0.5 原生的 `> [!NOTE]` / `> [!WARNING]` 等。mdbook-admonish 1.20.0 与 mdBook 0.5.4 不兼容（预处理报 `invalid type: null`），未采用。
- 曾试过 Catppuccin 主题，因观感不如默认而放弃（见 git 历史）。

## skill: codebase-gitbook

`skill/codebase-gitbook/` 是一个 Claude Code 风格的 skill（`SKILL.md` + 模板 + 脚本）：分析一个开源仓库并产出带 `文件:行号` 证据、每章带 Mermaid 图的中文 mdBook。

- 流程：拉仓库记 SHA → 分层读 → 每章固定模板（作用 / 关键文件+行号 / 依赖 / 图 / 未验证）→ 多作者并行各写不同章节 → 校验 → `mdbook build` → 发布。详见 `SKILL.md`。
- 使用：把 `skill/codebase-gitbook/` 拷到你的 skills 目录（本仓库不自动安装）；也可只用其中脚本：
  - `scripts/lint-book.mjs --src <被分析仓库根> --book <book/src>`：引用文件与行号存在性、章节结构、私密串（可用环境变量 `PRIVATE_EXTRA` 追加自己的用户名/主机名正则）。
  - `scripts/validate-mermaid.mjs <目录|文件>`：无浏览器校验 Mermaid 语法，依赖 `npm i mermaid@<与 book 内置 mermaid.min.js 同版本> jsdom dompurify`，装在 `$MERMAID_CHECK_DIR`（默认 `~/tools/mermaid-check`）。
  - `scripts/build-and-check.sh <被分析仓库根> <book 目录>`：lint → mermaid 校验 → `mdbook build`。
