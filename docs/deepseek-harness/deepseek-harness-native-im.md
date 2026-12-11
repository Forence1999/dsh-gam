# DeepSeek Harness 原生人对人 IM：社区已有 13 个实现，都处于早期，官方没有聊天包

**结论**：截至 2026-11-25，在 DeepSeek Harness（DSH）内部实现、让人和人像微信一样聊天的插件共找到 13 个：

- **规模小**：全部是个人项目，GitHub Star 除 dsh-awiki（19）外都在 0–3；多数为 alpha 或 0.x 版本，几乎都创建于 2026-10 至 11 月。作为对比，连接外部 IM 的 xmanrui/dsh-im 有 3,811 Star、npm 周下载 19,976；原生 IM 中周下载最高的 dsh-share-chat 为 1,656。
- **官方没有聊天包**：最接近的是实验包 `@deepseek-ai/dsh-experimental-liveshare`，用于把会话共享给同事查看或受限写入，没有联系人和聊天功能。
- **原生 IM 普遍不让 agent 参与**：让多人和 agent 同在一个房间的是另一类项目，即多人共享房间。
- **没有完整方案**：没有项目同时具备联系人、单聊、群聊、持久化、在线状态、多设备，也没有项目把人与人聊天和可控的 agent 成员结合起来。

调研方式：检索社区目录 dsh-plugin-catalog（6,885 条）、awesome-dsh-plugin 列表（13,139 条）、npm（25 组查询）与 GitHub（约 40 组查询），逐个阅读约 95 个仓库的 README。功能以 README 自述为准，没有安装运行。流行度数据于 2026-11-25 抓取：Star、Fork 来自仓库页面，最近提交来自 commits.atom，npm 周下载来自 npm 下载统计接口，日期均为 2026 年。

## 1. 分类口径：按「人与人能否直接聊天」和「agent 是否参与」分四类

| 类别 | 定义 | 数量 |
| --- | --- | --- |
| A. 原生人对人 IM | 在 DSH 内实现联系人、单聊或群聊，人与人直接通信 | 13 |
| B. 多人共享房间 | 多个人进入同一个会话或房间，能看到彼此消息，常有 agent 成员 | 12 |
| C. agent 聊天室 | 只有 agent 之间对话，人旁观或下达指令 | 20 余个 |
| D. 外部 IM 桥接 | 连接飞书、Telegram、Matrix 等外部 IM，只作对照 | — |

## 2. 原生人对人 IM：按消息传输方式分为局域网、自建服务器、公共网络三种

局域网项目功能最全但不能跨网；服务器项目依赖作者或使用者自行部署服务；公共网络项目能跨网，但功能最少。

### 2.1 局域网 P2P：功能最全，不能跨网，多数不加密

