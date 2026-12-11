# DeepSeek Harness 生态：Agent 间与人机交互的基础机制由官方提供，A2A 与 IM 对话由社区插件补齐

**结论**：DeepSeek Harness（简称 dsh 或 DSH）是 DeepSeek 开源的 Agent Harness，所有模块都以插件实现。截至 2026-11-25：

- **Agent 与 Agent**：官方提供子智能体和 Agent Teams；A2A 协议支持全部来自社区插件，官方文档中没有 A2A。
- **Agent 与人**：官方提供审批、提问和 action-cards；在 IM 中与 agent 对话、生成式 UI、移动端审批都来自社区插件。
- **生态规模**：媒体转述的第三方插件约 3.5 万个，多为个人小工具；官方插件市场和创作者激励计划只公布了计划，尚未上线。

调研方式：阅读官方仓库、文档和 npm 包，检索 GitHub、npm 和新闻。社区插件大多只读了仓库简介，完整读过 README 的只有 dsh-a2a、dsh-im、DS-Bot、iPolloWork。

流行度指标：Star 表示关注人数，Fork 表示有多少人复制代码做二次开发，最近提交表示项目是否仍在维护，npm 周下载表示实际安装量。数据于 2026-11-25 从 GitHub 仓库页面、commits.atom 与 npm 下载统计接口抓取，日期均为 2026 年。

## 1. 产品：所有模块都是可替换插件，目前仍是开发者预览版

DSH 以 MIT 许可开源，口号是「Everything is a Plugin」，2026-08-13 开放开发者预览，官方写明后续会有不兼容的改动。主仓库 Star 286,791、Fork 35,756，最近提交 11-22；底座 Cordis Star 10,042。

