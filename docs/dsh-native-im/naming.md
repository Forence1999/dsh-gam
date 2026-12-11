# 项目命名候选：Gam（鲸会）与 Troupe（戏班）最受偏好

**结论**：共 5 个候选名，用户最偏好 Gam（中文名「鲸会」）和 Troupe（中文名「戏班」）。Gam 借用鲸群相会，与 DeepSeek 的鲸鱼标志相关；Troupe 借用剧团，字面对应「Everything is a role」。查重时间为 2026-11-25，只查了 npm 与 DSH 插件生态，未查商标、域名和中文名。

## 1. 候选名：每个名字对应「角色」或「群」至少一个理念

| 名字 | 中文名 | 类比 | 与两个理念的关系 | npm 可用的发布名 |
| --- | --- | --- | --- | --- |
| **Gam** | 鲸会 | 英语 gam 指海上鲸群相聚，也指两艘捕鲸船在海上相遇时船员互相拜访、交换消息；《白鲸记》第 53 章标题即「The Gam」 | DeepSeek 的标志是鲸鱼；gam 表示不同参与方在同一处相遇并交谈，对应 Everything in a group | `dsh-gam`、`gamroom`（`gam` 已占用） |
| **Troupe** | 戏班 | 剧团：每位成员各演一个角色，一起登台 | 人、Agent、Connector 都是剧团成员，字面对应 Everything is a role | `dsh-troupe`、`troupechat`（`troupe` 已占用） |
| **Rolecall** | — | 谐音 roll call（点名），roll 换成 role | 点名时每个角色应答，对应 Everything is a role，也含 @ 某个角色的意思 | `rolecall`、`dsh-rolecall` |
| **Shoal** | — | 鱼群：成群游动、方向一致 | 对应 Everything in a group，与鲸鱼同属海洋意象 | `dsh-shoal`、`shoalchat`（`shoal` 已占用） |
| **Castroom** | — | cast 指一部戏的全体演员，room 指房间 | cast 对应全体角色，room 对应群，两个理念各占一半 | `castroom`（`dsh-cast` 已占用） |

## 2. 查重：排除了 DSH 生态中已使用的名字

- **npm**：单个常用词 `gam`、`troupe`、`shoal`、`pod`、`reef`、`sonar`、`tide` 都已被占用，因此发布名加 `dsh-` 前缀或使用组合词。
- **DSH 插件生态**：已存在 `dsh-roundtable`、`dsh-plugin-roundtable`、`dsh-chat-tide`、`kimi-tide`、`dsh-whalepod`、`podwhale`、`dsh-whale-chat`、`dsh-lil-whale`，所以排除了 Roundtable（圆桌）、Tide（潮汐）、Whalepod / Pod（鲸群）、Whale Chat。
- **其他同名**：Gitter 的母公司早年名为 Troupe Technology，目前没有名为 Troupe 的 IM 产品；DSH 的 lil-whale 插件把 Agent 称为「鱼」、群聊称为「pond」，与 Shoal 意象接近但名字不重复。
- **未查**：商标、域名、中文名是否重复。
