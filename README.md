# pi 源码解读 (v1.12.0)

pi（[earendil-works/pi](https://github.com/earendil-works/pi)）v1.12.0 的中文源码解读 mdBook：CLI 栈与 Roam 栈、一次输入的数据流与扩展钩子、图片与上下文（含 prompt cache）、compaction 与 `context_edit`、session 格式、pi roam、生态。

在线阅读：<https://guxi11.com/pi-book/>

## 版本与证据约定

- 被分析源码：`earendil-works/pi` tag `v1.12.0`，commit `145f6b3a1f9239e82e587ad60a17290227ae1b55`。书中所有 `路径:行号` 只对该 commit 有效。
- 每条结论标 **[确认]**（读到源码/文档原文）或 **[推断]**；读不到的写「未验证」，汇总见附录 A。

## 构建

需要 [mdBook](https://github.com/rust-lang/mdBook) 0.5.x 与 [mdbook-mermaid](https://github.com/badboy/mdbook-mermaid) 0.17.x（图用浏览器端 mermaid 渲染）：

```bash
mdbook build        # 产物在 book/
mdbook serve
```

`mermaid.min.js` / `mermaid-init.js` 由 `mdbook-mermaid install .` 生成（已提交）。线上构建见 `.github/workflows/pages.yml`（CI 下载官方 release 二进制并校验 sha256，再部署到 GitHub Pages）。

## 说明

本书由一个自建的 `codebase-gitbook` skill 的流程产出（skill 暂未公开）。外部事实（官方文档价格/倍率、社区项目热度等）写明了来源与查阅日期；未抓包实测的数字在正文中明确标注。