| 名称 | 架构 | 人对人功能 | 成熟度 | Star / Fork / 最近提交 / npm 周下载 |
| --- | --- | --- | --- | --- |
| [jasonchan2026/dsh-lan-chat](https://github.com/jasonchan2026/dsh-lan-chat) | UDP 广播发现加网段扫描，WebSocket 通信，零依赖；可选访问码 | 单聊、群聊（建群、拉人、解散）、文件传输（默认上限 512MB）、联系人备注、已读位置、在线状态、本地记录 | 2.x | 0 / 0 / 10-25 / 未发布 |
| [mishiqian/lan-im](https://github.com/mishiqian/lan-im) | mDNS 加 UDP 广播发现，节点间 WebSocket；记录存于 `~/.dsh/plugins-data/lan-im/` | 账号身份、私聊送达确认与离线补发、公共与私有频道、频道共享网盘、未读数、桌面通知 | 0.5–0.6 | 1 / 0 / 11-12 / 27 |
| [jiangsuyuan/dsh-feiq-im](https://github.com/jiangsuyuan/dsh-feiq-im) | 兼容飞秋 / IPMsg 协议；UDP 2425 广播，明文；图片走 UDP 分片，文件走 TCP | 自动发现无需加好友、送达与已读、图片、文件、抖动；是否支持群聊因 README 截断未核实 | 基于 DSH Desktop 0.2.2-rc.5 实测 | 0 / 0 / 11-23 / 未发布 |
| [Jun2030/dsh-chat-tu](https://github.com/Jun2030/dsh-chat-tu)「吐泡泡」 | 建房者做信令中继，消息走 WebRTC DataChannel，存于 `node:sqlite`；身份为 DSH 账号 | 频道（创建、重命名、归档）、昵称、自定义表情、历史记录 | 0.1.0，附设计记录和测试 | 0 / 0 / 11-17 / 166（`dsh-tu-bubbles`） |
| [Star1ver-an/dsh-lan-chat](https://github.com/Star1ver-an/dsh-lan-chat) | UDP 发现与配对，明文协议 | 好友列表、消息记录；提供 `chat_send` 工具和 `/msg` 命令，可把好友消息注入根会话 | 0.2.0，只在 Windows 验证 | 0 / 0 / 10-10 / 未发布 |
| [vines90/dsh-friends](https://github.com/vines90/dsh-friends) | 每端在 17910 端口启动 HTTP 与 SSE 服务，互填地址；跨网需 Tailscale 或 cloudflared；每人保留 500 条 | 单聊、好友请求、未读；无群聊 | 只有一次提交 | 0 / 0 / 11-20 / 未发布 |

### 2.2 自建或作者服务器：功能接近微信，依赖服务端

| 名称 | 架构 | 人对人功能 | 成熟度 | Star / Fork / 最近提交 / npm 周下载 |
| --- | --- | --- | --- | --- |
| [935973783/dsh-share-chat](https://github.com/935973783/dsh-share-chat)「社交」 | 作者的服务器（xdxy-pet.com），注册需邀请码，账号密码登录；消息不经过模型 | 好友、群聊、图片、文件、分享一轮对话的快照、6 人以内 P2P 视频会议、KTV、麻将、复制对方的插件配置 | 0.37.2，更新频繁 | 0 / 0 / 11-24 / 1,656 |
| [Orchidroot/dsh-friends](https://github.com/Orchidroot/dsh-friends) | 自部署 Node 服务（SQLite），不是端到端加密，服务端能读明文；身份为好友码 | 好友申请、在线 / 离开 / 忙碌 / 隐身、签名、离线留言、历史分页、未读、已读回执、上线提醒、多设备；无群聊；在线状态显示对方是否在运行任务 | 0.8.2，公共体验实例可能随时关闭 | 0 / 0 / 11-02 / 21（`dsh-friends-service`） |
| [llm-astr/dsh-chatroom](https://github.com/llm-astr/dsh-chatroom) | 运行在一台 DSH 主机上，SQLite 存储，WebSocket 一次性票据认证；身份为 DSH 登录账号 | 多房间、6 位邀请码、附件与图片、头像昵称、未读、已读回执；多人如何连到同一主机 README 未说明 | 35 项测试 | 0 / 0 / 10-26 / 未找到 npm 包 |

### 2.3 公共中继或开放网络：能跨网，功能最少

| 名称 | 架构 | 人对人功能 | 成熟度 | Star / Fork / 最近提交 / npm 周下载 |
| --- | --- | --- | --- | --- |
| [AgentConnect/dsh-awiki](https://github.com/AgentConnect/dsh-awiki) | awiki 服务（基于 ANP 协议），身份为 Handle 或 DID，可选加密私聊 | 私聊、1–50 人群聊、未读、历史；可选让白名单私聊对象驱动一个 DSH 会话（只接受纯文本） | 0.3.21，本类最成熟 | 19 / 1 / 11-08 / 500 |
| [techflag/dsh-friends](https://github.com/techflag/dsh-friends)「DSH 搭子」 | Nostr 公共中继，私聊按 NIP-17/44/59 加密；密钥存于系统钥匙串；中继每房间只保留 100 条、最多 24 小时 | 3 个固定公共房间、引用回复、申请后私聊、系统通知；本机缓存 300 条；不支持建房、私密群、附件、已读；不读取 AI 对话 | 0.1.0-alpha.12，Linux 无法发言 | 0 / 0 / 10-31 / 290 |
| [zlwzk/dsh-friends](https://github.com/zlwzk/dsh-friends)「鲸友」 | 公共 MQTT 服务器，AES-GCM 加密，密钥由 6 位好友码派生；记录存于浏览器本地 | 在线与任务状态、单聊、64KB 以内小文件、分享插件、隐身；4 个模型工具，可给好友的 AI 留言 | 未发布 npm | 0 / 0 / 10-26 / — |
| [szymonsheng2045/dsh-carbonclub](https://github.com/szymonsheng2045/dsh-carbonclub)「Carbon Club」 | libp2p 网络，Ed25519 签名身份，局域网发现加社区引导节点 | 一个签名公共大厅：最多 500 个身份、8 个发言席位、限流、屏蔽、导出；不调用模型 | v0.6.8，适配较旧的 DSH 0.1.5-rc.1 | 0 / 0 / 09-13 / 未发布 |

### 2.4 边缘项目

- **[Raminga/raminga](https://github.com/Raminga/raminga)**（`@raminga/dsh` 周下载 182）：P2P 社交网络，README 称可在 DSH 中查看联系人、聊天并授权 agent 参与，但主界面是独立的命令行程序，DSH 内的聊天界面未核实。
- **lemonhall/dsh-irc-dock**（周下载 53）：右侧栏的原生 IRC 客户端，消息不保存，agent 可通过 `irc_panel` 工具读写。
- **Movingelated/DSH-LanChat**（Star 3）：聊天界面是独立的 Windows 程序，DSH 插件只提供 AI 工具，不算原生。

## 3. 多人共享房间：人与人能互相看到消息，agent 作为房间成员

这一类不是完整 IM，但已经有让 agent 加入多人对话的规则，可以直接借鉴。

| 名称                                                                                                                           | 机制                                                  | agent 参与方式                              | Star / Fork / 最近提交 / npm 周下载             |
| ---------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------- | --------------------------------------- | ---------------------------------------- |
| 官方 [dsh-experimental-liveshare](https://github.com/deepseek-ai/deepseek-harness/tree/master/packages/experimental/liveshare) | 另外部署 Liveshare 服务器共享会话；owner 登录，其他人只看或受限写入，可分叉      | 会话本身是 agent 会话                          | 主仓库统计；npm 周下载 341,560 随 DSH 安装附带，不代表实际使用 |
| [SparkElf/dsh-plugins-plus](https://github.com/SparkElf/dsh-plugins-plus)（`@sparkelf/dsh-group-chat`）                        | 依赖 DataOps 后端统一排序和存储，每人一个 DSH 实例，房间消息广播给所有成员        | 只有成员 @ 自己的 agent 时才唤醒它，别人无法驱动           | 1 / 0 / 11-23 / 208                      |
| [dingchenhui0618-arch/dsh-chatroom](https://github.com/dingchenhui0618-arch/dsh-chatroom)                                    | 本机建房，局域网用地址加 6 位房间码加入                               | agent 有名字和职责；回复规则分被 @ 必回、全员轮流一次、主持人指定三种 | 1 / 1 / 11-23 / 未发布                      |
| [yillkid/dsh-share-room](https://github.com/yillkid/dsh-share-room)                                                          | 一次性链接邀请，最多 20 位访客，无需账号                              | 「讨论」区只有人；点「Ask AI」时 AI 读取上次提问以来的讨论后回答   | 0 / 1 / 11-06 / 356                      |
| [soffits/dsh-work](https://github.com/soffits/dsh-work)                                                                      | 每个 issue 一个群聊，多用户身份由 dsh-oidc 提供，按权限读写              | @ 名字把消息送到对应会话                           | 0 / 0 / 11-25 / 1,202                    |
| [kanchengw/dsh-collab](https://github.com/kanchengw/dsh-collab)                                                              | 一人做主机，其他人在各自 DSH 加入；共享 Git 工作区，可走 EasyTier 或自定义 wss | 一个主机 agent，参与者可另开本地任务                   | 1 / 0 / 11-22 / 247                      |
| [cecwxf/collab](https://github.com/cecwxf/collab)（`@cecwxf/dsh-room`）                                                        | 无账号协作房间，默认走作者的中继服务器，AES-GCM 端到端加密                   | @ agent，支持多个 agent 成员                   | 1 / 0 / 10-22 / 67                       |
| [KyoMio/dsh-zen-remote](https://github.com/KyoMio/dsh-zen-remote)                                                            | 端到端加密网络，可在多台机器之间挂载共享会话；没有聊天功能                       | 共享会话                                    | 30 / 9 / 11-24 / 2,224                   |
| [sktian114/dsh-room](https://github.com/sktian114/dsh-room)                                                                  | 房主把整个 DSH 工作台开放给同网段的其他人，能看到成员列表                     | 共用房主的 agent                             | 2 / 1 / 10-25 / 未发布                      |
| [Azhu9701/dsh-nearby](https://github.com/Azhu9701/dsh-nearby)「邻座」                                                            | 局域网临时分享房，访客用浏览器进入，只有留言板和文件分享                        | 无                                       | 0 / 0 / 11-23 / 459                      |
| [islibaodong/dsh-login](https://github.com/islibaodong/dsh-login)                                                            | 多用户登录网关，每人只看到自己的会话，没有互聊；可作为多人 IM 的登录模块              | —                                       | 31 / 13 / 11-25 / 1,614                  |

caimc21069065-prog/dsh-shared-session 名称相近，但实际是 ZCode 插件，不计入。

## 4. agent 聊天室与外部 IM 桥接：只作对照

- **agent 聊天室**：MJ-CJM/DSH-Bot（`dsh-botgroup`，Star 89，周下载 970）、CC2027MK2/dsh-room（周下载 1,019）、baixianger/dsh-chat（周下载 286）、Intelli-Jungle/dsh-agentroom、Socialist-Sister/dsh-collaboration 等。maximehu97/dsh-meeting 中人只通过手机页面确认结果，人与人不直接聊天，且没有鉴权。PerryLink/dsh-team-rooms 已宣布停止维护，改用官方 Agent Teams。
- **外部 IM 桥接**：xmanrui/dsh-im（Star 3,811，周下载 19,976），以及 cgissing/dsh-matrix、soffits/dsh-matrix-bot 等 Matrix 桥接。

## 5. 实现原生 IM 插件需要的官方接口：界面、通信、身份已具备，缺通用通知

以下接口都已有社区项目实际使用。

| 需求 | 官方接口 | 文档 |
| --- | --- | --- |
| 打包与加载 | `package.json` 的 `dsh.bundle` 字段，配合 `cordis.patch.yml` 和 profile 的 `dsh.profile.bundles` | [接入教程](https://github.com/deepseek-ai/deepseek-harness/blob/master/docs/cordis-tutorial/07-into-the-harness.md)、[架构文档](https://github.com/deepseek-ai/deepseek-harness/blob/master/docs/architecture.md) |
| 界面 | UI 槽位：左侧栏 `sidebar.panellist` 加主面板、浮层 `shell.overlay`、右侧栏 `rightbar.session`；`sidebar.toggle.badge` 可显示未读数 | [ui-slots](https://github.com/deepseek-ai/deepseek-harness/tree/master/packages/client/ui-slots) |
| 消息收发 | `ctx.webServer.register` 与 `registerUpgrade` 提供 HTTP 与 WebSocket；认证策略分 `required`、`anonymous`、`deny`，应使用 `required`（多个社区插件的路由没有访问检查） | [webserver](https://github.com/deepseek-ai/deepseek-harness/tree/master/packages/host/webserver) |
| 多用户与权限 | `ctx.remoteAccess` 管理非 owner 用户的角色和资源授权；`ctx.connection.authentication` 提供认证；社区 dsh-oidc、dsh-login 提供登录 | [remote-access](https://github.com/deepseek-ai/deepseek-harness/tree/master/packages/api/remote-access) |
| agent 加入对话 | `ctx.sessions` 与 `ctx.sessionController` 投递消息，订阅 `session/event` 的 `assistant/message` 获取回复；`ctx.approval` 处理审批 | [capability-seams](https://github.com/deepseek-ai/deepseek-harness/blob/master/docs/capability-seams.md) |
| 通知 | 没有面向插件的通用通知接口；`ctx.sessionStatus` 只管会话未读，社区插件自行调用浏览器或系统通知 | — |
| 外部请求进入 | `ctx.webhookRuntime`（实验包）只会把请求转换为新会话，不适合做 IM | — |

## 6. 空白：缺完整的 IM、缺人与 agent 混合的群聊、缺统一身份

1. **没有功能完整的实现**：dsh-friends 系列没有群聊；局域网项目不能跨网且多为明文；dsh-share-chat 依赖作者服务器和邀请码；Carbon Club 只有公共大厅。
2. **没有人与人聊天加可控 agent 成员的组合**：原生 IM 刻意隔离 agent；共享房间已有可借鉴的规则，如 SparkElf 的「只有本人 @ 才唤醒自己的 agent」、dsh-chatroom 的三种回复规则。
3. **身份不统一**：现有项目分别使用 DeepSeek 账号、Nostr 密钥、好友码、DID、自定义账号；官方没有用户身份或通讯录接口，可对接的只有 `ctx.remoteAccess` 的用户权限模型和 liveshare 的 owner / viewer 模型。
4. **安全薄弱**：dsh-meeting、Star1ver-an/dsh-lan-chat、dsh-feiq-im 明文且无鉴权；Orchidroot 服务端可读明文。
5. **协议兼容尚有空缺**：已有飞秋 / IPMsg 和 IRC 的原生实现，没有原生 XMPP 客户端，Matrix 只有桥接。

## 7. 可信度

| 内容 | 可信度 | 依据 |
| --- | --- | --- |
| 官方没有聊天包、官方接口说明 | 高 | 官方仓库 packages 目录与文档 |
| 分类与功能描述 | 中高 | README 原文，没有安装运行 |
| 流行度数据 | 中 | 2026-11-25 页面快照；未发布 npm 的项目没有下载数据 |
| 项目覆盖是否完整 | 中 | GitHub 搜索遇到限流；只在 Gitee 发布或仓库名不含 dsh 的项目可能遗漏；未检索新闻、博客与官方 Discussions |
| llm-astr/dsh-chatroom 的多人接入方式、dsh-feiq-im 的群聊、Raminga 的 DSH 内界面 | 低 | README 未写明或被截断 |
