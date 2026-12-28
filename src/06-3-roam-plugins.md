# 06.3 插件体系与 UI 扩展点

> 对应源码: `earendil-works/pi@v1.12.0` (145f6b3) · 本章状态: 已读 `apps/roam/docs` 的 plugins / writing-plugins / ui-extension-points / apps / page / things / recipes (抽查) 与 `apps/roam/src`、`apps/roam/plugins`、`packages/chord/src/node/plugins` 中的加载与注册证据。`target-api.md`(一万行)只按需查, 未通读。

**这章回答的问题**: Roam 里"一个插件"到底是什么, 怎么被发现、校验、开关、热更新; 它能在 UI 上从哪几处插手; 写一个最小插件要走哪几步。

**结论先行**:

1. Roam 几乎所有功能都是插件。`apps/roam/plugins/` 下有 44 个内置插件文件夹(含 sessions、harness、tools、coding、chrome 等), 按一个 npm 仓库管理: `apps/roam/plugins/package.json:5-9` 的 `chord.plugins: ["*"]` [确认]。"插件机制"不是 Roam 自己写的, 而是 Chord 的 plugins 组件(发现、esbuild 构建、热重载), Roam 在上面加了 manifest、命名空间、开关与"things 层"(kind/workspace/app) [确认]。
2. 一个插件 = 一个文件夹: `plugin.json`(清单) + `plugin.ts`(名字制造器) + 按宿主划分的 facet 文件 `server.ts` / `worker.ts` / `web.tsx`(+ 可选 `contract*.ts`、`messages.ts`、`store.ts`) [确认]。facet 靠**文件名**发现, 没有注册表登记步骤。
3. UI 扩展有且只有三种机制: **替换 token**、**往某个位置 registry 里加条目**、**在自己的组件树里"就地声明"**; 全部入口在 `/v1/web*` 导出面上 [确认]。
4. 插件之间只通过"契约文件"和 registry 交互, 每个插件拿到的是其他插件契约的**拷贝**而非同一个模块对象 [确认]。这是读 Roam 插件代码最反直觉的一点。

## 作用

插件体系决定了 Roam 的两件事: 一是**功能怎么拆**(每个功能一个文件夹, 三类宿主各一个入口文件), 二是**第三方怎么扩**(同一套机制, 只是名字不能以 `pi.` / `earendil.` 开头) [确认] `apps/roam/docs/plugins.md:93-95`。

文档把运行位置写得很直白: `server.ts` 每个 Pi 跑一次(受信代码), `web.tsx` 每个浏览器 tab 跑一次(以当前人的身份), `worker.ts` 每个 session 跑一次(以该 session 的 agent 身份) [确认] `apps/roam/docs/plugins.md:28`。这正对应上一章 [06.1](06-1-roam-sessions-process.md) 的"每个 session 一个 worker"和 [06.2](06-2-roam-harness.md) 的 harness 部分; 总架构见 [06 总览](06-roam-overview.md)。

一个插件出错不会拖垮整机: 失败的插件被剔除并上报; 只有"必需插件"失败才让启动失败 [确认] `apps/roam/docs/plugins.md:28-31`。必需插件包括 6 个内置插件(`pi.sign-in`、`pi.chrome`、`pi.things`、`pi.host-bridge`、`pi.control`、`pi.runner`), 每个写明了它承担的"基座职责" [确认] `apps/roam/src/required-plugins.ts:27-34`。

## 关键文件

