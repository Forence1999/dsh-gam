# 邀请传播（V6）：链接把新用户带成联系人，或带进群组

**结论**：邀请链接由成员生成，形如 `<GAM_PUBLIC_URL>/invite/<code>`，两种用途：联系人邀请让新用户成为邀请人的联系人（同时建立一对一会话），群组邀请让新用户加入指定群组。打开链接时，已登录账号立即接受邀请；未登录账号在浏览器中记下邀请码，插件完成账号创建或登录后自动接受。桌面端无法携带浏览器参数，因此在「联系人」与「群组」页同时提供手动填写邀请码的入口。基础设计见 [design.md](./design.md)，多人群组见 [multi-groups.md](./multi-groups.md)。

## 1. 模块划分：邀请码由 invites 服务生成与校验，接受动作复用联系人、群组服务

```text
apps/server/gam_server/
  services/invites.py     # 生成邀请码、校验有效期与次数、接受邀请
  routers/invites.py      # 生成邀请、查询邀请信息、接受邀请、链接打开页
  models.py               # 新增 invites 表
  services/contacts.py    # 联系人邀请复用：建立双向联系人与一对一群组
  services/groups.py    # 群组邀请复用：写入成员行、系统消息、推送 group.updated
apps/plugin/src/client/
  store.ts                # 启动时读取链接参数中的邀请码；自动接受、成功后进入会话
  components/contacts.tsx # 填写邀请码
  components/group.tsx  # 生成邀请链接、复制、填写邀请码加入群组
```

| 模块 | 职责 | 不负责 |
| --- | --- | --- |
| `invites` 服务 | 生成码、校验有效期与剩余次数、接受后写使用记录、返回落地结果 | 建立联系人或成员关系（调用现有服务） |
| 群组 / 联系人服务 | 实际的成员关系、系统消息、推送 | 邀请码本身 |
| 插件 `store` | 从链接读取邀请码、调用接受接口、按结果打开会话 | 校验 |

## 2. 数据流：链接先确认账号，再接受邀请

| 场景 | 流程 |
| --- | --- |
| 生成邀请 | 「群组信息」中管理者生成链接；「联系人」页任何人都可为自己的联系人邀请生成链接 → `POST /api/invites {kind, groupId?}` → 返回 `url` 与 `code` |
| 打开链接（未登录） | 浏览器访问 `/invite/<code>` → 页面调用 `GET /api/invites/{code}` 校验并展示邀请人与用途 → 给出「在 DSH 中打开」说明：把邀请码或链接交给 DSH Web 地址（`?gam_invite=<code>`）或复制到插件的邀请码输入框 |
| 打开链接（已登录） | 同一浏览器已安装插件时，插件启动读取 `?gam_invite=<code>` → `POST /api/invites/{code}/accept` → 按结果进入会话 |
| 首次使用 | 新用户没有账号 → 插件自动创建账号 → 接受邀请 → 成为联系人 / 加入群组 |
| 邀请已满或过期 | 接受返回 400，插件显示原因；邀请码保留在本地以便用户重试或联系邀请人 |
| 使用计数 | 每次成功接受在 `invites.used_count` 上加一；达到 `max_uses` 后拒绝 |

客户端读取邀请码后立即从地址栏去掉 `gam_invite` 参数（`history.replaceState`），刷新页面不会重复接受。接受是幂等的：已是联系人、已是群组成员时返回相同结果，不报错。

## 3. 关键数据格式：邀请对象与接受结果

```ts
interface Invite {
  code: string
  kind: 'contact' | 'group'
  /** 群组邀请时被加入的群组；联系人邀请为 null */
  groupId: string | null
  inviter: Member
  /** 展示用：群组邀请时为话题，联系人邀请时为邀请人昵称 */
  title: string
  expiresAt: string
  /** null 表示不限次数 */
  remainingUses: number | null
}

interface InviteLink extends Invite {
  url: string                   // <GAM_PUBLIC_URL>/invite/<code>
}

interface InviteAccepted {
  kind: 'contact' | 'group'
  /** 接受后打开的会话：联系人邀请为一对一会话，群组邀请为该群组 */
  group: GroupFrame
}

// 新增的 WebSocket 帧：联系人邀请被接受时，双方各自收到对方的成员信息
type ServerFrame = { type: 'contact.added'; payload: Member }
```

| 接口 | 权限 | 用途 |
| --- | --- | --- |
| `POST /api/invites` | 登录成员 | `{ kind, groupId? }`，生成邀请链接；群组邀请需要是该群组成员 |
| `GET /api/invites/{code}` | 不需要 token | 邀请信息（`Invite`），供链接页展示与插件预检 |
| `POST /api/invites/{code}/accept` | 登录成员 | 接受邀请，返回 `InviteAccepted`；群组邀请向群组成员推送 `group.updated`，联系人邀请向双方推送 `contact.added` |

`POST /api/invites` 可以带可选字段 `expiresInHours` 与 `maxUses`，默认 7 天、不限次数；上限分别为 30 天与 500 次。

## 4. 存储方案：邀请码表只保存码与限制，使用不单独记录

| 表 | 主要字段 | 约束与说明 |
| --- | --- | --- |
| `invites` | `code`（主键）、`kind`、`group_id`、`inviter_id`、`expires_at`、`max_uses`、`used_count`、`created_at` | `code` 为 10 位小写字母与数字，生成时检查唯一；`max_uses` 为 `NULL` 表示不限次数；接受时 `UPDATE ... SET used_count = used_count + 1 WHERE used_count < max_uses OR max_uses IS NULL RETURNING`，并发下不超发；群组邀请的 `group_id` 外键删除群组时连带删除邀请 |
| `contacts` | 不变 | 联系人邀请复用现有表与流程 |
| `group_members` | 不变 | 群组邀请复用现有表与 `member_added` 系统消息 |

浏览器 `localStorage` 增加一项 `dsh-gam:pendingInvite`：未登录时就打开了链接，插件在创建账号后读取并清空。链接页 `/invite/<code>` 由服务端返回一段静态 HTML，不读取数据库，邀请信息由页面脚本调用 `GET /api/invites/{code}` 获取。

## 5. 不在 V6 范围内

- 二维码、邀请海报、短链服务。
- 邀请来源统计、邀请排行榜。
- 已加入群组的成员再次通过邀请链接进入（幂等返回群组，不做提示）。
