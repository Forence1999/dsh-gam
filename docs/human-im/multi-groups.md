# 多人群组（V4）：创建者管理成员，离开时转让管理者

**结论**：多人群组是 `kind: 'multi'` 的群组，消息、成员关系、未读计算与一对一会话完全共用。群组有且只有一个管理者（`ownerId`），负责改话题、添加成员、移除成员与转让管理；普通成员只能发消息与自行退出。成员变化以系统消息写入消息流，并以 `group.updated`、`group.removed` 推送给相关成员。基础设计见 [design.md](./design.md)，邀请链接属于 V6，见 [invites.md](./invites.md)。

## 1. 模块划分：成员管理集中在 groups 服务，插件只渲染与发起操作

```text
apps/server/gam_server/
  services/groups.py    # 创建群组、改话题、添加 / 移除成员、转让管理者、退出与群组删除
  routers/groups.py     # 群组接口；写操作成功后推送 group.updated 与系统消息
  models.py               # groups 增加 owner_id
apps/plugin/src/client/
  store.ts                # 群组操作、group.updated / group.removed 帧处理
  components/chats.tsx    # 会话列表区分群组；聊天头部显示话题、成员数与「群组信息」入口
  components/group.tsx  # 创建群组对话框、群组信息面板：成员列表、邀请、移除、转让、退出
```

| 模块 | 职责 | 不负责 |
| --- | --- | --- |
| `services/groups.py` | 权限校验（是否管理者、是否成员）、成员关系写入、管理者转让、群组删除、系统消息内容 | 推送 |
| `routers/groups.py` | 解析参数、调用服务、向全部成员推送 `group.updated` 与被移除成员推送 `group.removed` | 权限规则 |
| 插件 `store` | 发起群组操作；收到帧后增删会话、更新消息、切换当前会话 | 任何权限判断 |
| `components/group.tsx` | 收集话题与成员选择；按 `ownerId` 决定显示哪些管理操作 | — |

## 2. 数据流：成员关系先写库，再推送群组快照与系统消息

所有写操作都在一个事务内完成：改变成员关系或群组字段 → 写入一条系统消息（分配群组 `seq`）→ 提交 → 推送。

| 场景 | 流程 |
| --- | --- |
| 创建群组 | `POST /api/groups {topic}` → 群组与成员行写入，创建者为管理者 → 自己收到 `group.updated`；前端打开该会话 |
| 邀请联系人 | 管理者从联系人中选择 → `POST /api/groups/{id}/members {memberId}` → 写入成员行、系统消息 `member_added` → 全部成员收到 `group.updated` 与 `message.created`；新成员把群组加入会话列表 |
| 移除成员 | 管理者 → `DELETE /api/groups/{id}/members/{memberId}` → 删除成员行、系统消息 `member_removed` → 剩余成员收到 `group.updated` 与 `message.created`；被移除成员收到 `group.removed` |
| 退出群组 | 成员自己调用同一个删除接口 → 系统消息 `member_left`。管理者退出时，剩余成员中最先加入者成为管理者；只剩自己时删除群组及全部消息 |
| 转让管理者 | 管理者在群组信息中选择成员 → `PATCH /api/groups/{id} {ownerId}` → 系统消息 `owner_transferred` → 全部成员收到 `group.updated` 与 `message.created` |
| 修改话题 | 管理者 → `PATCH /api/groups/{id} {topic}` → 全部成员收到 `group.updated` |
| 收到 `group.updated` | 按 `id` 更新或插入会话（新群组插入列表顶部），沿用本地 `lastReadSeq`；打开中的会话立即显示新话题与成员 |
| 收到 `group.removed` | 删除该会话及其本地消息；若正在查看则回到未选中状态 |

一对一群组不涉及以上操作：系统消息、`ownerId` 只在多人群组中出现。

## 3. 关键数据格式：群组增加 ownerId，消息增加系统类型

```ts
interface Group {
  id: string
  kind: 'direct' | 'multi'
  topic: string | null
  ownerId: string | null            // 群组的管理者成员 ID；一对一为 null
  members: Member[]
  lastSeq: number
  lastReadSeq: number
  lastMessage: Message | null
}

/** group.updated 的负载：成员各自的 lastReadSeq 不同，推送时不带该字段，由客户端保留本地值 */
type GroupFrame = Omit<Group, 'lastReadSeq'>

type MessageContent =
  | { type: 'text'; text: string }
  | {
      type: 'system'
      event: 'group_created' | 'member_added' | 'member_left' | 'member_removed' | 'owner_transferred'
      actorId: string              // 操作者：创建者、邀请人、退出者、移除者、原管理者
      targetId: string | null      // 被动方：新增成员、退出的成员、新管理者
    }

// 新增的 WebSocket 帧
type ServerFrame =
  | { type: 'group.updated'; payload: GroupFrame }
  | { type: 'group.removed'; payload: { groupId: string } }
```

系统消息的文案由客户端按 `event` 与成员昵称生成，随界面语言切换。

| 接口 | 权限 | 用途 |
| --- | --- | --- |
| `POST /api/groups` | 登录成员 | `{ topic }`，创建群组，创建者为管理者 |
| `PATCH /api/groups/{id}` | 管理者 | `{ topic? }` 或 `{ ownerId? }`，改话题或转让管理者；两字段可同时出现 |
| `POST /api/groups/{id}/members` | 管理者 | `{ memberId }`，把联系人加入群组；已是成员时直接返回群组 |
| `DELETE /api/groups/{id}/members/{memberId}` | 管理者移除他人，本人退出 | 删除成员关系；管理者退出时自动转让 |

管理者只能加入自己的联系人：不是联系人时返回 400，避免任何人都能把陌生人拉进群组。一对一群组不接受成员管理操作，返回 400。

## 4. 存储方案：群组增加 owner_id，成员加入时间用于转让顺序

| 变更 | 说明 |
| --- | --- |
| `groups.owner_id` | 可空外键指向 `members.id`；群组创建时写入创建者，一对一为 `NULL` |
| `group_members.joined_at` | 已有字段；管理者退出时按 `joined_at` 升序取第一个剩余成员 |
| 群组删除 | 最后一个成员退出时删除 `groups` 行、`group_members` 行与该群组全部 `messages`（同一事务） |
| 系统消息 | 作为普通 `messages` 行保存，`content` 为系统类型 JSON；同样占用 `seq`，客户端按普通消息排序 |

话题限制 1–200 字符；成员数上限暂不设置。

## 5. 不在 V4 范围内

- 邀请链接、扫码加入：V6，见 [invites.md](./invites.md)。
- 群组头像、置顶、免打扰、成员角色（管理员、只读）。
- 正在输入状态、在线成员列表。
