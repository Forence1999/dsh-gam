# human-im

人与人 IM 的模块设计、数据流、数据格式与存储方案，以及本地观察与测试方法。版本划分见 [../human-im-roadmap.md](../human-im-roadmap.md)。

## 文件

- [design.md](./design.md)：IM 设计：插件浏览器端直连中心服务端的模块划分、主要场景的数据流、成员 / 项目 / 消息数据格式与接口、PostgreSQL 表结构。
- [login.md](./login.md)：V3 账号与登录：首次打开自动创建账号，绑定手机号、邮箱或 GitHub 后在其他设备登录，以及多设备同步。
- [local-testing.md](./local-testing.md)：本地观察插件界面的开发流程（监听构建 + 刷新 DSH Web），以及 V1–V3 手动测试步骤。
