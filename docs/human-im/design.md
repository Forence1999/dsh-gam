# 人与人 IM 设计：浏览器直连中心服务端，PostgreSQL 保存全部数据

**结论**：人与人 IM 由两部分组成：DSH 插件的浏览器端负责界面与本地状态，经 HTTP 发起全部请求、经 WebSocket 接收推送；中心服务端（FastAPI）负责账号、联系人、项目与消息，数据全部保存在 PostgreSQL。插件宿主端（Node）暂不承担功能，留给以后的 Agent 成员。数据格式按 [human-im-roadmap.md](../human-im-roadmap.md) 第 2 节的成员 / 项目模型设计，技术栈见 [tech-stack.md](../tech-stack.md)，V3 的账号与登录见 [login.md](./login.md)。

## 1. 模块划分：插件只做界面与状态，业务规则全部在服务端

```text
apps/plugin/src/
  index.ts            # 宿主端入口：空 apply，以后接入 Agent 成员
  protocol.ts         # 与服务端共享的数据格式（TypeScript）
  client/
    index.ts          # 浏览器端入口：注册左侧栏图标与主面板
    api.ts            # HTTP 请求：附带 token，解析错误
    connection.ts     # WebSocket 推送通道：认证、断线重连
    store.ts          # 状态与操作：账号、联系人、申请、项目、消息
    components/       # 界面组件：账号创建页、会话列表、联系人、聊天窗口、设置与登录方式
apps/server/gam_server/
  routers/            # 接口层：解析参数、调用服务、推送帧
  services/           # 业务层：accounts、contacts、projects、messages
  models.py           # 存储层：PostgreSQL 表结构
  schemas.py          # 数据格式（Pydantic），与 protocol.ts 一一对应
  hub.py              # 在线连接表：按成员推送帧
```

| 模块 | 职责 | 不负责 |
| --- | --- | --- |
| 插件浏览器端 | 渲染界面；保存 token 与服务端地址；维护内存中的列表与消息；收到推送后更新状态 | 任何业务校验；消息持久化 |
| 插件宿主端 | 被 DSH 加载，使浏览器端可用 | 暂无功能 |
| 服务端接口层 | HTTP 路由与 WebSocket 通道；写操作成功后向相关成员推送帧 | 业务规则 |
| 服务端业务层 | 好友申请状态流转、项目成员校验、消息序号分配、已读位置 | HTTP 与推送细节 |
| 服务端存储层 | 表结构与约束（唯一性、外键） | — |

浏览器端直连服务端、宿主端不转发，原因是：DSH 的类型化 Remote 接口依赖仓库内的代码生成，0.2.2 与 0.2.3 之间变动大；DSH 官方的 Schedule 界面插件同样采用「宿主端空 apply、功能全在浏览器端」的结构。

## 2. 数据流：写操作走 HTTP，结果经 WebSocket 推送给相关成员

所有写操作都是「HTTP 请求 → 服务端事务提交 → 推送帧给相关成员 → 各浏览器更新状态」，发送方也通过推送帧或 HTTP 响应得到结果，以消息 `id` 去重。

| 场景 | 流程 |
| --- | --- |
| 首次使用 | 自动 `POST /api/accounts` → 返回成员与 token → 浏览器保存到 `localStorage`；绑定与登录见 [login.md](./login.md) |
| 建立连接 | 打开 WebSocket `/ws` → 发送 `auth` 帧 → 服务端回复 `ready` → 浏览器重新拉取联系人、申请与项目列表 |
| 添加联系人 | A 输入 B 的成员 ID → `POST /api/contact-requests` → 双方收到 `contactRequest.updated`（pending）→ B 同意 → 服务端建立双向联系人与一对一项目 → 双方收到 `contactRequest.updated`（accepted）→ 重新拉取联系人与项目 |
| 发送消息 | `POST /api/projects/{id}/messages` → 服务端在一个事务内递增项目 `last_seq`、写入消息、前移发送者已读位置 → 项目全部成员收到 `message.created` |
| 接收消息 | 收到 `message.created` → 追加到对应项目的消息列表、更新会话列表顺序与未读数；项目不在列表中时重新拉取项目列表 |
| 打开会话 | `GET /api/projects/{id}/messages` 取最近 50 条，向上滚动用 `before` 翻页 → `POST /api/projects/{id}/read` 上报已读位置 |
| 离线补齐 | 重连收到 `ready` 后重新拉取项目列表（含最新 `lastSeq` 与未读数）；当前打开的会话用 `after=<本地最大 seq>` 补齐缺失消息 |