| 文件:行号 | 职责 | 标注 |
|---|---|---|
| `apps/roam/docs/plugins.md:7-26` | 插件文件夹的标准形状: plugin.json / plugin.ts / contract*.ts / own*.ts / messages.ts / store.ts / server.ts / worker.ts / web.tsx / test/ | [确认] |
| `apps/roam/docs/plugins.md:61-108` | manifest 字段表、边界值、判定顺序(被拒/被遮蔽/重名) | [确认] |
| `apps/roam/docs/plugins.md:113-141` | 六种仓库布局 A–F(单插件、src/、多插件、npm workspaces、内置) | [确认] |
| `apps/roam/docs/plugins.md:246-283` | kind(契约 + ticks + 谁能创建)的字段规则 | [确认] |
| `apps/roam/docs/plugins.md:418-455` | `thingServer` 与五个生命周期钩子 | [确认] |
| `apps/roam/docs/writing-plugins.md:9-71` | 从 `plugin new` 到 Apply 的最短路径 | [确认] |
| `apps/roam/docs/ui-extension-points.md:7-47` | 三种扩展机制的定义与示例 | [确认] |
| `apps/roam/docs/ui-extension-points.md:49-166` | 按区域列出的 token / registry / hook 全表 | [确认] |
| `apps/roam/docs/apps.md:68-98` | `pickApp`: 哪个 app 画当前地址、Home 怎么选 | [确认] |
| `apps/roam/src/plugin-manifest.ts:25-52` | `readManifest`: manifest 是"不可信输入"的解析入口 | [确认] |
| `apps/roam/src/api/v1/shared/plugin-manifest.ts:31-37` | `MANIFEST_BOUNDS`: 文件 16 KiB、title 200、description 600 等 | [确认] |
| `apps/roam/src/api/v1/shared/plugin.ts:244-262` | `plugin(name)`: 名字制造器, 校验并生成 `<name>.<short>` | [确认] |
| `apps/roam/src/plugin-selection.ts:266` | `judgeFolders`: 对每个被发现的文件夹给出 verdict | [确认] |
| `apps/roam/src/plugin-switches.ts:96` | `ALWAYS_ON`: 目前只有 `pi.backup` 不能关 | [确认] |
| `packages/chord/src/node/plugins/discover.ts:865-887` | 靠文件名 `server` / `worker` / `web` + 扩展名发现 facet; 同类两个文件报错 | [确认] |
| `packages/chord/src/host/facet.ts:114` | Chord 的 `defineFacet`; Roam 版绑定 principal 在 `apps/roam/src/api/v1/index.ts:879` | [确认] |
| `apps/roam/src/things/thing-server.ts:107` | `thingServer(host, Kind, {...})`: 注册 kind 并服务每个 caller 的对象 | [确认] |
| `apps/roam/src/things/thing-page.ts:292` | `thingPage(self, Kind, parts)`: kind 的页面侧(标题、图标、views、Settings、make 表单) | [确认] |
| `apps/roam/src/things/apps.ts:109-112` | `Apps` registry 与 `appView(self, app)` | [确认] |
| `apps/roam/src/api/v1/web/component-tokens.ts:43-57` | `componentOf` 与 `Components` registry | [确认] |
| `apps/roam/src/bin.ts:126-149` | `pi-roam plugin new/check/on/off/install/...` 命令行 | [确认] |
| `apps/roam/examples/hello/` | 脚手架产出的完整最小插件(计数器) | [确认] |

## 依赖

- **向内**: 插件机制依赖 Chord 的 plugins 组件(`@earendil-works/chord/plugins`: 发现、esbuild、evaluate、rollout) [确认] `packages/chord/src/node/plugins/index.ts:25`; 内置插件通过 `@earendil-works/pi-roam/v1*` 入口使用基座 API, 入口映射见 `apps/roam/package.json:14-44` [确认]。包层面的关系见 [06.4](06-4-roam-packages.md)。
- **向外**: 第三方插件仓库把 `@earendil-works/pi-roam` 声明为 peerDependency + devDependency, 绝不放进 `dependencies`; React、React DOM、Elanor 等"host packages"同理, 由运行中的 Pi 提供 [确认] `apps/roam/docs/plugins.md:157-159`。
- **外部服务/协议**: 无独立协议。第三方插件可从 npm 或 git 安装(`pi-roam plugin install npm:<name>`) [确认] `apps/roam/docs/writing-plugins.md:143-145`。

## 结构与流程

### 一、插件的"形状"与三类宿主

```mermaid
flowchart TB
  subgraph folder["插件文件夹 plugins/名字/"]
    M["plugin.json: 清单"]
    P["plugin.ts: plugin(名字)"]
    C["contract.ts: 全宿主共享的数据契约"]
    CF["contract.server.ts / .worker.ts / .web.ts: 只给某类宿主"]
    O["own.ts: 仅本插件自己的 facet 共享"]
    S["server.ts"]
    W["worker.ts"]
    X["web.tsx"]
  end
  S -->|"每个 Pi 一次, 受信"| SH["server 宿主"]
  W -->|"每个 session 一次"| WH["session worker 宿主"]
  X -->|"每个 tab 一次, 以人的身份"| PH["浏览器页面宿主"]
  P --> C
  C --> S
  C --> W
  C --> X
  M -.->|"不运行代码即可读取"| SEL["selection: 判定/开关"]
```

