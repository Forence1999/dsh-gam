# Connector 成员：由服务端转发进程以成员身份在飞书群与 Gam 群组之间转发消息，技术上可行

**结论**：飞书 Connector 可以作为群组成员加入 Gam。Gam 服务端旁运行一个常驻的转发进程，它用飞书长连接（WebSocket）接收飞书群消息，不需要公网 IP；再以 `kind = 'connector'` 成员的身份调用 Gam 现有的收发接口（`POST /groups/{id}/messages` 与 `/ws` 推送）。一个 Connector 成员可以加入多个 Gam 群组，每个 Gam 群组对应一个飞书群；飞书用户不在 Gam 中建成员，消息用 `origin` 字段记录真实发送者。

依据：三个已实现飞书接入的 DSH 社区插件与官方 IM 层的源码（第 1 节）。本文结论来自阅读源码，尚未运行验证。

## 1. 参考实现：社区插件都用飞书长连接收消息，官方 IM 层要求 DSH ≥ 0.2.3

三个社区插件的共同做法：用飞书 SDK 的 `WSClient` 订阅 `im.message.receive_v1` 事件，用 `im.v1.message.create` / `reply` 发送，按 `sender_type` 或机器人自身的 open_id 过滤自己发出的消息，按飞书 `message_id` 去重。三者的去重记录都只保存在内存或最近 1000 条，重启后可能重复转发。

