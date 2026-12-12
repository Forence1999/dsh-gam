# 人与人 IM 递进开发版本：从一对一纯文本开始，逐版扩展到多人群组

**结论**：人与人 IM 拆成 6 个递进版本。V1 只实现两人之间的纯文本实时消息，之后每版增加一类能力：联系人与会话列表、正式登录、多人群组、消息表达、邀请传播。每个版本都能单独安装使用。数据模型从 V1 起按 Overview 的「成员 / 群组」设计：一对一会话是只含两个成员的群组，消息发送方是成员，后续加入 Agent、Skill / 插件、Connector 成员时不迁移数据。产品范围以 [overview.md](overview.md) 为准，功能细节参考 [feishu-im-features.md](feishu-im-features.md)。

## 1. 版本路线：每版只增加一类能力

| 版本          | 新增能力                                                                                               | 完成标准                     |
| ----------- | -------------------------------------------------------------------------------------------------- | ------------------------ |
| V1 一对一纯文本   | 插件首次启动时向服务端注册临时账号，获得成员 ID 并保存在 `ctx.storage`；输入对方成员 ID 发起一对一会话；发送纯文本，双方在线时实时收到；服务端保存消息，重新打开会话可看到历史 | 两台 DSH 实例上的用户互相收发文本      |
| V2 联系人与会话列表 | 添加联系人（申请、同意）；联系人列表；会话列表按最新消息排序；未读数；离线期间的消息在上线后补齐                                                   | 不再手动输入成员 ID，离线期间的消息不丢失   |
| V3 正式登录     | 首次打开自动创建账号，绑定手机号、邮箱或 GitHub 后可用它们登录；同一账号在多个 DSH 实例上同步联系人、会话与消息                                     | 在另一台 DSH 实例登录后看到全部联系人与历史 |
| V4 多人群组     | 创建群组并填写话题；管理者邀请联系人加入、移除成员、转让管理；成员列表；退出群组                                                                   | 3 人以上在同一群组中收发消息          |
| V5 消息表达     | 引用回复、Reaction、@ 成员                                                                     | 群组内讨论不需要借助其他 IM          |
| V6 邀请传播     | 邀请链接：新用户通过链接安装插件并登录后，自动成为邀请人的联系人或加入指定群组                                                            | 老用户可以把新用户带进群组            |

各版本设计：V3 登录见 [human-im/login.md](human-im/login.md)，V4 多人群组见 [human-im/multi-groups.md](human-im/multi-groups.md)，V5 消息表达见 [human-im/message-expression.md](human-im/message-expression.md)，V6 邀请见 [human-im/invites.md](human-im/invites.md)。

## 2. 扩展预留：V1 就按成员与群组建模

V1 只实现人与一对一会话，但以下设计从 V1 开始采用，后续版本只增加取值或字段：

- **成员与账号分开**：成员是收发消息的主体，带 `kind` 字段，V1 只有 `human`；以后一个账号可以拥有多个 Agent 成员，`agent`、`skill`、`connector` 成员复用同一套收发接口。
- **会话就是群组**：一对一会话是 `kind: 'direct'`、恰好两个成员的群组；V4 的多人群组是 `kind: 'multi'`，消息、成员关系与未读计算共用同一套逻辑。
- **消息内容按类型区分**：消息带 `content.type`，V1 只有 `text`；V4 加入成员变化的 `system` 类型，以后的任务分配、结果交付与多模态内容都作为新类型加入。
- **群组内递增序号**：每条消息有群组内单调递增的 `seq`，客户端用它排序、去重和补齐离线消息，V2 不需要改协议。
- **WebSocket 消息信封**：插件与服务端之间每帧是 `{ type, payload }`，新功能只增加 `type` 取值。

```ts
interface Member {
  id: string
  accountId: string // 所属账号
  kind: 'human' // 以后加入 'agent' | 'skill' | 'connector'
  displayName: string
}

interface Group {
  id: string
  kind: 'direct' | 'multi' // V1 只用 'direct'
  topic?: string
  memberIds: string[]
}

interface Message {
  id: string
  groupId: string
  seq: number // 群组内单调递增
  senderId: string // Member.id
  content: TextContent | SystemContent      // 两种类型的定义见各版本设计
  createdAt: string
}
```

## 3. 不在本路线内的功能：其他成员类型与群组外能力另行规划

- Agent、Skill / 插件、Connector 成员，以及成员之间的任务分配。
- 公开市场与成员间交易、Channel、导入外部 IM 好友。
- 消息保密方案：「所有信息保密」的实现方式与范围待设计。
- 飞书中的翻译、加急、会话分组与标签、套件联动等，当前不规划。
