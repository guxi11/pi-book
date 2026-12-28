# 章节作者 brief 模板 (lead 填空后发给子 agent)
- 你写: <章节文件列表>, 只写这些文件, 不碰其他文件/不 git commit。
- 源码根: <path> @ <tag> <SHA> (只读; 引用路径相对此根)。材料: <notes 路径>。
- 关注问题: <人关心的问题清单>
- 格式: 严格按 references/chapter-template.md; 中文; 行内代码引用 `路径:行`; [确认]/[推断]; 事实性数字写来源。
- 私密: 不放本机绝对路径/用户名/邮箱/session 原文/base64。笔记里的此类内容要泛化。
- 自检: 写完跑 `node scripts/lint-book.mjs --src <源码根> --book <book/src>` 和 `node scripts/validate-mermaid.mjs <你的文件>`, 自己的文件 0 问题再交。
- 交付: chat_reply done, 列出 文件、各章 [推断]/未验证清单、遇到的矛盾。