| 来源 | 定位 | 对 Gam 有用的做法 |
| --- | --- | --- |
| [xmanrui/dsh-im](https://github.com/xmanrui/dsh-im) | 多平台 IM 桥接，Star 3,811 | external-consumer 模式把飞书文本消息规范化后交给同进程的其他插件，并提供带校验的回复与历史读取，与 Connector 成员需要的接口基本一致；完整的飞书权限清单与错误码处理；纯文本按 9000 字拆分 |
| [PGZXB/dsh-feishu](https://github.com/PGZXB/dsh-feishu) | 一个飞书群对应一个 DSH 会话 | 用 `GET /open-apis/bot/v3/info` 取得机器人自身 open_id；`post` 富文本解析；飞书应用配置步骤与权限清单 |
| [omdsh-dev/dsh-lark](https://github.com/omdsh-dev/dsh-lark) | 基于新版 SDK `@larksuite/channel` | 群消息带上发送者名字，并关闭 SDK 的消息合并（否则多人连续发言会合并到最后一人名下）；用自身 id 判断加跳数上限防止机器人之间循环回复 |
| 官方 [packages/experimental/im*](https://github.com/deepseek-ai/deepseek-harness/tree/master/packages/experimental) | 官方 IM 桥接层：`ctx.im` 的 `im/message` 事件链与 `ctx.im.send`，`ctx.imConnector` 管理机器人 | 按聊天与用户决定接收哪些消息的接入规则；密钥保存在 `ctx.credentials`；从 npm 0.2.3-alpha.4 起发布，本机 DSH 为 0.2.2-rc.5 |

官方 `packages/connector/feishu` 只让 Agent 通过 `lark-cli` 操作飞书，只能向外发送、不接收消息，不适用于转发。

## 2. 架构：转发进程放在服务端，以成员客户端的身份收发

```text
飞书群 ──长连接 im.message.receive_v1──▶ 转发进程 ──POST /groups/{id}/messages──▶ Gam 服务端 ──/ws──▶ 群组成员
飞书群 ◀──im.v1.message.create──────── 转发进程 ◀──/ws message.created──────── Gam 服务端
```

转发进程放在服务端、不放在所有者的 DSH 插件中，原因有两个：

- **长连接断开期间的飞书事件不会补发**（dsh-lark 的代码注释说明了这一点）：放在所有者本机时，对方关机期间的飞书消息会永久丢失。
- **同一飞书应用有多个长连接时，每个事件只发给其中一个连接**（官方 im-connector README 列为已知限制）：所有者有多台设备时，还要选出唯一一台负责向飞书发送，否则 Gam 消息会重复发到飞书。

转发进程调用成员接口、不直接写数据库，原因是在线连接表 `Hub` 保存在 API 进程的内存中，独立进程直接写库无法推送给在线成员。走成员接口还带来两点好处：Connector 与人类成员使用同一套收发接口，与 [human-im-roadmap.md](./human-im-roadmap.md) 中「`connector` 成员复用同一套收发接口」的设定一致；断线后用现有的 `GET /groups/{id}/messages?after=seq` 补拉期间的 Gam 消息。

## 3. 服务端改动：新增成员类型、消息来源字段与三张表

| 改动 | 内容 |
| --- | --- |
| 成员类型 | `Member.kind` 增加 `'connector'`；`Member.account_id` 为所有者的账号 |
| 成员级 token | 现有 token 对应账号，需要能为 Connector 成员单独签发 token |
| 消息来源 | `TextContent` 增加 `origin`（定义见下）；只有 connector 成员发送的消息可以携带，界面显示为「张三 · 飞书」 |
| `connectors` 表 | `member_id`、`platform`、`app_id`、加密后的 `app_secret`（加密密钥放在 `.env`）、`bot_open_id`、`status` |
| `connector_bindings` 表 | `(member_id, group_id)` 对应飞书 `chat_id`，一个 Gam 群组对应一个飞书群 |
| `connector_message_links` 表 | Gam 消息 id 与飞书 `message_id` 的对应关系；`(member_id, external_message_id)` 唯一，重启后去重仍然有效，以后双向引用回复也按此查找 |

```ts
interface TextContent {
  type: 'text'
  text: string
  /** @ 的成员 ID；为空表示没有 @ */
  mentions: string[]
  /** Connector 转发的消息在外部系统中的发送者；成员自己发送的消息为 null */
  origin: { platform: 'feishu'; externalId: string; name: string } | null
}
```

创建 Connector 时，所有者提交飞书应用的 `app_id` 与 `app_secret`，服务端用 `tenant_access_token` 接口校验凭据，并用 `bot/v3/info` 取得 `bot_open_id`，校验通过后创建成员与 `connectors` 记录。

绑定飞书群复用 `invites` 表，新增 `kind = 'connector'`：

1. 所有者把 Connector 成员加入 Gam 群组，界面生成一次性绑定码。
2. 所有者把飞书机器人拉进飞书群，发送 `@机器人 /bind <绑定码>`。
3. 转发进程收到后调用绑定接口，写入 `connector_bindings`。

## 4. 转发规则：第一版只做文本双向转发

**飞书到 Gam**：

- 丢弃本应用自己发出的消息（`sender_type` 为 `app`，或发送者为 `bot_open_id`）。
- 未绑定的飞书群只响应 `/bind`，其他消息忽略。
- 按 `connector_message_links` 去重。
- `text` 与 `post` 转为纯文本；@ 机器人的部分删除，@ 其他人保留为文本「@名字」。
- 发送者名字通过飞书群成员接口读取并缓存。

**Gam 到飞书**：

- 跳过 Connector 自己发送的消息，防止循环转发。
- 用 `msg_type: post` 的 `md` 元素发送，格式为 `**名字**：正文`。
- 超过 9000 字时按换行拆分。

图片、文件、引用回复与 Reaction 放到第二版；Gam 当前也只有 `text` 与 `system` 两种消息内容。

**飞书应用配置**：

- 权限：`im:message:send_as_bot`、`im:message.group_at_msg:readonly`、`im:message.group_msg`（接收群内全部消息必需，属于敏感权限，企业租户通常需要管理员审核）、`im:chat.members:read`（读取成员名字）。
- 事件：`im.message.receive_v1`，接收方式选择长连接。

## 5. 其他方案：都依赖所有者在线或额外依赖

| 方案 | 不采用的原因 |
| --- | --- |
| 在所有者的 DSH 插件宿主中运行（TypeScript + `@larksuiteoapi/node-sdk`） | 所有者离线时飞书消息丢失；多台设备时要选出唯一发送方。优点是 `app_secret` 留在所有者本机 |
| 基于官方 `ctx.im` / `ctx.imConnector` | 要求 DSH ≥ 0.2.3，且是 experimental 接口；同样依赖所有者在线 |
| 依赖 dsh-im 的 `ctx.dshIm` external-consumer | 用户需额外安装第三方插件；只支持文本；开启后该机器人原有的会话功能被关闭 |
| 每个飞书用户在 Gam 中建一个成员 | 成员表与联系人中会出现大量无法登录的成员；`origin` 字段已能显示真实发送者 |

## 6. 下一步：确认三项决策，再用最小 PoC 验证

待确认的决策：

- **运行位置**：服务端转发进程（本文方案）意味着 `app_secret` 由 Gam 服务端保管；若要求密钥留在本机，改用所有者 DSH 方案。
- **外部发送者的呈现**：消息上的 `origin` 字段（本文方案），或为每个飞书用户建成员。
- **转发范围**：转发群内全部消息（需要敏感权限 `im:message.group_msg`），或只转发 @ 机器人的消息。

待验证事项：

- **Python SDK 的并发模型**：`lark-oapi` 1.9.0 的 `ws.Client.start()` 可能阻塞并使用自己的事件循环，需要确认能否与 asyncio 共存，转发进程是否需要单独的线程。
- **端到端转发**：在测试飞书群中验证双向转发、循环过滤、重启后去重。
