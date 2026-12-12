# human-im

人与人 IM 的模块设计、数据流、数据格式与存储方案，以及本地观察与测试方法。版本划分见 [../human-im-roadmap.md](../human-im-roadmap.md)。

## 文件

- [design.md](./design.md)：IM 设计：插件浏览器端直连中心服务端的模块划分、主要场景的数据流、成员 / 群组 / 消息数据格式与接口、PostgreSQL 表结构。
- [login.md](./login.md)：V3 账号与登录：首次打开自动创建账号，绑定手机号、邮箱或 GitHub 后在其他设备登录，以及多设备同步。
- [multi-groups.md](./multi-groups.md)：V4 多人群组：创建群组、邀请与移除成员、管理者转让、退出群组。
- [message-expression.md](./message-expression.md)：V5 消息表达：引用回复、Reaction、@ 成员。
- [invites.md](./invites.md)：V6 邀请传播：联系人邀请与群组邀请链接的生成、打开与接受。
- [local-testing.md](./local-testing.md)：本地观察插件界面的开发流程（监听构建 + 刷新 DSH Web），以及 V1–V6 手动测试步骤。