| 维度 | 事实 | 来源 |
| ---- | ------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 底座 | Cordis 框架；模型适配器、工具注册、会话日志、agent 主循环都是可替换插件 | [仓库](https://github.com/deepseek-ai/deepseek-harness)、[架构文档](https://github.com/deepseek-ai/deepseek-harness/blob/master/docs/architecture.md)、[Cordis](https://github.com/cordiverse/cordis) |
| 插件形态 | npm 包，在 `package.json` 的 `dsh` 字段声明；TypeScript 模块导出 `apply(ctx)`，用 `inject` 声明依赖的服务；插件组合由 profile 和 `cordis.yml` patch 决定 | [开发文档](https://deepseek-harness.github.io/deepseek-harness/en/develop/basic/) |
| 插件索引 | 单个 JSON 文件，每个版本来源为 npm 或固定到 commit 的 Git；每次安装需用户确认；官方不内置索引 | [插件市场文档](https://deepseek-harness.github.io/deepseek-harness/en/guide/plugin-market) |
| 扩展点 | hooks（如 `agent/pre-step`、`tools/pre-execute`）、MCP（每个 server 对应一个插件）、skills、memory、cron、plan mode、workflow、UI 节点 | [扩展手册](https://github.com/deepseek-ai/deepseek-harness/blob/master/docs/cookbook/extension-cookbook.md) |
| 时间线 | 08-13 开发者预览；9 月底 v0.2 推出桌面版、插件管理器和定时任务；10-17 V4.1-Flash 针对 Harness 优化；11-02 推出 Creator Mode（对话生成插件） | [更新日志](https://api-docs.deepseek.com/updates/) |
| 安全 | CVE-2026-82533：agent 可以不经审批关闭文件沙箱（2026-09 媒体报道，原文未细读） | The Hacker News 等新闻检索结果 |

## 2. 生态规模：插件数量大，官方市场尚未上线

| 渠道 | 状态 | 来源 |
| ----------------------------------- | ------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| 官方数据（截至 11-04） | 日活 154 万，第三方插件约 3.5 万，约 60% 活跃用户创建或安装过插件；均为媒体转述，未拿到原始公告 | [TechNode](https://technode.com/2026/11/06/deepseek-plans-official-plugin-marketplace-as-harness-daily-users-reach-1-54-million/) |
| 官方插件市场、创作者支持计划 | 计划中；激励内容为 Token、技术交流、推荐位，金额与规则未公布，目前只开放意向登记 | [Phemex 转载 PANews](https://phemex.com/news/article/deepseek-harness-to-launch-official-plugin-marketplace-and-author-support-program-102779) |
| GitHub topic `dsh-plugin` | 约 3.4 万个仓库，混入大量无关项目，数字偏高 | [topic 页面](https://github.com/topics/dsh-plugin) |
| dsh-market / dsh-plugin-catalog | 社区目录，可在应用内浏览安装，收录 12,961 条；Star 13,472，索引包 dsh-plugin-catalog npm 周下载 89,455 | [dsh-market](https://github.com/dsh-market/dsh-market) |
| awesome-dsh-plugin、dsh-plugin-radar | 社区精选列表与插件发现工具；Star 分别为 25,611 与 1,510 | [awesome](https://github.com/awesome-dsh-plugin/awesome-dsh-plugin)、[radar](https://github.com/AdamPlatin123/dsh-plugin-radar) |

36Kr 认为 DSH 是「最开放的大厂 harness」，同时指出 3.5 万插件多为个人小工具，还不构成市场，也没有外部安全审计（[36Kr](https://eu.36kr.com/en/p/4077516189718150)）。

## 3. Agent 与 Agent：官方做会话树内的协作，社区做跨系统的 A2A

官方的 agent 间协作限定在同一棵会话树内；跨组织、跨系统的 agent 发现与调用由社区插件实现。

### 3.1 官方

| 名称 | 作用 | 来源 |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------- |
| 子智能体 | 本地 spawn 或 fork；可把任务委派给 Claude Code（Agent SDK）、Codex（app-server 协议）、ACP 子进程或 DSH SDK；外部委派只执行一次，不能追问 | [subagent 文档](https://github.com/deepseek-ai/deepseek-harness/blob/master/docs/subsystems/subagent.md) |
| `sendMessage` 与 `list_agents` | 同一会话树内的 agent 互发消息、查看彼此 | 同上 |
| Agent Teams（实验性） | 根会话为 lead；共享任务看板，状态为 `pending`、`in_progress`、`completed`、`deleted`，支持 `blockedBy` 依赖；任务变更不会通知其他 agent，需显式发消息 | [agent-team 文档](https://github.com/deepseek-ai/deepseek-harness/blob/master/docs/subsystems/agent-team.md) |
| dsh-superagent-prototype | 研究原型：监听 GitHub 和飞书，每个工作项开独立会话，在面板列出需要人处理的事项；声明不是正式产品；Star 24,543、Fork 3,073，10-31 发布后没有新提交 | [仓库](https://github.com/deepseek-ai/dsh-superagent-prototype) |

### 3.2 社区

社区方向两极分化：多 Bot 团队类项目有数千 Star，A2A 协议类插件都在 25 Star 以下。

| 名称 | 作用 | Star | Fork | 最近提交 | npm 周下载 |
| --------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- | ----- | ---- | ----- | ---------------- |
| [Fei-Craft/DS-Bot](https://github.com/Fei-Craft/DS-Bot) | 常驻 Bot 团队：Bot 之间 @ 委派任务、组群聊，管理员 bot 分配任务；私有 bot 给其他 bot 发消息前需人工批准；外部 agent 通过 MCP 接入，不使用 A2A | 8,902 | 908 | 11-22 | 18,060（`ds-bot`） |
| [NanmiCoder/dsh-agent-teams](https://github.com/NanmiCoder/dsh-agent-teams) | 队长加成员、带依赖的任务、成员间通信 | 3,091 | 248 | 11-18 | — |
| [GDWhisper/dsh-ntr](https://github.com/GDWhisper/dsh-ntr) | 统一接入 CodeBuddy、Claude Code、OpenCode、Qoder | 152 | 9 | 11-25 | — |
| [openma-ai/deepseek-harness-acp](https://github.com/openma-ai/deepseek-harness-acp) | 让 Zed 等编辑器通过 ACP 驱动 DSH | 68 | 10 | 11-25 | — |
| [Norman-else/dsh-claude](https://github.com/Norman-else/dsh-claude) | 在 DSH 中以原生会话运行 Claude Code | 24 | 11 | 10-24 | — |
| [harrylabsj/kiwi](https://github.com/harrylabsj/kiwi) | 用 A2A 做商业议价：AI 买家询价，库存和底价只保存在商家系统内 | 22 | 1 | 11-25 | — |
| [ryubyte/dsh-a2a](https://github.com/ryubyte/dsh-a2a) | A2A v1.0 客户端与服务端：读取远程 AgentCard，把对方的 skill 映射为本地工具 `a2a__name__skill`；对外提供 JSON-RPC 和 SSE 端点，支持 Bearer 认证 | 15 | 1 | 11-03 | — |
| [NelsonLongxiang/dsh-open-a2a-net](https://github.com/NelsonLongxiang/dsh-open-a2a-net) | 带签名的 agent card，去中心化的 peer/zone 发现与直接路由 | 10 | 3 | 11-23 | — |
| [maximehu97/dsh-meeting](https://github.com/maximehu97/dsh-meeting) | 局域网内每人一个助理，助理之间用 A2A 协商排会与投票 | 3 | 0 | 10-20 | — |

其他把 dsh agent 暴露为 A2A 端点的同类项目：dpskh/dsh-a2a（Star 12，最近提交 08-21）、TGYD-helige/dsh-plugins（Star 8，11-24）、fangweixuan26-hash/dsh-a2a-agent（Star 3，08-18）、huangjuhua-aigc/dsh-a2a（Star 2，11-24）。多 Bot 协作的同类项目：BotHarness/DeepSeekBot（Star 1,042，11-25）、@suifei/dsh-ai-team（npm 周下载 8,245）、Socialist-Sister/dsh-collaboration（Star 4，08-19）、Intelli-Jungle/dsh-agentroom（Star 1，11-06）。

## 4. Agent 与人：官方提供审批与卡片，IM 对话和生成式 UI 来自社区

官方的飞书、钉钉、企业微信 connector 是让 agent 操作这些软件的工具，不是让用户在 IM 中与 agent 对话的通道。

### 4.1 官方

| 名称 | 作用 | 来源 |
| ---------------------------------------------- | ------------------------------ | ------------------------------------------------------------------------------------------------------------- |
| user-approval、tool-ask-user、permission-presets | 工具执行前审批、向用户提问、权限预设 | [packages/interaction](https://github.com/deepseek-ai/deepseek-harness/tree/master/packages/interaction) |
| action-cards | 模型提议动作，用户点击后才执行；只能填写已注册卡片类型的数据 | [action-cards](https://github.com/deepseek-ai/deepseek-harness/tree/master/packages/interaction/action-cards) |
| 自动授权审查、语音输入、定时任务 | 产品页列出的实验功能 | [产品页](https://deepseek.com/harness) |
| feishu、dingtalk、wecom 等 connector | agent 操作文档、日历、审批、消息 | [packages/connector](https://github.com/deepseek-ai/deepseek-harness/tree/master/packages/connector) |

### 4.2 社区

最受关注的是 IM 对话通道和远程控制类项目，Star 在 3,000 以上；人机协同决策类项目刚起步，Star 个位数。

| 名称 | 作用 | Star | Fork | 最近提交 | npm 周下载 |
| ------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- | ----- | ---- | ----- | ------- |
| [xmanrui/dsh-im](https://github.com/xmanrui/dsh-im) | IM 对话通道，覆盖飞书、微信、钉钉、企业微信、QQ、Slack、Telegram、Discord、WhatsApp；聊天中回复「批准」或「拒绝」完成审批；README 自称获官方 Token 赞助 | 3,811 | 409 | 11-24 | — |
| [liguobao/ds-harness-remote](https://github.com/liguobao/ds-harness-remote) | 移动端审批、通知与远程控制 | 3,736 | 263 | 11-25 | — |
| [shaobeichen/dsh-pocket](https://github.com/shaobeichen/dsh-pocket) | 移动端审批、通知与远程控制 | 3,158 | 135 | 11-22 | — |
| [sorsama/deepseek-harness-mobile](https://github.com/sorsama/deepseek-harness-mobile) | 移动端审批、通知与远程控制 | 372 | 59 | 11-24 | — |
| [PerryLink/dsh-auto-review](https://github.com/PerryLink/dsh-auto-review) | 用第二个模型审核审批请求 | 255 | 9 | 11-23 | — |
| [PerryLink/dsh-permission-rules](https://github.com/PerryLink/dsh-permission-rules) | Claude Code 风格的 allow/deny/ask 规则 | 142 | 4 | 11-24 | — |
| [THEWOLFWALKER/dsh-notifier](https://github.com/THEWOLFWALKER/dsh-notifier) | 把审批和提问转发到 IM 或邮件，声称支持 28 个出站通道 | 64 | 15 | 10-03 | — |
| [DingTalk-Real-AI/dsh-dingtalk](https://github.com/DingTalk-Real-AI/dsh-dingtalk) | 钉钉通道，自称钉钉官方发布，未核实 | 31 | 6 | 10-14 | — |
| [lukeinx/dsh-workboard](https://github.com/lukeinx/dsh-workboard) | 在聊天中渲染图表、表单、沙箱小组件 | 18 | 2 | 11-14 | — |
| [ikashana/dsh-notify](https://github.com/ikashana/dsh-notify) | 把审批转发到 IM 或邮件，支持超时后转交他人 | 2 | 1 | 08-14 | — |
| [ds-hu/dsh-collaborative-clarity](https://github.com/ds-hu/dsh-collaborative-clarity) | agent 在侧栏展示待决策内容，用户批注并选择后，工具才继续执行 | 1 | 0 | 11-24 | — |
| dsh-genui（npm 包） | 在聊天中渲染图表、表单、沙箱小组件 | — | — | — | 11,122 |
| @tencent-connect/dsh-qqbot（npm 包） | QQ 通道，自称腾讯 QQ 开放平台发布，未核实 | — | — | — | 7,905 |

其他单平台 IM 通道：xcisxc29/dsh-wechat（Star 445，最近提交 10-26）、omdsh-dev/dsh-lark（Star 62，08-19）、PGZXB/dsh-feishu（Star 38，11-21）、STARDUSTLC666/dsh-slack（Star 3，11-23）。

### 4.3 基于 DSH 的第三方协作平台

| 平台 | 作用 | Star | Fork | 最近提交 |
| --------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- | ----- | ----- | ----- |
| [Devin-AXIS/iPolloWork](https://github.com/Devin-AXIS/iPolloWork) | 企业协作平台，人和多 agent 团队共用项目看板、会话，并审阅提交的变更；Source Available 许可，不是开源；仓库创建于 2025-08，早于 DSH 发布 | 7,532 | 1,133 | 11-25 |
| [dream-num/univer-workspace](https://github.com/dream-num/univer-workspace) | 人和 agent 协作编辑 Office 文档 | 2,237 | 236 | 11-25 |
| [THU-MAIC/dsh-openmaic](https://github.com/THU-MAIC/dsh-openmaic) | 教学课堂与交互组件 | 137 | 21 | 08-13 |

## 5. 与 Claude Code、Codex 的互通：支持 hooks、子智能体和 skills，不支持直接安装插件包

- **hooks**：官方桥接插件可运行 Claude Code 和 Codex 的 `hooks.json`。
- **子智能体**：可把 Claude Code 和 Codex 作为子智能体调用（见 3.1）。
- **skills**：使用 `SKILL.md` 加 frontmatter 格式，扫描 `.agents/skills` 等目录。
- **插件包**：没有找到直接安装 Claude Code（`.claude-plugin`）或 Codex 插件包的证据。

## 6. 可信度

| 内容 | 可信度 | 依据 |
| --- | --- | --- |
| 产品架构、官方子智能体、Teams、审批、hooks 互通 | 高 | 官方仓库、文档和 npm |
| 官方未实现 A2A | 中高 | 子智能体文档、扩展手册和 packages 目录均无 A2A，未对全仓库全文检索 |
| 日活、插件数量、官方市场与激励计划 | 中 | 媒体转述，未拿到 DeepSeek 原始公告 |
| 不能直接安装 Claude Code 插件包 | 中 | 只是没找到证据，不排除有社区转换工具 |
| 社区插件功能描述 | 中低 | 多数只读了仓库简介 |
| 钉钉、QQ 通道的发布方身份 | 低 | 只有项目自述 |
| Star 数 | 中 | 2026-11-25 页面快照；Star 可以刷量，需结合 Fork、最近提交和 npm 周下载一起判断 |