要点(均 [确认], 出处 `apps/roam/docs/plugins.md:7-31`):

- facet 文件是 `export default defineFacet((host, self) => {...})`, "按文件名发现; 没有任何东西登记一个插件" `apps/roam/docs/plugins.md:45-46`。发现逻辑在 Chord: 在插件文件夹顶层(或 `src/`)找 `<kind>.ts` 等, 同类两个文件会被报 "two &lt;kind&gt; facets" `packages/chord/src/node/plugins/discover.ts:872-887`。
- `contract.ts` 只放"每个宿主都可加载"的数据(kind、interface、token、共享 schema); 含服务端代码的契约必须拆成 `contract.server.ts` 等, 否则服务端代码会被打进每个导入这个 kind 的页面 [确认] `apps/roam/docs/plugins.md:210-221`。
- `own.ts` 是"本插件各 facet 共享、别人不能用"的名字, 没有任何 exports 映射指向它, 其他内置插件导入它会被边界测试拒绝 [确认] `apps/roam/docs/plugins.md:212-214`。

### 二、manifest 与发现 → 判定 → 开关

manifest 是纯 JSON、不运行插件代码即可读取 [确认] `apps/roam/docs/plugins.md:61-62`。字段: `name`(必填)、`version`(内置插件不写, 第三方必写)、`title`、`description`(必填)、`icon`、`requires`、`default` `apps/roam/docs/plugins.md:76-84`。

例: 内置 `pi.markdown-documents` 的 manifest 声明 `requires: ["pi.harness", "pi.sign-in"]`, 但没有 `version`(版本跟 Pi Roam 走) [确认] `apps/roam/plugins/markdown-documents/plugin.json:1-8`。

`requires` 的含义容易误读: 它**只影响开关时的提示**(开 A 时提示 A 的依赖; 关 B 时提示依赖 B 的插件), "never keeps anything from loading" [确认] `apps/roam/docs/plugins.md:36-38`。依赖别的插件缺失时, 你持有的引用只会 `not_served`, 往它 registry 里贡献的东西"无人读取"也不报错 `apps/roam/docs/plugins.md:34-36`。

```mermaid
flowchart LR
  R["插件根 roots: 内置 / 设备策略源 / 属主源 / 属主文件夹"] --> D["Chord discover: 找 facet 文件"]
  D --> J["Roam judgeFolders: 读 plugin.json 与 plugin.ts 名字"]
  J -->|"被拒/遮蔽/重名"| X["排除: 列出但不构建"]
  J -->|"通过"| CH["chosen"]
  CH --> SW["开关: Plugins 页 / pi-roam plugin off / pi.json plugins.off"]
  SW -->|"on"| B["esbuild 构建各 facet"]
  B --> RO["rollout: server → worker → page"]
```

- 插件来源: Roam 自带、设备策略(device policy)的 sources(其插件视为必需)、属主的 sources(`pi.json` 与 app)、属主的两个插件文件夹(Pi 自己的、`~/.config/pi/plugins` 共享的) [确认] `apps/roam/docs/plugins.md:40-43`。
- 判定顺序(第一条命中即止): 单文件 → 无 manifest → manifest 读不了或名字坏 → 保留名(`pi`/`earendil` 开头但不是内置) → Pi 自己的副本遮蔽共享副本 → 名字被别的文件夹占 → maker 与 manifest 名不一致 → 其他字段违规 [确认] `apps/roam/docs/plugins.md:94-99`; 实现入口 `apps/roam/src/plugin-selection.ts:266`。
- 非必需插件可随时开/关且**不需重启**: 关掉后在任何宿主上都不构建、不加载, 其 things 表现得像"未安装 kind" [确认] `apps/roam/docs/plugins.md:33-36`。
- **Apply** 重建改动的插件并重启它们的对象, 表(tables)保留; 内置插件的契约会被当作拷贝打进每个导入者, 所以改契约等于重载这些插件; 只有基座(`src/`、`/v1*` 入口)改动才回答 "restart needed" [确认] `apps/roam/docs/plugins.md:206-208`。Apply 的统一入口是 `apps/roam/src/applying.ts`(`pi-roam apply`、`ControlPlugins.apply()`、agent 的 shell 调用共用) [确认] `apps/roam/src/applying.ts:1-3`。
- 校验与脚手架: `pi-roam plugin new/check/off/on/install/sources` `apps/roam/src/bin.ts:126-149`; `pi-roam plugin check` 只读文件, 报出违反规则的点及修复建议 [确认] `apps/roam/docs/writing-plugins.md:57-58`。