## 3. 关键数据格式：成员、项目、消息三类对象

接口 JSON 统一使用 camelCase；完整定义在 `apps/plugin/src/protocol.ts`，服务端 `schemas.py` 与之对应。

```ts
interface Member { id: string; kind: 'human'; displayName: string }

interface Message {
  id: string
  projectId: string
  seq: number                                  // 项目内单调递增
  senderId: string
  content: { type: 'text'; text: string }      // 以后加入图片、文件、任务等类型
  createdAt: string
}

interface Project {
  id: string
  kind: 'direct' | 'group'                     // V4 起才有 group
  topic: string | null
  members: Member[]
  lastSeq: number
  lastReadSeq: number                          // 未读数 = lastSeq - lastReadSeq
  lastMessage: Message | null
}

interface ContactRequest {
  id: string
  from: Member
  to: Member
  status: 'pending' | 'accepted' | 'rejected'
  createdAt: string
}

// WebSocket 帧：每帧都是 { type, payload }
type ClientFrame = { type: 'auth'; payload: { token: string } }
type ServerFrame =
  | { type: 'ready'; payload: Me }              // Me 及 V3 新增的帧见 login.md
  | { type: 'message.created'; payload: Message }
  | { type: 'contactRequest.updated'; payload: ContactRequest }
```

HTTP 接口（除注册外都需要 `Authorization: Bearer <token>`）：

| 接口 | 用途 |
| --- | --- |
| `POST /api/accounts` | 创建账号，返回 `{ member, token }`；其他账号接口见 [login.md](./login.md) |
| `GET /api/members/{id}` | 按 ID 查询成员 |
| `GET /api/contacts` | 联系人列表 |
| `GET /api/contact-requests`、`POST /api/contact-requests` | 待处理申请列表、发送申请 |
| `POST /api/contact-requests/{id}/accept`、`/reject` | 同意、拒绝申请 |
| `GET /api/projects` | 项目列表，按最新活动倒序 |
| `GET /api/projects/{id}/messages?after=&before=&limit=` | 消息历史与补齐 |
| `POST /api/projects/{id}/messages`、`POST /api/projects/{id}/read` | 发送消息、上报已读位置 |

## 4. 存储方案：PostgreSQL 保存全部业务数据，浏览器只保存 token

| 位置 | 内容 |
| --- | --- |
| PostgreSQL | 全部业务数据，表结构见下 |
| 浏览器 `localStorage` | 服务端地址、成员信息与 token；消息不做本地缓存，每次从服务端拉取 |
| 服务端进程内存 | 在线连接表（成员 ID → WebSocket 连接） |

| 表 | 主要字段 | 约束与说明 |
| --- | --- | --- |
| `accounts` | `id` | 登录主体；绑定的手机号、邮箱、GitHub 见 [login.md](./login.md) |
| `account_tokens` | `token_hash`、`account_id` | 只存 token 的 SHA-256；一个账号可有多个 token（多设备） |
| `members` | `id`、`account_id`、`kind`、`display_name` | 收发消息的主体；每个账号一个 `human` 成员 |
| `projects` | `id`、`kind`、`topic`、`direct_key`、`last_seq` | `direct_key`（两个成员 ID 排序后拼接）唯一，保证同一对成员只有一个一对一项目 |
| `project_members` | `project_id`、`member_id`、`last_read_seq` | 主键 `(project_id, member_id)`；未读数由 `last_seq - last_read_seq` 计算 |
| `messages` | `id`、`project_id`、`seq`、`sender_id`、`content`（JSONB） | `(project_id, seq)` 唯一；`seq` 由 `UPDATE projects SET last_seq = last_seq + 1 ... RETURNING` 在同一事务内分配 |
| `contacts` | `owner_id`、`contact_id` | 双向各一行 |
| `contact_requests` | `id`、`from_id`、`to_id`、`status` | 同一对成员同时只有一条 `pending`；对方已向自己发出申请时，新申请直接视为同意 |

当前阶段的两项简化，到对应条件时替换：

- **建表**：服务启动时按 ORM 模型自动建表；首次部署生产环境前改用 Alembic 迁移。
- **单实例**：在线连接表保存在进程内存，只支持一个服务实例；部署多个实例时在 `hub.py` 中接入 Redis 发布订阅，调用方不变。
