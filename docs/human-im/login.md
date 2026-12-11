# 账号与登录（V3）：首次打开自动创建账号，绑定手机号、邮箱或 GitHub 后可在其他设备登录

**结论**：插件首次打开时自动创建账号，不需要填写任何信息；界面提示用户绑定手机号、邮箱或 GitHub。「绑定」与「登录」是同一个操作：该身份未被使用时绑定到当前账号，已属于其他账号时本设备切换到那个账号。手机号与邮箱直接填写、不发验证码；GitHub 用 OAuth 授权，插件通过轮询拿到结果。联系人、项目与消息本来就保存在服务端，同一账号在多台设备登录后看到相同数据；V3 只补充已读位置与个人资料变化的推送。IM 部分的设计见 [design.md](./design.md)。

## 1. 模块划分：身份归属判断集中在服务端 identities 模块

```text
apps/server/gam_server/
  routers/accounts.py     # 创建账号、查询与修改自己、退出登录
  routers/auth.py         # 绑定手机号或邮箱、GitHub 登录会话、回调与轮询
  services/accounts.py    # 创建账号、修改昵称、签发与吊销 token
  services/identities.py  # 手机号与邮箱格式规整；身份归属判断：绑定到当前账号或切换到已有账号
  services/github.py      # GitHub OAuth：登录会话、用 code 换取用户信息、轮询结果
apps/plugin/src/client/
  store.ts                # 自动创建账号、绑定身份、GitHub 轮询、切换账号
  components/account.tsx  # 设置页的「登录方式」：绑定状态、手机号与邮箱输入、GitHub 授权等待
```

| 模块 | 职责 | 不负责 |
| --- | --- | --- |
| `identities` | 按「身份 → 账号」决定绑定或切换账号，切换时为目标账号签发 token、吊销本设备旧 token | 获取 GitHub 用户信息 |
| `github` | 创建登录会话、处理回调、获取 GitHub 用户 ID 与用户名、返回一次轮询结果 | 账号归属 |
| 插件 `store` | 没有账号时调用创建接口；提交身份并轮询 GitHub 结果；切换账号时替换 token、清空数据并重连 | 任何归属判断 |

## 2. 数据流：每次绑定都走同一条归属判断

### 2.1 归属判断：身份未被使用就绑定，属于其他账号就切换

| 提交的身份 | 结果 |
| --- | --- |
| 未被任何账号使用，当前账号没有同类身份 | `bound`：绑定到当前账号 |
| 未被任何账号使用，当前账号已有同类身份 | 报错：每类身份只能绑定一个，不支持换绑 |
| 已属于当前账号 | `bound`：不做改动 |
| 已属于其他账号 | `switched`：为该账号签发新 token，吊销本设备旧 token；本设备切换到该账号 |

当前账号没有绑定任何身份且已有联系人或项目时，设置页提示：若切换到其他账号，当前账号的数据将无法再访问。V3 不合并两个账号的数据。

手机号与邮箱不验证，任何人填写某个已绑定的手机号或邮箱即可登录该账号；生产环境使用前需要加入验证码。

### 2.2 各场景流程

| 场景 | 流程 |
| --- | --- |
| 首次打开 | 本地没有 token → `POST /api/accounts` → 服务端创建账号与默认昵称 `gam-xxxx` → 保存 token → 建立 WebSocket |
| 提示绑定 | `ready` 帧中的身份列表为空时，页面顶部显示绑定提示，点击进入设置页「登录方式」 |
| 手机号 / 邮箱 | 填写 → `POST /api/auth/identities` → 规整格式（手机号 E.164、邮箱小写）→ 归属判断 → 返回 `AuthResult` |
| GitHub | `POST /api/auth/github` 创建登录会话 → 插件打开返回的授权地址 → 用户在 GitHub 授权 → GitHub 跳转到 `GET /api/auth/github/callback` → 服务端换取 GitHub 用户 ID、做归属判断、把结果写入登录会话，页面提示回到 DSH → 插件每 2 秒 `GET /api/auth/github/{id}`，拿到 `AuthResult` 后停止 |
| 切换账号 | `AuthResult.outcome` 为 `switched` → 插件保存新 token、清空内存数据、重连 WebSocket，重新拉取联系人与项目 |
| 多设备同步 | 联系人、项目、消息从服务端拉取，无需额外处理；上报已读位置后向自己所有连接推送 `project.read`；修改昵称或绑定身份后向自己所有连接推送 `me.updated`，修改昵称时再向同项目成员推送 `member.updated` |
| 退出登录 | `DELETE /api/session` 吊销本设备 token → 清空本地数据 → 按「首次打开」自动创建新账号 |
| 更换服务端 | 设置页修改服务端地址 → 按「退出登录」处理，在新服务端上创建账号 |

