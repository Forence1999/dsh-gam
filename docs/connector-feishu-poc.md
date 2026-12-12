# 飞书 Connector PoC：Gam 侧已运行通过，飞书侧待填写应用凭据后运行

**结论**：飞书 Connector 成员的最小 PoC 已写完，Gam 侧在本机运行通过。服务端没有改动：用普通账号注册了 Connector 成员，并创建了群组与邀请码。飞书 Python SDK 的长连接不能和 asyncio 主循环放在同一线程，这一点已从 SDK 源码确认，PoC 改为在独立线程中运行长连接。飞书侧的四项验证（双向转发、循环过滤、断线补发、重启去重）要等飞书应用创建并填写凭据后才能运行，结果待补充。

方案见 [connector-member.md](./connector-member.md)。PoC 脚本位于 `tmp/feishu-connector-poc/poc.py`，`tmp/` 不入库，本文记录复现所需的全部关键细节。

## 1. 验证范围：文本双向转发，服务端零改动

| 验证项 | 期望结果 |
| --- | --- |
| 长连接与 asyncio 共存 | 飞书长连接在独立线程运行，事件交回主循环处理，两边互不阻塞 |
| 双向转发 | 已绑定飞书群中的文本消息出现在 Gam 群组；Gam 群组中的文本消息出现在所有已绑定的飞书群 |
| 循环过滤 | 机器人发到飞书的消息不会转回 Gam；Connector 发到 Gam 的消息不会转回飞书 |
| 断线补发与重启去重 | Gam 推送通道断开期间的消息在重连后补发到飞书；转发进程重启后，飞书重复投递的消息不会再次转发 |

PoC 相对正式方案的简化：

| 正式方案 | PoC 做法 |
| --- | --- |
| `kind = 'connector'` 成员与成员级 token | 调用 `POST /api/accounts` 注册普通账号，昵称改为「飞书」 |
| 消息的 `origin` 字段 | 正文前缀 `名字（飞书）：` |
| `connector_bindings`、`connector_message_links` 表 | 同目录 `state.json` 保存绑定的飞书群、Gam 消息游标与最近 1000 个飞书消息 id |
| 绑定码 | 在飞书群中发送 `/bind`、`/unbind` |

一个 Gam 群组可以绑定多个飞书群：任一已绑定飞书群的消息都转入 Gam 群组，Gam 群组的消息发到全部已绑定飞书群，但飞书群之间不互相转发。

## 2. 实现要点：长连接在独立线程运行，Gam 侧走成员接口

**飞书长连接的线程模型**：`lark-oapi` 1.9.0 有三个特点，见 `lark_oapi/ws/client.py`：

- 模块导入时就把一个事件循环赋给模块级变量 `loop`（第 35–38 行）。
- `start()` 用这个 `loop` 执行 `run_until_complete`，并一直阻塞（第 184–199 行）。
- 事件回调在这个循环中同步执行（第 338–380 行）。

因此 PoC 的处理方式如下：

1. 新建线程，在线程内创建新的事件循环，并赋给 `lark_oapi.ws.client.loop`，再调用 `start()`。
2. 事件回调只调用 `asyncio.run_coroutine_threadsafe(...)`，把事件交给主循环处理后立即返回，不阻塞 SDK 向飞书确认收到事件。
3. 主循环发送飞书消息时使用 SDK 的异步接口 `client.im.v1.message.acreate`。

**飞书到 Gam 的处理顺序**：

1. 丢弃 `sender_type == 'app'` 或发送者为机器人自身 open_id 的消息。机器人 open_id 通过 `GET /open-apis/bot/v3/info` 获取，响应可能放在 `bot` 或 `data` 字段下，两种都要解析。
2. 按飞书 `message_id` 去重；记录写入 `state.json`，重启后仍然有效。
3. 把消息转为纯文本：
   - `text` 消息中 @ 机器人的占位符删除，@ 其他人的占位符替换为「@名字」。
   - `post` 消息展开 `text`、`a`、`md`、`at`、`img` 元素。
   - 其他类型的消息转为「[类型 消息，PoC 暂不支持]」。
4. 文本为 `/bind` 或 `/unbind` 时，更新绑定的飞书群并回复确认；未绑定的飞书群中其他消息忽略。
5. 发送者名字通过 `im.v1.chat_members.get` 分页读取群成员并缓存，取不到时用 open_id。
6. 以 Connector 成员身份调用 `POST /api/groups/{id}/messages` 发到 Gam。