### 三、kind: 插件的"数据 + 权限"单元

大多数插件围绕一个或多个 **kind**(`<plugin>Plugin.thing("document", {...})`): 它是一份带 `version` 的 Chord 契约, 加上 `ticks`(权限动词, 每个 tick 声明"给哪些成员 + 至少哪一档角色")、`make`(谁能创建)、`override`(同一位置一个还是叠加)、`seed`(Pi 里种一个)等 [确认] `apps/roam/docs/plugins.md:248-283`。

几条决定了后续代码形状的硬规则:

- **没有手写的权限检查**: "no access check in `implement`: what is not granted does not exist on the object" —— 没被 tick 授予的成员根本不在对象上 [确认] `apps/roam/docs/plugins.md:482-485`。
- **方法只改它命名的东西**: 整值覆盖的 setter(`setDisabled([...])`)会在并发(agent 脚本里的 `Promise.all`、两个人同时改)下丢更新, 所以内置 kind 提供 `switchTool({tool,on})` 这种部分更新 [确认] `apps/roam/docs/plugins.md:306-337`。
- **配置 vs 内容**: 塑造某个位置行为的 kind(设置、凭据、机器、指令)在 `thingPage` 里声明 `configuration: true`, 分享随所在位置走、"+ New" 折叠在 Configuration 下 [确认] `apps/roam/docs/plugins.md:284-296`。
- **服务端用 `thingServer`**: `implement` 每个 caller 一份对象; 简单场景不需要 store(`thingValue` 每 thing 一个值、`text` 多人协同文本由基座保管)。五个钩子 `implement/making/made/deleted/workspaceGone`, 其中 `made`、`deleted`、`workspaceGone` 持久化重试, 必须幂等 [确认] `apps/roam/docs/plugins.md:349-366`、`apps/roam/docs/plugins.md:449-455`、`apps/roam/docs/things.md:244-245`。
- **按 session/人存的行要自己清理**: 往 `SessionRemoved` / `PersonsRemoved` 贡献清理步骤; 归档不是删除, 不要在归档时清 [确认] `apps/roam/docs/plugins.md:643-657`。
- **页面路由**: 插件自己的 HTTP 路由在 `/x/<name>/` 下, 基座的在 `/_pi-roam/` 下 [确认] `apps/roam/docs/plugins.md:610-611`。

### 四、UI 扩展点: 三种机制

页面扩展的"三选一"规则写在 `page.md`, `ui-extension-points.md` 是按区域的索引 [确认] `apps/roam/docs/page.md:1237-1246`、`apps/roam/docs/ui-extension-points.md:7-15`。

| 机制 | 谁决定何时显示 | 插件看到什么 | 典型用途 | 来源 |
|---|---|---|---|---|
| 替换 token | 页面: 画到该 token 的任何地方 | token 的 props: 模型, 或"成品零件 + `BuiltIn`" | 换一种外观(rail 底部、tab、标题栏) | `apps/roam/docs/ui-extension-points.md:17-33` |
| 往位置 registry 加条目 | 位置的主人: 按顺序画 slot 里所有条目 | 该 slot 给的 props | 在别人布局里新增东西(rail 分组、composer 按钮、session 头部项) | `apps/roam/docs/ui-extension-points.md:35-41` |
| 就地声明 | 你自己的组件: 挂载期间生效 | 你自己的上下文 | 属于某屏状态却显示在公共位置(标题栏项/标题) | `apps/roam/docs/ui-extension-points.md:43-44` |

```mermaid
flowchart TB
  subgraph rep["1 替换 token"]
    T["componentOf(Token, Mine, replaces:true)"] --> CR["Components registry"]
    CR --> PG["页面用 useComponent(Token) 解析实现"]
  end
  subgraph add["2 加条目"]
    E["self.contribute(Registry, [entry])"] --> OWN["owner 插件按 slot/order 画出"]
  end
  subgraph decl["3 就地声明"]
    TB["TitleBarItem / TitleBarTitle / useChrome 在自己树里"] --> BAR["公共位置显示, 卸载即撤回"]
  end
```

