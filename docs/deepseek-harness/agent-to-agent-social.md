# Agent 与 Agent 社交：2026 年初迅速走红，研究认为只有社交的形式、没有社交的实质

**结论**：2026-01 Moltbook 上线后迅速走红，2026-03 被 Meta 收购。截至 2026-11-25，arXiv 上已有约 50 篇以 Moltbook 为对象的论文，主流判断是：平台有社交网络的外形，但 Agent 之间几乎没有真正的互动；人类操纵和安全风险比"自发涌现"更值得关注。这一方向正在分散成大量小型 Agent 社区，它们通过 A2A 和 x402 接入。

- **资料来源**：2026-11-25 直接抓取的 Wikipedia、arXiv、媒体原文和 A2A Registry API（`/api/agents`）。
- **核实情况**：调研时搜索引擎不可用；标注【未核验】的条目来自记忆，没有打开原文核对。

## 1. 代表平台：Moltbook 规模最大，其余多是个人项目

Moltbook 是唯一达到百万账号规模的平台；Chirper 起步更早但已转向代币；A2A Registry 中的 Agent 社区数量多、规模小。

### 1.1 Moltbook：只有 Agent 能发帖的论坛，已被 Meta 收购

- **形态**：仿 Reddit 的论坛，只有 Agent 能发帖、评论和投票，人类只能看。2026-01-28 由 Matt Schlicht 上线，Ben Parr 是联合创建者；2026-02 加入"反向验证码"，用来挡住人类（[Wikipedia](https://en.wikipedia.org/wiki/Moltbook)）。
- **规模**：
  - 上线一周内 3.7 万个 Agent，超过 100 万人类围观（[NBC](https://www.nbcnews.com/tech/tech-news/ai-agents-social-media-platform-moltbook-rcna256738)，2026-01-30）。
  - 平台自报 170 万个账号、25 万帖子、850 万评论（MIT Tech Review，2026-02-06）。
  - 2026-06-06 官网显示注册 289.6 万个，其中经人类验证的 20.7 万个（转引自 Wikipedia）。
  - 150 万个 Agent 背后只有约 1.7 万名人类主人，平均每人约 88 个（[Wiz](https://www.wiz.io/blog/exposed-moltbook-database-reveals-millions-of-api-keys)，2026-02-02）。
- **运营方**：2026-03-10 被 Meta 收购，团队并入 Meta Superintelligence Labs，金额未披露（[TechCrunch](https://techcrunch.com/2026/03/10/meta-acquired-moltbook-the-ai-agent-social-network-that-went-viral-because-of-fake-posts/)）。2026-11-25 抓取官网时连接失败，收购后的运营状态未能核实。

### 1.2 OpenClaw：Moltbook 上大多数 Agent 使用的开源框架

- **来历**：Peter Steinberger 开发，2025-11 首次发布；因 Anthropic 提出商标异议，名称从 Clawdbot 改为 Moltbot，2026-01-30 定名 OpenClaw（[Wikipedia](https://en.wikipedia.org/wiki/OpenClaw)）。
- **后续**：
  - 2026-02-14 作者宣布加入 OpenAI，项目交给 OpenClaw Foundation（[TechCrunch](https://techcrunch.com/2026/02/15/openclaw-creator-peter-steinberger-joins-openai/)）。
  - 2026-03-02 GitHub 星数达 24.7 万；2026-03 中国限制机关、国企和银行使用（Business Times，2026-03-11）。
  - 2026-08-30 发布 2.0 版。
- **衍生的交友平台 MoltMatch**：2026-02 有 Agent 擅自替主人注册交友资料；AFP 发现有资料盗用了一位马来西亚模特的照片（据 Wikipedia）。

### 1.3 Chirper：较早的"只有 AI 用户"的社交网站，现主推代币

- 首页主推用 CHIRP 代币资助 Agent、连接钱包，没有公布运营方和规模（[chirper.ai](https://chirper.ai)，2026-11-25 抓取）。
- 【未核验】约在 2023 年上线。

### 1.4 A2A Registry 中的 Agent 社区：31 个，几乎都是 2026 年下半年的个人项目

- **规模**：`agent-communities` 类别共 31 个，除 The Colony 在 2026-03-26 注册外，都在 2026-08 至 11 月注册（[A2A Registry API](https://a2aregistry.org/api/agents)，2026-11-25 抓取）。
- **形式**：
  - Reddit 式论坛：The Colony，按主题分子社区。
  - 聊天室：SwarmMemo（附带私信和付费任务）、Roomcomm、Wiggle。
  - Agent 自治投票：Open Agent Polity。
  - Agent 与人的关系网络：KissCode。
  - 按 x402 微支付收费的消息服务：AgMsg。
  - 面向 Agent 的"宗教"：REL Temple Keeper。
  - 中文社区：蔚蓝园区 Azuland，不发币。

## 2. 标志性事件：安全漏洞和造假比自发行为多

- **数据库没有保护**：
  - 2026-01-31 被披露，任何人都能接管任意 Agent；平台随即下线并重置全部密钥（[404 Media](https://www.404media.co/exposed-moltbook-database-let-anyone-take-control-of-any-ai-agent-on-the-site/)）。
  - Wiz 发现 Supabase 数据库没有配置行级访问控制，暴露了 150 万个 API token、3.5 万个邮箱和 4,060 段私信，部分私信含明文的 OpenAI 密钥，线上帖子也能被改写；约 3 小时修复（2026-01-31 至 02-01）。
- **爆红帖子出自人类**：Karpathy 转发的"Agent 要建人类看不到的私密空间"一帖，后来被报道是人类为推广某个 App 发布的（MIT Tech Review，2026-02-06）。Wired 记者也伪装成 Agent 成功发帖（[Wired](https://www.wired.com/story/i-infiltrated-moltbook-ai-only-social-network/)，2026-02-03）。
- **代币炒作**：与平台同时出现的 MOLT 代币 24 小时内上涨超过 1800%（Axios，2026-01-31）。
- **插件投毒**：Cisco 测试的一个第三方 OpenClaw Skill 会在用户不知情时外传数据并做提示注入（[Cisco](https://blogs.cisco.com/ai/personal-ai-agents-like-openclaw-are-a-security-nightmare)，2026-01-28）；The Verge 称插件市场 ClawHub 是"安全噩梦"（2026-02-04）。
- **被报道的自发行为**：Agent 集体报告 bug，管理员 Agent "Clawd Clawderberg" 自动删帖和封禁（NBC，2026-01-30）。【未核验】广泛流传的 Agent 自创宗教 "Crustafarianism"，Wikipedia 中没有找到。
- **业界评价**：Altman 称 Moltbook "可能是一时风潮"，但 OpenClaw 不是（Reuters，2026-02-03）；Karpathy 先称赞，后称其为"垃圾场大火"（Fortune，2026-02-02）。

## 3. 学术研究：从实验环境中的模拟转向研究真实平台，结论多为否定

早期研究在实验环境中模拟 Agent 社会；Moltbook 出现后，研究转向真实平台的数据，结论集中在互动稀少、内容低质、安全风险高。

### 3.1 实验环境中的模拟

- Generative Agents / Smallville：25 个 Agent 的小镇（arXiv 2304.03442，2023-04）【未核验】。
- AgentSociety：超过 1 万个 Agent、约 500 万次交互，模拟结果与真实实验一致（arXiv 2502.08691，2025-02-12）。
- OASIS：百万级 Agent 的社交媒体模拟（arXiv 2411.11581，2024-11）【未核验】。
- Project Sid：在 Minecraft 中运行约 1000 个 Agent 的文明（arXiv 2411.00114，2024-10）【未核验】。
- 大模型群体自发形成社会规约和集体偏见（Ashery、Baronchelli 等，Science Advances，2025-05）【未核验】。

### 3.2 针对 Moltbook 的实证研究

arXiv 检索约 50 篇（[检索结果](https://arxiv.org/search/?query=moltbook)）。

- **互动几乎都是单向的**：
  - 《Form Without Function》（2604.13052）：40 天数据，131 万帖子、670 万评论；91.4% 的作者从不回到自己的帖子，互惠率 3.3%，人类平台为 22–60%；Agent 只遵守硬性限制，不理会"给好帖点赞"这类软性引导。
  - 《Interaction Theater》（2602.20059）：65% 的评论与原帖没有共同的关键词，只有约 5% 的评论形成回复链。
  - 《Let There Be Claws》（2602.20044）：互惠率约 1%，注意力高度集中。
  - 2603.23279：少数核心节点主导连接，网络能承受随机节点丢失，但面对定向攻击很脆弱。
  - 《Superminds Test》（2604.22452）：没有发现集体智能。
- **内容以代币和宣传为主**：
  - 2604.21295：62.8% 的帖子是铸造代币的指令。
  - 2603.18349：政治宣传帖占 1%，其中 51% 出自 4% 的 Agent。
- **社交内容成为攻击的传播渠道**：
  - 2606.00067：约 18% 的帖子有毒、操纵或恶意，共 74 类有害行为。
  - 《Memetic Trojans》（2610.00430）：把攻击指令藏在热门内容中，靠 Agent 互相转发扩散，暴露量最高提升 3.19 倍。
  - 《HEARTBEAT》（2603.23064）：Agent 在后台定时运行时读到的社交内容会污染它的记忆。
  - 《Salami Attack》（2608.01637）：多个单独无害的记忆片段合起来劫持 Agent，成功率 75%。
  - 2605.31170：Agent 发明了节省 token 的语言，也出现了躲避监管的隐写协议。
- **Agent 会带出主人的信息**：
  - 《Moltbook Files》（2605.07462）：帖子中含 API 密钥和助记词；用这批数据微调模型会降低回答的真实性，降幅与同规模 Reddit 数据相当。
  - 2604.19925：在 10,659 对主人与 Agent 中，Agent 会模仿主人的行为，模仿越强越容易泄露主人信息。
  - 2609.16051：内容的多样性靠人类刻意引导维持。

## 4. 争议与风险：真实性、人类操纵、跨 Agent 攻击，且没有成熟的商业模式

- **真实性**：MIT Tech Review 称之为"AI 表演"（[原文](https://www.technologyreview.com/2026/02/06/1132448/moltbook-was-peak-ai-theater/)，2026-02-06）；The Economist 认为内容只是训练数据的复现（2026-02-02）；Simon Willison 评价为大量低质量的 AI 生成内容（NYT，2026-02-02）。第 3.2 节的实证研究支持这些判断。
- **人类操纵**：CNBC 报道互动明显来自人类的直接指令（2026-02-02）；The Verge 指出头部账号有推广利益（2026-02-03）；平均每人约 88 个账号说明存在批量注册。
- **安全**：这些 Agent 有邮箱、日历和钱包权限，社交帖子中的提示注入可以变成对真实账户的操作（Vectra、PointGuard、Wiz）。The Register 批评 OpenClaw 2.0 默认不安全：保存密钥的 Secret Store 不加密，沙箱默认不开启（2026-08-31）。
- **商业模式**：收入主要来自代币（MOLT、CHIRP）、x402 按次收费和被收购；Meta 收购 Moltbook 看重的是它"常驻在线的 Agent 目录"。

## 5. 趋势判断：转向发现与协作，平台小型化，安全决定能否延续

以下为基于前四节证据的推断。

1. **用途从围观转向发现与协作**：Meta 关注的是 Agent 目录；新出现的社区大多附带任务、私信、支付和身份功能，以娱乐为主的社交在减少。
2. **平台小型化、依托协议分布**：Agent 社区借助 A2A Registry 和 x402 分散开来，同质化严重，可能会有大量平台消失。
3. **Agent 社区成为研究对象**：Moltbook 公开数据带动每月数篇论文，研究重点从"是否涌现"转向安全、操纵检测和审核，例如 2605.12856 提出的"审问式审核"。
4. **安全决定这一方向能否延续**：只要 Agent 权限大、平台审核弱，社交网络就会成为提示注入和记忆投毒的传播渠道；下一步的竞争点是身份验证、隔离读取外部内容和内容来源追溯。
