# 本地观察与测试

用浏览器打开 DSH Web 版观察插件界面最快：插件源码改动后会自动重新构建，刷新页面即可看到效果，不需要重启 DSH。V1–V3 的功能用多个互相隔离的浏览器窗口模拟不同用户与设备，进行手动测试。

## 前置条件：插件已链接到 DSH 配置

DSH 配置目录的 `node_modules/` 下需要有指向 `apps/plugin` 的软链接，`web` 与 `desktop` 两个配置都已链接：

```text
~/.dsh/profiles/<profile>/node_modules/dsh-gam -> <仓库>/apps/plugin
```

## 开发时的观察流程：监听构建 + 刷新页面

在仓库根目录开两个终端：

```sh
# 终端 1：监听源码，改动后自动重新构建 apps/plugin/lib/
pnpm --filter dsh-gam dev

# 终端 2：服务端
docker compose -f apps/server/compose.yaml up -d
uv run uvicorn gam_server.main:app --reload --port 8787
```

启动 DSH Web：`dsh --profile web --port 8899`。用终端打印的带 `?token=` 的地址打开浏览器，点击左侧栏的 **Gam** 图标。

改动后的生效方式：

| 改动范围 | 生效方式 |
| --- | --- |
| 插件界面（`apps/plugin/src/client/**`） | 等终端 1 显示构建完成，按 `Cmd+R` 刷新页面 |
| 服务端（`apps/server/**`） | `--reload` 自动重启，界面不用动 |
| `package.json`、`cordis.patch.yml`、宿主端 `src/index.ts` | 重启 DSH Web |

页面异常时打开开发者工具（`Cmd+Opt+I`）查看 Console：插件注册阶段抛出的错误会被宿主吞掉，页面上没有任何提示。

## 手动测试：多个隔离的浏览器窗口

账号保存在浏览器 localStorage（键 `dsh-gam:session`），两个用户需要两个互相隔离的浏览器窗口：普通窗口 + 无痕窗口，或 Chrome + Safari。两个窗口都打开带 token 的 DSH Web 地址。

1. **自动创建账号**：两个窗口打开 Gam 后各自自动创建账号；在「设置」中把昵称分别改为 Alice、Bob。
2. **加好友**：在 B 的「设置」中复制成员 ID，到 A 的「联系人」中粘贴并发送申请；B 的「联系人」中出现这条申请，点「接受」。
3. **私聊**：A 在联系人列表中点「聊天」并发送消息，B 不刷新即可收到（验证 WebSocket 推送）。
4. **未读数**：B 切到其他侧栏面板后 A 再发消息，B 左侧栏 Gam 图标上出现未读数角标。
5. **断线重连**：停掉 uvicorn，界面底部显示连接断开；重新启动后恢复连接，并补上断线期间的消息。
6. **加载历史消息**：发送超过一页的消息后刷新页面，聊天顶部出现「加载更早消息」。
7. **换设备登录（V3）**：A 在「设置 → 登录方式」填写邮箱并绑定；再开一个隔离窗口 C，填写同一邮箱，C 切换到 Alice 的账号并看到全部联系人与历史消息；C 中阅读消息后 A 的未读数同步清零。GitHub 登录需要先按 [login.md](./login.md) 第 4 节配置 OAuth App。

## 单独测试服务端：接口文档页面

打开 <http://localhost:8787/docs>，这是 FastAPI 自动生成的接口文档页面，可以直接调用注册、好友申请、发消息等接口，不经过插件界面。

## 桌面端：刷新窗口

`desktop` 配置链接的是同一份源码。构建完成后在 DSH 桌面端按 `Cmd+R` 刷新窗口，或重启应用。