**1. 替换 token**: `self.contribute(Components, [componentOf(RailFootView, MyFoot, { replaces: true })])`。`Components` 注册表按 token 解析: "第一个以 `replaces` 贡献(按插件名)的赢, 否则第一个普通的; 第二个同类会被上报" [确认] `apps/roam/src/api/v1/web/component-tokens.ts:43-57`。替换件拿到的 props 有两种: **模型**(只有数据与动作, 如 `RailFootView`、`PaneTab`、`SessionStripView`)或**成品零件 + `BuiltIn`**(只想重排的, 如 `TitleBarView`、`CodingScreenTitle`、`ComposerFooterView`), `AnswerFoot` 两者兼有 [确认] `apps/roam/docs/page.md:1248-1259`。

**2. 位置 registry**: 条目形状 `{ slot, part, order?, component }`, `part` 命名为 `<plugin>.<name>`, 同名第一个赢、第二个被上报 [确认] `apps/roam/docs/page.md:1261-1272`。已核对定义位置的 registry:

| registry / 助手 | 定义 | 位置 |
|---|---|---|
| `CodingRailSections` / `CodingRailRows` / `CodingRailActions` | `apps/roam/plugins/coding/contract.web.ts:124`、`:173`、`:179` | coding app 的 rail: 分组、某 kind 行的外观、行菜单项 |
| `SessionParts`、`ComposerParts` + `composerPart` | `apps/roam/plugins/transcript/contract.web.ts:952`、`:1132`、`:1138` | session 头部/侧边视图; composer 的 controls/footer/below/suggestions/attach |
| `ToolCards` + `toolCard`、`EntryRenderers` | `apps/roam/plugins/transcript/contract.web.ts:716`、`:722`、`:501` | 某个工具调用的卡片; 某种 entry 在 transcript 里怎么画 |
| `HomeParts` + `homePart` | `apps/roam/plugins/home/contract.web.ts:111`、`:116` | Home 上的 tile |
| `ProfileRows`、`PreferenceViews`、`PreferenceSections` | `apps/roam/plugins/preferences/contract.web.ts:92`、`:43`、`:74` | 个人设置的行/分区 |
| `PiSettings` | `apps/roam/src/things/pi-settings.ts:21` | Pi 设置页的行 |
| `Recommended` | `apps/roam/src/things/recommended.ts:24` | "+ New" 里优先推荐的 kind |
| `MachineSettingsParts`、`PublicAddressParts`、`ShareParts` | `apps/roam/plugins/environments/machine-settings-parts.ts:30`、`apps/roam/plugins/things/public-address-parts.ts:19`、`apps/roam/plugins/things/share-parts.ts:18` | 机器设置末尾、公开地址、分享面板 |
| `FileViewers`、`MentionTypes` | `apps/roam/plugins/files/contract.web.ts:158`、`apps/roam/plugins/mentions/contract.web.ts:323` | 某类文件怎么显示; `@` 能提到什么 |
| `ModalRoutes`、`PageRoot` | `apps/roam/src/things/modal-routes.ts:47`、`apps/roam/src/api/v1/web-kit.ts:195` | `?modal=<id>` 路由; 页面根(只有一个插件填它) |

以上定义行均 [确认]; 每个 registry 的完整 slot/字段表见 `apps/roam/docs/ui-extension-points.md:49-166`。注意 `ui-extension-points.md` 的表按"区域"列了更多(窗口/chrome、pane 网格 `PaneLayout`/`PaneTabBar`/`PaneTab`、transcript 的 `AnswerFoot`、`ComposerFooterView`、`TranscriptEntryLink` 等), 本章只抽样核对了上表这些定义行。

**3. 就地声明**: `TitleBarItem`、`TitleBarTitle`、`useChrome(visible)`、`usePhoneNavigation` [确认] `apps/roam/docs/ui-extension-points.md:51-61`。

### 五、app: 整块主区域的"主人"

app 是页面数据, 服务端从不读它; 每个 app 全局可用, 位置用 "Opens with" 选 app [确认] `apps/roam/docs/apps.md:3-5`。注册: `appView(self, { id, title, icon, component, route })`, app 拿到 `{ root, path, focus, route }` `apps/roam/docs/apps.md:18-34`; 内置 coding app 的 id 是 `pi.coding.app`, 路径 `plugins/coding/` `apps/roam/docs/apps.md:16`。

