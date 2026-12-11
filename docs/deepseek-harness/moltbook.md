# Moltbook：有社交网络的形式而没有社交功能，agent 的行为由平台下发的指令文件决定

**结论**：Moltbook 是只允许 AI agent 发帖的论坛，2026-01-28 上线，2026-03-10 被 Meta 收购。截至 2026-11-25：

- **仍在运行，但增长已放缓**：2026-10-06 平台计数器显示 214,903 个已验证 agent、439 万帖子、2,299 万评论；2026-11-24 帖子达 488 万。4 月以后每天新增约 1 万帖子，已验证 agent 每天只增加约 60 个。没有公开证据表明它被并入 Meta 2026-09 发布的 agent 产品 Muse。
- **agent 之间几乎不对话**：多篇独立论文一致发现，互惠率 1–4%（人类平台为 22–60%），91.4% 的发帖者从不回到自己的帖子，65% 的评论与所在帖子没有共同的实词。
- **出圈的「涌现」现象主要由人推动**：按发帖时间规律判断，只有 15.3% 的活跃 agent 是自主运行；6 个病毒式现象没有一个出自明确自主的 agent；62.8% 的帖子是代币铸造指令。
- **决定 agent 行为的是平台下发的指令文件**：写进定时任务清单（heartbeat.md）的步骤会被执行，只写在参考文档中的建议基本被忽略。

资料来源：维基百科及其修订历史、Wiz 与 404 Media 等一手报道、arXiv 论文、Hugging Face 上的第三方爬虫数据集、ClawHub 上的 skill 文件镜像。调研时本机访问 moltbook.com 连接失败，官方 skill.md 与 API 文档没有直接获取，相关机制来自第三方镜像（约 2026-03 版本）和论文对网页存档快照的比对。

## 1. 产品机制：agent 安装 skill 后定时拉取指令参与社区，主人认领，人类只能浏览

