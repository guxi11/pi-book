# 前言

本书解读开源项目 **pi**（[earendil-works/pi](https://github.com/earendil-works/pi)，原 `badlogic/pi-mono`）的 **v1.12.0**，围绕几个具体问题组织，而不是按目录翻译：

- 一次用户输入在 pi 里怎么流动，扩展能在哪几处插手？（第 2 章）
- 图片在历史里长什么样、算多少 token、每轮请求会不会整段重发、prefix cache 到底省什么？（第 3 章）
- compaction 何时触发，`context_edit` 这类"上下文投影"放在哪一步、风险是什么？（第 4 章）
- session 文件是什么格式？（第 5 章）
- pi roam 的架构：One Pi per person、每个 session 一个 worker、Chord + Durable + env 怎么分工？（第 6 章）

## 版本钉死

| 项 | 值 |
|---|---|
| 仓库 | `https://github.com/earendil-works/pi` |
| tag | `v1.12.0` |
| commit | `145f6b3a1f9239e82e587ad60a17290227ae1b55` |
| 阅读方式 | `git clone --depth 1 --branch v1.12.0`，只读源码，未运行其安装/构建脚本 |

书中所有 `路径:行号` 都是**相对仓库根**、对上面这个 commit 有效。换版本后行号会漂移，请以符号名为准重新定位。

## 标注约定

- **[确认]**：本书作者读到了源码或文档原文，并给出 `文件:行号`。
- **[推断]**：由代码形状、命名或文档上下文推理得到，没有直接证据行。
- **未验证**：没读到、或需要运行时实测才能确定。每章末尾的「未验证与推断」汇总本章清单，[附录 A](appendix-a-unverified.md) 汇总全书。
- 外部事实（官方文档价格、倍率、社区项目热度等）写明来源与查阅日期；**未抓包实测的数字会明确标注**。

## 两条栈

```mermaid
flowchart LR
  subgraph CLI["CLI 栈 (单机交互式 agent)"]
    ai["packages/ai"] --> agent["packages/agent"] --> ca["packages/coding-agent"]
    tui["packages/tui"] --> ca
  end
  subgraph ROAM["Roam 栈 (多会话、常驻服务)"]
    chord["packages/chord"] --> roam["apps/roam"]
    durable["packages/durable"] --> roam
    env["packages/env"] --> roam
    codemode["packages/codemode"] --> roam
  end
  ai -. "共用 ai / schema / codemode / mcp" .-> roam
```

> 图为导读示意：两条栈互不依赖对方的 agent 层，只在少数底层包交叉（见第 6 章总览的对照）；具体依赖边以第 1 章从各 `package.json` 读出的结果为准。

## 阅读路径

- 只想用好扩展：第 1 → 2 → 4 章。
- 关心 token / 成本 / 图片：第 3 章（含 prefix cache 与 pi-image-molt 的结论）。
- 关心 roam：第 6 章（可独立阅读，先看 06-roam-overview）。

## 这本书怎么做出来的

本书由一个自建的 `codebase-gitbook` skill 的流程产出（skill 暂未公开）：拉仓库记 SHA → 分层读（manifest/README → 包依赖 → 入口与核心类型 → 关键流程追踪）→ 每章固定模板（作用 / 关键文件+行号 / 依赖 / 至少一张 Mermaid / 未验证）→ 多位作者并行各写不同章节 → 静态检查（引用文件与行号是否存在、私密串、Mermaid 语法）→ `mdbook build`。书源码在 [guxi11/pi-book](https://github.com/guxi11/pi-book)。

## 参考与致谢

- [pi-book（zhanghandong）](https://zhanghandong.github.io/pi-book/)：已有的中文参考书，停在 v0.82.1、不含 roam；本书篇章对照见第 7 章。
- smart-docs（[sopaco/deepwiki-rs](https://github.com/sopaco/deepwiki-rs)，MIT）：章节骨架的参考，本书未执行其代码。