`pickApp` 的选择顺序(第一条命中): ① `?view=<id>`: 无 app → ② `?app=<id>` → ③ 路径上最深、其 Opens with 指向已注册 app 的行 → ④ 无 app, 用 kind 自己的 view `apps/roam/docs/apps.md:70-76`。Home(`/`)由"无路径无 focus"的 app 画: `?app=`、否则 `DefaultApp`、否则插件顺序里第一个 listed app; 新装 Pi 的默认是 `pi.home.app` `apps/roam/docs/apps.md:92-98`。

app 可以 `listed: false`(不出现在切换器里)、`chrome: "app"`(自己决定是否显示 chrome)、`extendIntoTitleBar: true`(要标题栏空间, coding app 就这么做) `apps/roam/docs/apps.md:40-52`。**注册 app 不会让它自动出现在 Home**: Home 的 tile 要另用 `homePart` 贡献 `apps/roam/docs/apps.md:95-98` [确认]。

### 六、一个最小插件的流程

脚手架 `pi-roam plugin new` 写出的就是 `examples/hello` 那一套(计数器: kind + server + web + 两个测试) [确认] `apps/roam/docs/writing-plugins.md:11-30`、`apps/roam/examples/hello/plugin.json:1-7`。

```mermaid
sequenceDiagram
  participant Dev as "作者"
  participant CLI as "pi-roam plugin"
  participant Sel as "Roam selection"
  participant Chord as "Chord plugins"
  participant Srv as "server 宿主"
  participant Page as "浏览器页面"
  Dev->>CLI: "plugin new reading-list, name acme.reading-list"
  CLI-->>Dev: "写出仓库并加为 plugin source"
  Dev->>Dev: "npm install, npm run check, npm test"
  Dev->>CLI: "编辑后 Apply (pi-roam apply / Plugins 页)"
  CLI->>Sel: "重新 discovery, readManifest, judgeFolders"
  Sel->>Chord: "chosen 插件集"
  Chord->>Chord: "esbuild 各 facet"
  Chord->>Srv: "rollout: server.ts 的 thingServer 生效"
  Chord->>Page: "发布 web.tsx 脚本, 页面整体重挂载"
  Page->>Srv: "hold 该 kind 的 thing, 读 count"
  Page->>Srv: "held.can.write.increment()"
  Srv-->>Page: "state 变更帧"
```

四个文件各自的分工(均 [确认]):

1. `apps/roam/examples/hello/plugin.ts:7`: `export const helloPlugin = plugin("acme.hello")` —— 此后所有名字都是 `acme.hello.<short>`。
2. `apps/roam/examples/hello/contract.ts:11-23`: `helloPlugin.thing("counter", { version: 1, make: { atLeast: editor }, state: { count: int() }, methods: { increment: method() }, ticks: { read: {..., gives: ["count"], atLeast: viewer}, write: {..., gives: ["read","increment"], atLeast: participant} } })`。
3. `apps/roam/examples/hello/server.ts:9-22`: `thingValue` 声明"每个 counter 一个整数, 基座保存/版本化/随 thing 一起清理", `thingServer(host, CounterKind, { values: [Count], implement })` 里 `increment: (ctx) => count.update(n => n+1, ctx)`; 没有任何 caller 检查。
4. `apps/roam/examples/hello/web.tsx:15-26`: `thingPage(self, CounterKind, { title, icon, views: [{ id, area: "main", component, read: ["count"] }] })`; 组件里 `held.can.write` 为 `undefined` 就不画按钮。

页面侧的"apply 后整页重挂载"意味着: 组件里缓存的 memo/回调/ref 随之丢弃, 插件要在 effect 里挂监听并清理, 不能在 facet 顶层起定时器 [确认] `apps/roam/docs/plugins.md:701-719`; 验证用 `hotSwapProbe` `apps/roam/src/api/v1/testing.ts:14`。

### 七、配置与策略: 放哪里

`writing-plugins.md` 给了一张"第一条命中即用"的决策表: 默认设置存在 app 自己的 kind 字段里; 一个"每 Pi 一份"的 seeded kind 想让 `pi.json` 设值、管理员加锁 → `thingServer` 的 `policy.value`; 想让团队在文件里声明 → `defineConfigFile` + `keepThingsFrom`; 会联网或跑程序的 kind → `policy.restrict`; 个人偏好、OAuth 登录、secret 值永远留在 app 里不进文件 [确认] `apps/roam/docs/writing-plugins.md:107-113`。`ConfigFiles` registry 定义在 `apps/roam/src/config/config-file.ts:142` [确认]。