GitHub 授权采用回调加轮询而不是弹窗 `postMessage`：DSH 桌面端可能在系统浏览器中打开授权页，此时授权页无法把结果传回插件页面，而轮询在 Web 版与桌面端行为一致。插件打开授权页的同时显示授权地址链接，浏览器拦截弹窗时可手动点击。登录会话绑定发起它的账号，轮询需要该账号的 token，其他人知道会话 ID 也拿不到结果。

## 3. 关键数据格式：身份、个人信息与绑定结果

在 [design.md](./design.md) 第 3 节的基础上增加以下类型，完整定义在 `apps/plugin/src/protocol.ts`：

```ts
interface Identity {
  provider: 'phone' | 'email' | 'github'
  value: string                                // 手机号（E.164，如 +8613800000000）、小写邮箱、GitHub 用户名
}

interface Me { member: Member; identities: Identity[] }

interface AuthResult {
  outcome: 'bound' | 'switched'
  me: Me
  token: string | null                         // 只在 switched 时返回，为目标账号在本设备的新 token
}

interface GithubAuthStatus {
  status: 'pending' | 'failed' | 'completed'
  reason: string | null                        // failed 时的原因
  result: AuthResult | null                    // completed 时的结果
}

// 新增与变更的 WebSocket 帧
type ServerFrame =
  | { type: 'ready'; payload: Me }             // 原为 Member
  | { type: 'me.updated'; payload: Me }
  | { type: 'member.updated'; payload: Member }
  | { type: 'project.read'; payload: { projectId: string; lastReadSeq: number } }
  // 以及 design.md 中已有的 message.created、contactRequest.updated
```

| 接口 | 用途 |
| --- | --- |
| `POST /api/accounts` | 首次打开时自动调用，不需要参数，返回 `{ member, token }` |
| `GET /api/me`、`PATCH /api/me` | 查询自己（返回 `Me`）、修改昵称 |
| `DELETE /api/session` | 退出登录，吊销本设备 token |
| `POST /api/auth/identities` | `{ provider: 'phone' \| 'email', value }`，返回 `AuthResult` |
| `POST /api/auth/github` | 创建 GitHub 登录会话，返回 `{ id, authorizeUrl }` |
| `GET /api/auth/github/callback` | GitHub 授权后的跳转地址，由浏览器访问，不需要 token |
| `GET /api/auth/github/{id}` | 轮询登录会话，返回 `GithubAuthStatus`；`completed` 只返回一次 |

除创建账号与 GitHub 回调外，以上接口都需要 `Authorization: Bearer <token>`：每台设备打开插件后总有一个账号。

## 4. 存储方案：新增身份与登录会话两张表

| 表 | 主要字段 | 约束与说明 |
| --- | --- | --- |
| `account_identities` | `provider`、`subject`、`account_id`、`value` | 主键 `(provider, subject)`：一个身份只属于一个账号；`(account_id, provider)` 唯一：每类身份只绑定一个。`subject` 是判断归属用的值：手机号 E.164、小写邮箱、GitHub 数字用户 ID（用户名可改，ID 不变）；`value` 用于显示 |
| `auth_sessions` | `id`、`account_id`、`status`、`result_account_id`、`error`、`expires_at` | GitHub 登录会话：`id` 同时作为 OAuth `state` 参数；`account_id` 为发起账号；`status` 为 `pending`、`completed`、`failed`、`consumed`，插件读取 `completed` 结果后改为 `consumed`；有效期 10 分钟 |

`accounts`、`members`、`account_tokens` 表结构不变：一个账号仍只有一个 `human` 成员，每台设备各持一个 token。

服务端新增配置，写在 `.env`（模板见仓库根目录 `.env.example`）：

| 变量 | 说明 |
| --- | --- |
| `GAM_PUBLIC_URL` | 服务端对外地址，GitHub 回调地址为 `<GAM_PUBLIC_URL>/api/auth/github/callback`；本地为 `http://localhost:8787` |
| `GAM_GITHUB_CLIENT_ID`、`GAM_GITHUB_CLIENT_SECRET` | GitHub OAuth App 的凭证；未配置时 GitHub 登录接口返回 503，手机号与邮箱不受影响 |

## 5. 不在 V3 范围内

- 手机号与邮箱的验证码。
- 解绑与换绑身份。
- 合并两个账号的数据。
