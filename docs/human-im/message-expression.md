# 消息表达（V5）：引用回复、Reaction、@ 成员

**结论**：V5 在纯文本消息上增加三种表达：引用回复把被引用的消息摘要随消息返回；Reaction 单独存表，按消息聚合后随消息返回；@ 成员在文本消息上附带成员 ID 列表，服务端校验后返回。编辑、撤回、图片与文件不在本版本内。基础设计见 [design.md](./design.md)，多人群组见 [multi-groups.md](./multi-groups.md)。

## 1. 模块划分：三种表达都只在 messages 服务与聊天组件内完成

```text
apps/server/gam_server/
  services/messages.py    # 发送时校验 replyToId 与 mentions；组装消息时批量带出引用摘要与 Reaction
  routers/groups.py     # Reaction 增加 / 删除接口；推送 message.reactions.updated
  models.py               # messages 增加 reply_to_id；新增 message_reactions 表
apps/plugin/src/client/
  store.ts                # 引用状态、Reaction 切换、message.reactions.updated 帧处理
  components/chats.tsx    # 气泡：引用摘要、Reaction 条与悬停操作；输入框：引用条与 @ 成员选择
```

| 模块 | 职责 | 不负责 |
| --- | --- | --- |
| `services/messages.py` | 校验引用目标属于同一群组、`mentions` 均为群组成员；查询消息时补齐引用摘要与 Reaction | 界面交互 |
| `routers/groups.py` | Reaction 的增加、删除与推送 | 去重规则 |
| 插件 `store` | 保存待引用的消息；切换 Reaction；帧到达后更新消息的 Reaction | 校验 |
| `components/chats.tsx` | 渲染引用与高亮、Emoji 选择、@ 选择与插入 | — |

## 2. 数据流：发送携带引用，Reaction 单独推送

| 场景 | 流程 |
| --- | --- |
| 引用回复 | 气泡悬停点「回复」→ 输入框上方显示引用摘要 → 发送 `{ content, replyToId }` → 服务端校验引用目标在同一群组 → 保存 → 成员收到 `message.created`，其中的 `replyTo` 是引用目标的摘要 |
| 查看引用 | 点击气泡中的引用摘要 → 若原消息已加载则滚动到该消息并短暂高亮；未加载时加载到该 `seq` 所在页 |
| Reaction | 悬停气泡选择 Emoji → `PUT /api/groups/{id}/messages/{messageId}/reactions {emoji}` 或 `DELETE .../reactions/{emoji}` → 服务端写入 / 删除后返回该消息的完整 Reaction 列表 → 群组成员收到 `message.reactions.updated`；同一成员对同一 Emoji 重复添加为幂等 |
| @ 成员 | 多人群组输入框中输入 `@` 弹出成员列表（不含自己）→ 选择后插入 `@昵称 ` 并记录成员 ID → 发送时 `content.mentions` 带上这些 ID → 服务端校验全部是群组成员 → 消息中这些昵称高亮显示 |

一对一群组里 @ 没有意义，输入 `@` 不弹出成员列表；引用与 Reaction 在一对一中照常可用。

## 3. 关键数据格式：消息增加 replyTo 与 reactions

```ts
interface MessagePreview {
  id: string
  seq: number
  senderId: string
  content: MessageContent      // 引用摘要只带一层，不含 replyTo 与 reactions
}

interface Reaction {
  emoji: string
  memberIds: string[]          // 已添加该 Emoji 的成员
}

interface Message {
  id: string
  groupId: string
  seq: number
  senderId: string
  content: MessageContent
  replyTo: MessagePreview | null
  reactions: Reaction[]        // 按首次添加时间排序
  createdAt: string
}

interface TextContent {
  type: 'text'
  text: string
  mentions: string[]           // @ 的成员 ID；为空数组表示没有 @
}

// 新增的 WebSocket 帧
type ServerFrame =
  | { type: 'message.reactions.updated'; payload: { groupId: string; messageId: string; reactions: Reaction[] } }
```

| 接口 | 用途 |
| --- | --- |
| `POST /api/groups/{id}/messages` | 请求体增加可选 `replyToId`；`content` 为带 `mentions` 的文本 |
| `PUT /api/groups/{id}/messages/{messageId}/reactions` | `{ emoji }`，添加 Reaction，幂等 |
| `DELETE /api/groups/{id}/messages/{messageId}/reactions/{emoji}` | 删除自己的 Reaction，幂等 |

Emoji 长度限制 1–32 字符（同时容纳组合 Emoji）；引用目标或 Reaction 目标必须是同一群组中的消息，否则返回 404。

## 4. 存储方案：引用用一列外键，Reaction 单独成表

| 变更 | 说明 |
| --- | --- |
| `messages.reply_to_id` | 可空外键指向 `messages.id`；引用摘要不冗余存储，查询时按 ID 批量取回 |
| `message_reactions` | 主键 `(message_id, member_id, emoji)`；字段 `message_id`、`member_id`、`emoji`、`created_at`；按消息聚合时以 `MIN(created_at)` 排序 |

拉取一页消息后，用一条查询取回本页消息的全部 Reaction，再用一条查询取回引用目标，避免逐条查询。每条查询都带 `group_id` 条件，保证只能引用、只能对同群组的消息加 Reaction。

## 5. 不在 V5 范围内

- 编辑、撤回消息。
- 图片与文件消息。
- @ 的提醒与未读区分（目前只高亮，未读数不区分是否被提及）。
- 表情回复的汇总角标、自定义表情。