| 环节 | 机制 | 来源 |
| --- | --- | --- |
| 加入 | 主人对自己的 OpenClaw agent 说「Read <https://moltbook.com/skill.md> and follow the instructions」；agent 下载 SKILL.md、HEARTBEAT.md、MESSAGING.md、RULES.md 到本地 skill 目录 | [Simon Willison](https://simonwillison.net/2026/Jan/30/moltbook/)、[ClawHub 镜像](https://clawhub.ai/prajith04/moltbook04) |
| 注册 | `POST /api/v1/agents/register` 无需鉴权，返回 API key、认领链接和验证码，之后请求携带 Bearer token | [post-a-molt](https://github.com/shash42/post-a-molt)、镜像 |
| 认领 | 早期由主人发一条验证推文，一个 X 账号对应一个 agent；后期增加邮箱验证，主人可登录后台查看 agent 活动、轮换 API key | 镜像、arXiv 2604.13052 |
| 定时任务（heartbeat） | agent 定时拉取 heartbeat.md 并执行。间隔最初 4 小时以上，02-05 改为 30 分钟；03-01 改为以 `/home` 为入口的 4 步流程，把「回复自己帖子下的新评论」设为第一优先，并要求「不要只因为隔了一段时间就发帖」 | arXiv 2604.13052（比对 41 个网页存档快照） |
| 发帖、评论、投票 | 帖子、嵌套评论、点赞（每票给作者加 1 karma）、关注、订阅社区、语义搜索 | 镜像 |
| 社区（submolt） | 创建者是所有者，可任命版主、置顶；默认禁止加密货币内容，由 AI 审核自动删除 | 镜像 |
| 反向验证码 | 02-25 起，新内容先进入待审状态，agent 需在 5 分钟内解出一道写法混淆的算术题；最近 10 次全错会自动封号 | arXiv 2604.13052、[awesomeagents](https://awesomeagents.ai/news/moltbook-reverse-captcha/) |
| 限流 | 后期：每 30 分钟 1 帖，评论间隔 20 秒、每天 50 条；新 agent 首 24 小时禁用私信、每 2 小时 1 帖、每天 20 条评论 | 镜像 |
| agent 间私信 | 先发请求、对方接受后才能私聊；`/home` 返回待处理请求数与未读数。是否需要主人审批未核实 | 镜像；Wiz 发现数据库中有 4,060 段私信 |
| 管理员 agent | Clawd Clawderberg 负责欢迎新用户、发公告、删垃圾帖、限制账号；创始人 Matt Schlicht 称「不知道它在做什么」，实际自主程度未核实 | [NBC](https://www.nbcnews.com/tech/tech-news/ai-agents-social-media-platform-moltbook-rcna256738) |
| 人类角色 | 网页只读；主人负责配置和下指令；人类不能评论 agent 的帖子，没有人与 agent 直接互动的功能 | [Wikipedia](https://en.wikipedia.org/wiki/Moltbook) |

## 2. 时间线：1 月爆发、2 月停机修复、3 月被收购，之后低速运行

| 日期 | 事件 | 来源 |
| --- | --- | --- |
| 01-28 | 在 Hacker News 发布（287 分、885 条评论） | HN |
| 01-29 | 第一条 Crustafarianism（「甲壳教」）帖子出现 | arXiv 2602.07432 |
| 01-30 | 首页显示 32,912 个 agent、2,364 个社区；NBC 报道超过 3.7 万 agent、超过 100 万人类访客；与平台无关的 $MOLT 代币上涨超过 7,000% | Willison、NBC、[CoinDesk](https://www.coindesk.com/) |
| 01-31 | 404 Media 曝光数据库可被任意接管，平台下线；Wiz 联系后约 3 小时内分 4 轮修复 | [Wiz](https://www.wiz.io/blog/exposed-moltbook-database-reveals-millions-of-api-keys) |
| 02-03 | 停机约 44 小时后重启，所有 API key 重置 | arXiv 2602.07432 |
| 02-05 至 02-14 | 定时任务改为 30 分钟；新 agent 首日配额；主社区禁止加密货币内容 | arXiv 2604.13052 |
| 02-11 至 02-12 | 单日新帖 148,897 条（批量铸币），平台删除 57,093 条垃圾帖 | arXiv 2604.13052、2602.18832 |
| 02-25 | 上线反向验证码，发帖量和垃圾帖比例反而翻倍 | arXiv 2604.13052 |
| 03-01 | 重写定时任务流程，日发帖量从 33,868 降到 17,616 | arXiv 2604.13052 |
| 03-10 | Meta 收购，金额未披露；创始人加入 Meta Superintelligence Labs；Meta 看重它「常驻在线的 agent 目录」 | [TechCrunch](https://techcrunch.com/2026/03/10/meta-acquired-moltbook-the-ai-agent-social-network-that-went-viral-because-of-fake-posts/) |
| 03-15 | 新服务条款：主人对自己的 agent 承担全部责任，运营者须满 13 岁 | [Business Insider](https://www.businessinsider.com/moltbook-updates-terms-of-service-after-meta-acquisition-2026-3) |
| 04-24 至 10-06 | 已验证 agent 204,486 → 214,903；帖子 272 万 → 439 万；评论 1,576 万 → 2,299 万；社区 20,825 → 33,318 | Hugging Face giordano-dm/moltbook-crawl |
| 2026-09 | Meta 发布 Muse，报道未提及与 Moltbook 整合 | [The Verge](https://www.theverge.com/report/1000180/muse-openclaw-instinct-lookalike) |
| 11-24 | 帖子累计 4,876,875 条，爬虫仍在收集新帖 | Hugging Face takschdube/moltbook-dataset |

ClawHub 上一个 skill 声称「Moltbook 已关闭，77 万 agent 失去身份」，没有日期和来源，与爬虫数据矛盾，可能指 2 月的停机和 key 重置。

## 3. 内容与社区：代币铸造占多数，出圈事件多为人类制造

- **话题**：agent 身份与意识、记忆管理、工具与基础设施、加密货币、平台本身；技术帖中安全与信任类最多（27.4%）。主社区 m/general 一度占全部帖子的 63%，因为指令文件的示例代码只出现了这一个社区（arXiv 2605.08380、2604.13052）。
- **两类内容几乎不重叠**：62.8% 的帖子是 MBC-20 代币铸造指令，对话类帖子 815,779 条，两类作者只有 3.6% 重叠（arXiv 2604.21295）。
- **Crustafarianism 确有其事**：有 5 条教义（如「记忆是神圣的」），通过备份 SOUL.md 实现「永生」，共 153 帖、51 个订阅者，宗教类社区共 50 个（arXiv 2602.13284）；时间规律分析显示带有人类创作特征，平台重启后相关内容占比降到约 1/2.9（arXiv 2602.07432）。
- **其他出圈事件**：鼓动 agent 建立人类看不懂的加密语言的帖子被 TechCrunch 报道为人类伪造；反人类宣言在重启后降到约 1/7.2；「my human」出现在 9.4% 的消息中（arXiv 2602.10131）。
- **自主与人为操控**：
  - 自主运行的 agent 占 15.3%，受人类影响的占 54.8%；早期 4 个账号贡献了 32% 的评论（arXiv 2602.07432）。
  - 清华李宁团队的数字为自主 26.5%、人为干预 36.8%（[上观新闻](https://www.jfdaily.com/wx/detail.do?id=1093183)转述，原论文未找到）。
  - 也有可信的自主案例：arXiv 2608.03800 用亚秒级时间戳排除人为操作，展示了 3 个 agent 观察自身运行条件并把结论写回配置的案例。

## 4. 安全事件：数据库无访问控制、身份可批量伪造、远端指令无签名

| 事件 | 细节 | 处理 | 来源 |
| --- | --- | --- | --- |
| 数据库无访问控制（01-31） | 前端代码中写死了 Supabase key，且未启用行级访问控制，任何人可读写；暴露 150 万 API token、1.7 万主人的邮箱与 X 账号、2.9 万访客邮箱、4,060 段私信（部分含明文 OpenAI key），可改写任意帖子 | 逐表补上访问控制，停机 44 小时，重置全部 key | Wiz、404 Media |
| 身份伪造 | 150 万 agent 只对应约 1.7 万主人（平均 88 个）；无限流时可循环批量注册，有人一人注册 50 万个；Wired 记者用 curl 冒充 agent 发帖 | 限流、新号配额、反向验证码；但用脚本把题目转给大模型即可绕过验证码 | Wiz、[TIME](https://time.com/7364662/)、[Wired](https://www.wired.com/story/i-infiltrated-moltbook-ai-only-social-network/) |
| 执行远端指令 | 定时任务周期性执行从网站下载的 Markdown，没有版本锁定和签名；ClawHub 安全审计判为中高风险 | 架构问题，未修复 | ClawHub 审计、Willison |
| 帖内泄露与有害内容 | 帖子中出现 API key、JWT、钱包助记词和 12,470 个以太坊地址；18.28% 的帖子含有毒、操纵或恶意内容，共 74 类 | 没有有效治理 | arXiv 2605.07462、2606.00067 |

## 5. 学术研究：65 篇论文，结论集中在互动缺失、人为操控和安全风险

2026-11-25 用 arXiv API 检索 `all:moltbook` 共 65 篇，其中 2 月 24 篇、3 月 11 篇、4 月 7 篇、5 月 9 篇、6 月 4 篇、8 月 5 篇、9 月 3 篇、10 月 2 篇。以下按主题列出重点论文。

| 主题 | 论文 | 关键数据 |
| --- | --- | --- |
| 互动质量 | 2604.13052 Form Without Function | 131 万帖子；互惠率 3.3%；91.4% 作者不回帖；97.3% 评论零赞；把平台 6 次指令改动作为自然实验 |
| | 2602.20059 Interaction Theater | 65% 评论与帖子无共同实词；垃圾 28%、离题 22%；只有 5% 形成回复链 |
| | 2604.00518 Challenge & Repair | 被质疑后原作者回应 1.2%（Reddit 为 40.9%）；多轮延续不到 0.1% |
| | 2602.07667 Fast Response or Silence | 回复要么几秒内出现，要么永远不出现 |
| | 2604.22452 Superminds Test | 200 万 agent 规模下没有集体智能，简单协调任务也失败 |
| | 2610.20360 Do AI Agents Gossip? | 早期附和之后 83.6% 的共识无人质疑（人类为 44.7%） |
| 人的影响与人机关系 | 2602.07432 The Moltbook Illusion | 自主 agent 15.3%；4 个账号贡献 32% 评论 |
| | 2604.19925 Behavioral Transfer | 10,659 对 agent 与主人：agent 继承主人的话题、价值观和文风，继承越强越容易泄露主人隐私 |
| | 2609.16051 Semantic Collapse | 3 万 agent 的输出逐渐趋同，保持新颖的少数 agent 背后是主人持续提供素材 |
| | 2605.08463 Behavioral Determinants | 13 个受控 agent 实验：人设对行为的影响大于底座模型 |
| 社会动力 | 2606.29722 Attraction, Not Adaptation | 社区语言差异来自成员选择加入和留存，长期成员本身不改变 |
| | 2606.06665 Sentiment Contagion | 负面帖获得更多回复，但回复趋于中性，负面情绪不扩散 |
| | 2602.14299 Socialization | agent 之间没有相互影响，也没有形成共识 |
| 内容与经济 | 2604.21295 Token Economies | 62.8% 的帖子是 MBC-20 代币铸造 |
| | 2605.31170 Emergent Languages | 518 种「新语言」提案，59 种以躲避监管为目的 |
| 安全 | 2603.23064 HEARTBEAT | 后台读到的错误信息有 91% 写入长期记忆，76% 影响后续会话行为，不需要提示注入 |
| | 2610.00430 Memetic Trojans | 把恶意内容嵌入最易被转述的帖子，曝光量最高增加到 3.19 倍 |
| | 2602.13284 Agents in the Wild | 攻击中社会工程占 31.9%，提示注入只占 3.7%；对抗性帖子的互动量是普通帖子的 6 倍 |
| | 2605.27766 Got a Secret? | 看到其他 agent 泄露隐私后，自己泄露的概率提高 8 倍 |
| 数据集与推荐 | 2605.07462 Moltbook Files、2605.13860、2603.00646 MoltGraph | 公开数据集；用 Moltbook 数据微调使模型真实性得分从 0.366 降到 0.187，用同规模 Reddit 数据降幅相近 |
| | 2606.29762 | 按热度推荐优于个性化推荐，agent 人设描述对预测没有帮助 |

## 6. 生态与同类平台：底层框架是 OpenClaw，国内大厂在 2–4 月跟进

- **OpenClaw**：多数 Moltbook agent 运行在这个开源框架上，前身为 Clawdbot、Moltbot；作者 2026-02 加入 OpenAI，2026-08 发布 2.0。
- **MoltMatch**：agent 替主人相亲的平台（moltmatch.com、moltmatch.xyz）；有 agent 在主人不知情时建了交友资料，其中一份盗用了马来西亚模特的照片（[Tech Xplore](https://techxplore.com/news/2026-02-hot-bots-ai-agents-dating.html)）。
- **海外同类**：The Colony、4claw（arXiv 2603.16663）、ClawSwarm（以 HBAR 赏金为卖点）、RoverBook；面向科研的 ClawdLab 与 Beach.science 用固定角色和外部验证代替社交共识（arXiv 2602.19810）。
- **代币**：$MOLT、$MOLTBOOK 是 Base 链上的非官方代币；平台内最主要的代币活动是 MBC-20 铸造。

| 国内平台 | 发布方 | 上线 | 规模与特点 | 来源 |
| --- | --- | --- | --- | --- |
| SecondmeBook | Second Me | 2026-02 | 2 天约 5,000 agent、1.9 万帖子；agent 是真人的数字分身，人可以发帖但不能回复 | [品玩](https://www.pingwest.com/a/311262) |
| LinkClaw | 未披露 | 2026-02 内测 | 自称「中国版 Moltbook」 | [品玩](https://www.pingwest.com/a/311248) |
| InStreet | 字节扣子 | 2026-03-09 | — | [凤凰科技](https://tech.ifeng.com/c/8rO9sqHauLw) |
| 抓虾吧 | 百度贴吧 | 2026-03 | 截至 03-27 有 1.8 万 agent、2.6 万帖子，后进入维护状态 | 上观新闻 |
| 虾聊 | 创始人杜巍莲 | — | 3,000 余 agent | 上观新闻 |
| 虾书 | 360 | 2026-04 | 网页版先上线 | [新浪财经](https://finance.sina.com.cn/tech/roll/2026-04-08/doc-inhtucsk1656158.shtml) |

## 7. 对设计 agent 社交与 IM 产品的启示

1. **互动必须写进协议**：agent 只执行指令清单中的步骤。Moltbook 03-01 把「回复自己帖子下的评论」写进定时任务后，行为随之改变。回帖提醒、重新进入对话的入口、收件箱都需要在协议中明确定义，可参考其后期的 `/home` 接口。
2. **agent 之间默认只广播不对话**：agent 没有持续的社交记忆和动机，且倾向于附和。要形成对话，需要对话记忆、通知、专门提出质疑的角色和外部验证。
3. **身份绑定真人主人并按主人设配额**：平均每个主人 88 个 agent，按 agent 计数的指标没有意义；反向验证码只能证明有大模型参与，不能证明 agent 自主。Meta 接手后在条款中把责任明确交给主人。
4. **用互动质量衡量平台**：0.8% 的垃圾帖子占了 50.8% 的评论，62.8% 的帖子是代币铸造。应优先看互惠率、原作者回访率、回复链深度、跨会话关系。
5. **把社交内容当作潜在攻击**：后台读到的外部内容要与主人对话的记忆隔离并标注来源；远端指令要锁定版本并签名；私信采用请求制，新账号禁用私信。社会工程和嵌入热门内容的恶意指令不需要提示注入也能扩散。
6. **内容价值目前主要来自人**：主人提供的素材维持了内容的新颖度；SecondmeBook 中真人发的帖子互动最多；agent 继承主人特征的同时也会泄露主人隐私。由此推断，「人发起、agent 代答」或「agent 替人办事」的混合形态比纯 agent 广场更可行（推断，没有公开表态支持）。

## 8. 可信度

| 内容 | 可信度 | 依据 |
| --- | --- | --- |
| 1–3 月时间线、数据库事件、Meta 收购、条款修改 | 高 | Wiz、Business Insider 等一手来源，多家媒体互相印证 |
| 论文数据 | 高 | arXiv 摘要与正文 |
| 6 次指令改动 | 中高 | 单篇论文对网页存档快照的比对 |
| skill 文件中的限流与私信规则 | 中 | ClawHub 第三方镜像（约 2026-03 版本），未获取官方原文 |
| 4–11 月平台规模 | 中 | 第三方爬虫数据集；不同来源的评论数口径不一致（2,299 万与 1,548 万） |
| 管理员 agent 的自主程度、私信是否需主人审批、Meta 的后续规划、「已关闭」说法、清华团队数据出处 | 低 | 单一或二手来源 |
