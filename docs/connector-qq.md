# QQ Connector 成员：沿用飞书方案的服务端转发架构，重点处理 @ 门控与被动回复额度

**结论**：QQ 机器人可以作为 Connector 成员加入 Gam。架构沿用 [connector-member.md](./connector-member.md) 的飞书方案：服务端常驻转发进程以 `kind = 'connector'` 成员身份调用 Gam 收发接口，外部发送者记录在 `origin` 字段，用 `/bind <绑定码>` 绑定外部群。与飞书不同的是两条平台限制：群内默认只推送 @机器人 的消息；机器人向群里发消息只能在 60 分钟内回复收到的消息（每条最多 5 次），否则要消耗主动消息额度。方案的差异部分都围绕这两条限制。

依据：官方插件 [tencent-connect/dsh-qqbot](https://github.com/tencent-connect/dsh-qqbot) 0.5.6（提交 `a5c63f0`，2026-12-09）及其依赖 `@tencent-connect/qqbot-nodejs` 1.1.0、`@tencent-connect/qqbot-connector` 1.2.0 的源码；QQ 开放平台文档（2026-11-17 更新版）。本文结论来自阅读源码与文档，尚未运行验证。

## 1. 参考实现：dsh-qqbot 把 QQ 作为 Agent 对话入口，被动回复管理与扫码建机器人可以直接复用

dsh-qqbot 的链路是 QQ 消息经 WebSocket 进入插件、经中间件链过滤后交给 DSH Agent，Agent 回复再发回 QQ。它解决的是「用 QQ 与 Agent 对话」，不是群组之间的转发，下表只列对 Gam 有用的部分。

| 模块 | 位置 | 对 Gam 的用处 |
| --- | --- | --- |
| 协议 SDK `qqbot-nodejs` | npm 依赖，MIT 许可，网关代码约 1300 行 | 鉴权、心跳、断线后用 RESUME 恢复会话、按关闭码决定是否重连；Python 实现网关时按它对照 |
| 扫码建机器人 `qqbot-connector` | `src/setup/binding-service.ts` | 用户用手机 QQ 扫码后返回 `appId` / `appSecret`，不需要到开放平台手动创建；只有 Node 版本，代码经过混淆，许可证为 UNLICENSED |
| 被动回复额度管理 | `src/transport/reply-limiter.ts`、`reply-target.ts`、`msgid-cache.ts` | 发送时依次尝试：指定的消息 id、缓存中最近一条仍有额度的消息 id，都不可用才改为主动发送 |
| 中间件链 | `src/gateway/middleware-setup.ts` | 去重、判断是否 @ 了机器人、删除 `<@openid>` 与表情标签 |
| 配对码 | 同上文件的配对码认领中间件 | 用户在 QQ 里把码发给机器人完成授权，与 Gam 的 `/bind <绑定码>` 做法一致 |
| 发送者名字 | `src/shared/message-sender-name.ts` | 优先取 `senderName`，没有时读原始事件的 `author.username` |

## 2. 平台差异：收消息有 @ 门控，发消息受被动回复窗口与主动消息额度限制

| 差异 | QQ 平台规则 | 对方案的影响 |
| --- | --- | --- |
| 群内接收范围 | 默认只推送 @机器人 的消息（`GROUP_AT_MESSAGE_CREATE`）；机器人开启「接收所有消息」后推送全部群消息（`GROUP_MESSAGE_CREATE`） | 第一版默认只转发 @机器人 的消息，转发全部消息作为可选配置 |
| 被动回复 | 收到的消息 id 在 60 分钟内可用于回复，每条最多 5 次；机器人开发者是该群群主或管理员时为 50 次 | Gam 到 QQ 优先用最近的 QQ 消息 id 回复，不消耗主动消息额度 |
| 主动消息 | 每群每天 1000 条、每分钟 20 条；无权限返回 `40034105`，超频返回 `40034100`；dsh-qqbot 更新日志说明需在开放平台打开主动消息 | 没有可用消息 id 时才主动发送；Gam 侧短时间内的多条消息合并为一条再发 |
| 消息去重 | 同一消息 id 加相同 `msg_seq` 重复发送会被拒绝（`40054005`） | 同一消息 id 每回复一次，`msg_seq` 加 1 |
| Markdown | 需要申请模板权限，否则返回 `304036` / `40034127` | 第一版发送纯文本（`msg_type: 0`） |
| 身份标识 | 群与成员只有 openid，每个机器人看到的值不同，拿不到 QQ 号与群号；作者对象有 `username`、`member_nickname`，官方示例中未出现 `member_nickname` | 只能在 QQ 群内发送绑定码完成绑定；发送者名字依次取 `member_nickname`、`username`、openid 前 6 位 |
| 自身消息 | 作者对象带 `bot` 标记 | 按 `author.bot` 过滤，不需要像飞书那样先查询机器人自身 id |

## 3. 架构：凭据在所有者的 DSH 插件中扫码获取，转发在服务端运行

```text
QQ 群 ──WS GROUP_AT_MESSAGE_CREATE──▶ 转发进程（QQ 适配器）──POST /groups/{id}/messages──▶ Gam 服务端 ──/ws──▶ 群组成员
QQ 群 ◀──POST /v2/groups/{openid}/messages（被动回复，不可用时主动发送）── 转发进程 ◀──/ws message.created── Gam 服务端
```

- **转发进程放在服务端**：原因与飞书方案相同，所有者离线时不丢消息，多设备时不会重复发送。转发进程分为平台无关部分（绑定、去重、防循环）与平台适配器（`feishu`、`qq`），两个平台共用前者。
- **凭据在 DSH 插件宿主端获取**：`qqbot-connector` 只有 Node 版本，扫码界面也应放在用户本机的设置页，与 dsh-qqbot 体验一致。扫码得到 `appId` / `appSecret` 后提交给 Gam 服务端，服务端获取 AccessToken 校验通过后创建 Connector 成员。手动填写 AppID / AppSecret 作为备选。
- **QQ 适配器用 Python 实现网关**：需要实现的只有获取 AccessToken、`GET /gateway`、HELLO / IDENTIFY 握手、心跳、RESUME 与事件分发，按 `qqbot-nodejs` 的 `gateway-connection.ts`、`reconnect.ts` 对照实现，服务端部署不需要 Node。官方 Python SDK `qq-botpy` 最后发布于 2024-03，不作为依赖。

## 4. 服务端改动：在飞书方案的基础上调整三处

服务端改动以 [connector-member.md](./connector-member.md) 第 3 节为准，QQ 只调整以下三处：

| 改动 | 内容 |
| --- | --- |
| 消息来源 | `origin.platform` 扩展为 `'feishu' \| 'qq'` |
| `connectors` 表 | QQ 不需要 `bot_open_id`，按 `author.bot` 过滤自身消息 |
| `connector_bindings` 表 | 外部群 id 保存 QQ 的 `group_openid` |

```ts
interface TextContent {
  type: 'text'
  text: string
  /** @ 的成员 ID；为空表示没有 @ */
  mentions: string[]
  /** Connector 转发的消息在外部系统中的发送者；成员自己发送的消息为 null */
  origin: { platform: 'feishu' | 'qq'; externalId: string; name: string } | null
}
```

被动回复用的消息 id、已回复次数与 `msg_seq` 只保存在内存：有效期只有 60 分钟，服务重启后丢失的代价是多消耗几条主动消息额度。

## 5. 转发规则：第一版只做文本双向转发

**QQ 到 Gam**：

- 丢弃 `author.bot` 为真的消息。
- 未绑定的 QQ 群只响应 `/bind`，其他消息忽略。
- 按 `connector_message_links` 去重，重连后重复推送的消息不再转发。
- 删除 @机器人 的部分；`<@member_openid>` 换成「@名字」，查不到名字时保留 openid 前 6 位；表情标签换成文本。
- 图片、文件等附件显示为「[图片]」「[文件]」。
- 记录该消息的 id 与接收时间，供 Gam 到 QQ 方向被动回复使用。

**Gam 到 QQ**：

- 跳过 Connector 自己发送的消息，防止循环转发。
- 2 秒内的多条 Gam 消息合并为一条，格式为每行 `名字：正文`；超过 4500 字时按换行拆分（dsh-qqbot 的 `textChunkLimit` 默认值）。
- 发送时选择 60 分钟内、回复次数未用完的最近一条 QQ 消息 id 做被动回复；没有可用 id 时主动发送。
- 主动发送失败（`40034105` 无权限、`40034100` 超频）时，在 Gam 群组写入系统消息说明原因。

**QQ 机器人配置**：

- 事件权限：`GROUP_AND_C2C_EVENT`（`1 << 25`）。
- 转发全部群消息时开启「接收所有消息」；Gam 消息需要在无被动回复窗口时送达 QQ 时开启主动消息。

## 6. 下一步：确认四项决策，再用最小 PoC 验证

待确认的决策：

- **凭据获取方式**：扫码（依赖 UNLICENSED 且代码混淆的 `qqbot-connector`），或只支持手动填写 AppID / AppSecret。
- **QQ 适配器实现语言**：Python 实现网关（本文方案），或在服务端旁运行 Node 进程直接使用 `qqbot-nodejs`。
- **QQ 到 Gam 的转发范围**：只转发 @机器人 的消息（本文默认），或开启「接收所有消息」转发全部。
- **Gam 到 QQ 是否主动发送**：允许主动发送（需开通权限，每群每天 1000 条），或只在 60 分钟被动回复窗口内转发。

PoC 放在 `tmp/qq-connector-poc/`，结构参照 `tmp/feishu-connector-poc/poc.py`：一个 Node 脚本调用 `qrConnect()` 扫码获取凭据；一个 Python 转发脚本分 `setup` / `run` 两步，服务端不做改动。待验证事项：

- **机器人能力**：扫码创建的机器人能否加入 QQ 群、能否开启「接收所有消息」与主动消息。
- **发送者名字**：实际推送的事件中 `member_nickname`、`username` 是否有值。
- **被动回复边界**：60 分钟与 5 次上限的实际表现，以及超出后的错误码。
- **端到端转发**：双向转发、循环过滤、重启后去重。