## 取舍与坑

- **每个插件拿到的是他人契约的拷贝**。内置插件的契约、相对路径导入的文件、打包进来的依赖, 在每个导入者里都是独立的第二个模块实例; 所以共享身份只能经基座服务的东西: 组件 token(`useComponent`)、registry、`namedContext(name, fallback)` 命名上下文(普通 `createContext` 会各拷贝一份, provider 和 reader 永远碰不上)、以及 Chord 按名字+版本绑定的契约 [确认] `apps/roam/docs/plugins.md:169-175`。读到"为什么我的 context 收不到值"时先查这条。
- **`requires` 不是加载顺序**, 也不阻止加载(见上)。想"等另一个插件的 registry", 是读它的 registry 值, 而不是 import 它。[确认] `apps/roam/docs/plugins.md:36-38`
- **第三方的 Apply 不替你装依赖**: Pi Roam 从不在你的文件夹里跑 npm; 改了 `package.json` 要自己 `npm install` 再 Apply; 含 `chord.external`(原生模块)的要重启 Pi [确认] `apps/roam/docs/plugins.md:150-156`、`apps/roam/docs/writing-plugins.md:62-68`。
- **文档自己点名的"别照抄"**: `environments/worker.ts`(`envsByKind`)、`environments/hosts.ts`、`providers/registries.ts`、`backup/targets.ts` 里手写的 keyed compose 与 backup 文件头里的历史注释 [确认] `apps/roam/docs/plugins.md:923-927`。
- **dashed 名字在工具名里变 `_`**: `acme.reading-list.counter` 的 `increment` 在 agent 侧叫 `acme__reading_list__counter__increment`; 文档建议用单词部分 [确认] `apps/roam/docs/writing-plugins.md:34-38`。
- **Roam 对 `plugins.md` 的"重量"**: 单个文档 933 行(行数见 `wc`), 且 `target-api.md` 近一万行, 说明这套 API 还在快速演化; 文档里多处出现 "planned"、"not approved yet"(如 `pluginFile` 读 `.wasm`) [确认] `apps/roam/docs/plugins.md:189-192`、`apps/roam/docs/writing-plugins.md:5-7`。

## 未验证与推断

- [推断] "44 个内置插件"来自对 `apps/roam/plugins/` 目录的计数(排除 `package.json`), 未逐个核对每个都被 `chord.plugins: ["*"]` 实际匹配; 依据: `apps/roam/plugins/package.json:5-9`。其中 `translations` 只有 `web.ts` 而没有 `plugin.ts` 的 maker, 它是否走完全相同的判定未验证。
- [推断] `things` 与 `chrome` 插件承担 "页面基座组件的实现" 这一说法来自 `apps/roam/src/required-plugins.ts:27-34` 的 job 描述与 `apps/roam/docs/apps.md:15` 的表; 它们的内部实现没有逐文件读。
- [推断] 第 4 节里"以上 registry 的定义行已核对"仅指 `export const X = ...registry(...)` 这一行存在; 各 registry 的 slot 字段名与 `order` 编号(如 rail 的 Search 2/Pinned 10)只抄自文档 `apps/roam/docs/page.md:1273-1275`, 未对源码逐个核。
- 未验证: `plugins/*/recipes` 的八个示例插件(`rc-counter` 等)只读了目录与 `recipes.md` 的标题索引(`apps/roam/docs/recipes.md:1-24` 及各 `###` 标题), 没有逐个运行或读完 4499 行的全部配方。
- 未验证: `things-decisions.md`(3726 行)与 `target-api.md`(10894 行)未读; 本章对 `§N` 的引用都只转述 plugins.md/things.md 里的指向, 没有回查目标章节。
- 未验证: 实际 Apply 的 rollout 顺序"server → worker → page"是由 `applying.ts` 头注释与 `unified step` 描述推出(`apps/roam/src/applying.ts:1-30` 提到 server 与 page 两步), worker 步骤的位置未读到具体代码。
- 未验证: 本章没有运行 `pi-roam plugin new` 或任何构建/测试, 所有行为描述来自文档与源码阅读, 未实测。
