# 群组编排：一个群组一个编排会话，Skill 成员作为子 Agent 被选择并执行

**结论**：用户向群组发一条消息后，由发消息一方 DSH 中的「群组编排会话」决定由哪些 Skill 成员回应，再让每个被选中的成员在独立子会话中执行，最后由编排会话汇总成成员各自的回复。选择、执行、汇总都在同一个 DSH 进程内完成；Gam 服务端只保存 Skill 成员和消息，不参与编排。

## 1. 模块划分：服务端存成员，插件宿主做编排，插件客户端触发

| 模块 | 位置 | 职责 |
| --- | --- | --- |
| Skill 成员存储 | `apps/server/gam_server/services/skills.py` | 创建 Skill 成员、读取 Skill 正文、把成员加入群组 |
| Skill 成员接口 | `apps/server/gam_server/routers/skills.py` | `POST /api/groups/{id}/skill-members` 等接口 |
| 编排会话 | `apps/plugin/src/orchestrator.ts` | 每个群组一个根会话；挂载 `delegate` 与 `publish` 两个工具 |
| 成员会话 | `apps/plugin/src/member-session.ts` | 每个「群组 × Skill 成员」一个子会话；注入 Skill 正文并限制工具 |
| 编排接口 | `apps/plugin/src/orchestrate.ts` | `POST /gam/orchestrate`：输入群组、成员名单、最近消息，返回成员回复 |
| 触发与回发 | `apps/plugin/src/client/store.ts` | 发送消息后调用编排接口，再以各成员身份把回复发回群组 |

编排只由发消息一方执行，同一条消息不会因为群组里有多个在线成员而重复编排。

## 2. 数据流：一条群消息依次经过存库、编排、子会话、汇总、回发

```text
用户发送消息
  │  ① 客户端 POST /api/groups/{id}/messages，服务端存库并广播
  ▼
客户端检查群组是否有 Skill 成员、消息是否 @ 了人
  │  ② 有成员且未显式 @：POST /gam/orchestrate
  ▼
插件宿主（编排会话，每个群组一个根会话）
  │  ③ 把成员名单与最近 N 条消息交给编排模型
  │  ④ 编排模型调用 delegate(members, instruction)
  ▼
成员子会话（每个「群组 × Skill 成员」一个，可并行）
  │  ⑤ 以 Skill 正文为人设执行，读取或写入群组 Project 目录
  │  ⑥ 回复文本回到 delegate 工具结果
  ▼
编排会话
  │  ⑦ 编排模型调用 publish([{ member, text }]) 产出最终回复
  ▼
插件宿主返回 replies
  │  ⑧ 客户端逐条 POST 消息，`memberId` 为对应 Skill 成员
  ▼
服务端存库并广播，群组中所有人看到成员回复
```

显式 @ 某个成员时不经过编排，直接把消息投递给该成员的子会话。

## 3. 关键数据结构

### 3.1 服务端存储

`members.kind` 增加 `skill`；Skill 正文单独存表，不放进消息。

| 表 | 字段 | 说明 |
| --- | --- | --- |
| `members` | `id`、`kind`、`display_name` | 既有表，`kind` 取值增加 `skill` |
| `skill_members` | `member_id`（主键）、`author_id`、`name`、`content`、`created_at` | `content` 为 Skill Markdown 正文；`author_id` 为把成员加入群组的人 |

Skill 正文保存在服务端，调用方按需读取；成员本身仍通过 `group_members` 加入群组，权限校验与人类成员一致。

### 3.2 编排接口

```ts
/** POST /gam/orchestrate 的请求。 */
export interface OrchestrateRequest {
  /** 群组；一对一会话也是一个群组。 */
  group: { id: string; title: string }
  /** 群组中的 Skill 成员；content 为 Skill 正文。 */
  members: { id: string; name: string; content: string }[]
  /** 群组最近的消息，按时间升序。 */
  history: { sender: string; text: string }[]
  sender: string
  text: string
  /** 指定模型路由；省略时使用 DSH 默认模型。 */
  route?: { provider: string; model: string }
}

/** 编排结果：每个被选中成员的回复。 */
export interface OrchestrateReply {
  /** 按编排顺序排列；`memberId` 为空表示编排者本人的说明。 */
  replies: { memberId: string | null; text: string }[]
  /** 本轮实际参与的成员 id。 */
  selected: string[]
}
```

### 3.3 会话标识

| 会话 | id | 归属 |
| --- | --- | --- |
| 编排会话 | `gam-orch-` + `sha256(群组 id)` 前 32 位 | 群组 Project |
| 成员会话 | `gam-` + `sha256(群组 id#成员 id)` 前 32 位 | 同一群组 Project |

同一群组的所有会话共享一个 Project 目录，因此成员之间可以读写同一批文件；不同群组之间目录隔离。

### 3.4 编排会话的工具

| 工具 | 参数 | 行为 |
| --- | --- | --- |
| `delegate` | `members: string[]`、`instruction: string` | 为每个成员并行执行一个子会话回合，返回各成员的回复 |
| `publish` | `replies: { member: string; text: string }[]` | 记录最终回复，结束本轮编排 |

两个工具都是 Agent 作用域注册，只对编排会话可见。`publish` 是编排结束的唯一出口：编排模型没有调用它时，宿主返回空结果并记录日志。

## 4. 存储方案：沿用 DSH 的本机 Project 与会话布局

| 数据 | 位置 |
| --- | --- |
| 群组 Project 目录 | `$DSH_HOME/data/gam/groups/<群组 id>/` |
| Project 登记 | `$DSH_HOME/storages/workspace.json` |
| 编排会话与成员会话 | `$DSH_HOME/sessions/<按 Project 路径编码>/<会话 id>/session.v4.jsonl.zstd` |
| Skill 正文 | Gam 服务端 `skill_members.content`，客户端读取后随编排请求下发 |

会话与 Project 只保存在调用方本机，与第 5 节 PoC 的存储方式一致。

## 5. 已知限制

- **多人调用同一成员会各存一份**：编排与子会话都在调用方本机，两名成员分别发消息时各自得到独立的会话与 Project 目录。多人群组中的 Skill 回复需要以「本次调用者的本机结果」为准。
- **编排会话累积全群消息**：根会话上下文随群组活跃度增长，依赖 DSH 的上下文压缩；成员会话只装自己的历史。
- **延迟为三段**：编排选择、成员执行、汇总各占一段时间，成员并行执行时总延迟约为三段之和。