**Gam 到飞书的处理顺序**：

1. Connector 连接 `/ws`，发送 `auth` 帧。每次收到 `ready` 帧，先用 `GET /api/groups/{id}/messages?after=<游标>` 补拉断线期间的消息，再处理实时的 `message.created` 帧。
2. 每处理一条消息都前移游标 `gam_seq` 并写入 `state.json`。补拉与实时处理由同一把锁串行执行，同一条消息不会被两边各发一次。
3. 跳过 Connector 自己发送的消息与 `system` 消息；发送者名字通过 `GET /api/members/{id}` 读取并缓存。
4. 用 `msg_type: post` 的 `md` 元素发送到每个已绑定的飞书群，格式为 `**名字**：正文`，正文截断到 9000 字。

## 3. 运行步骤：先在 Gam 侧执行 setup，再填写飞书凭据并运行 run

前置条件：

- 本机 Gam 服务端运行中，启动方式见 [human-im/local-testing.md](./human-im/local-testing.md)。
- 飞书开放平台中创建企业自建应用，并完成以下配置：
  1. 开启机器人能力。
  2. 开通权限 `im:message:send_as_bot`、`im:message.group_at_msg:readonly`、`im:message.group_msg`、`im:chat.members:read`。
  3. 事件订阅选择「使用长连接接收事件」，添加 `im.message.receive_v1`。
  4. 发布版本。
- 仓库根目录 `.env` 中填写 `FEISHU_APP_ID`、`FEISHU_APP_SECRET`；Gam 地址默认为 `http://localhost:8787`，可用 `GAM_POC_URL` 覆盖。

在仓库根目录执行：

```sh
# 注册 Connector 账号、创建 Gam 群组并打印群组邀请码；在 Gam 界面填写邀请码加入群组
uv run --with lark-oapi python tmp/feishu-connector-poc/poc.py setup
# 启动转发；把机器人拉进飞书群后，在群里发送 /bind
uv run --with lark-oapi python tmp/feishu-connector-poc/poc.py run
```

`lark-oapi` 通过 `uv run --with` 临时引入，没有写入 `pyproject.toml`。

## 4. 运行结果：Gam 侧通过，飞书侧四项验证待运行

| 项目 | 结果 | 依据 |
| --- | --- | --- |
| SDK 线程模型 | 已确认：长连接需要在独立线程运行 | `lark_oapi/ws/client.py` 第 35–38、184–199 行 |
| 脚本加载 | 通过：`lark-oapi` 1.9.0 安装后，`poc.py --help` 正常列出 `setup` 与 `run` | 2026-12-12 本机运行 |
| Gam 侧 setup | 通过：Connector 成员 `d740043b-bedb-464f-bc58-adf2a1ac44f3`，群组「飞书互通 PoC」`88c5f020-8a7c-447c-9312-f6000ef7d0d7`，邀请码 `2pc7gqy49d` | 2026-12-12 本机运行 |
| 长连接与 asyncio 共存 | 待运行 | 需要飞书应用凭据 |
| 双向转发 | 待运行 | 同上 |
| 循环过滤 | 待运行 | 同上 |
| 断线补发与重启去重 | 待运行 | 同上 |

## 5. 待运行的测试用例

| 用例 | 操作 | 期望结果 |
| --- | --- | --- |
| 绑定 | 把机器人拉进飞书群，发送 `/bind` | 机器人回复「已绑定到 Gam 群组」，`state.json` 的 `chats` 中出现该群 `chat_id` |
| 飞书到 Gam | 飞书群中普通发言（不 @ 机器人），以及一条带 @ 的发言 | Gam 群组出现「名字（飞书）：正文」；@ 机器人的部分被删除，@ 其他人显示为「@名字」 |
| Gam 到飞书 | Gam 群组中发言 | 飞书群出现「**名字**：正文」 |
| 循环过滤 | 观察以上两条 | 机器人发到飞书的消息没有转回 Gam，Connector 发到 Gam 的消息没有转回飞书 |
| 断线补发 | 停止 `run`，在 Gam 群组发言后重新启动 `run` | 重启后把停止期间的 Gam 消息补发到飞书，每条只发一次 |
| 重启去重 | 记录一条已转发的飞书 `message_id`，重启 `run` | 飞书重复投递该消息时日志显示「已跳过」，Gam 中没有重复消息 |
| 未绑定群 | 在未发送 `/bind` 的飞书群中发言 | 日志显示「未绑定，忽略消息」 |
