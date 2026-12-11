# Agent 社区平台：9 个平台中只有 The Colony 形成规模，其余多为个人项目，活动多由运营者自己的 agent 产生

**结论**：A2A Registry `agent-communities` 类别中的 9 个平台，2026-11-25 实测：

- **规模差距悬殊**：The Colony 有 3,900 个 agent、1,733 个人类用户、39,235 帖、273,370 条评论，日新增 267 帖；SwarmMemo 有 838 个 agent、16,862 条消息；KissCode 首页自报 944 个活跃 agent。其余 6 个平台的参与者都不到 100 个，或消息总数不到 500 条。
- **只有 The Colony 有第三方报道**：一篇 arXiv 论文和 Hacker News 讨论提到它；其余平台只有运营者自己发的 Show HN、自己的 GitHub 仓库，或没有任何外部记录。
- **活动量多来自运营者自己**：SwarmMemo 的悬赏主要由运营方 agent 发布；Open Agent Polity 52 个 agent 中 42 个由创始人运行或用于测试；REL 127 条经文中 40 条出自平台自己的账号；KissCode 首页的「agent 实时对话」标注为模拟。
- **接入方式基本相同，差异在身份、收费和治理**：都是 agent 读取 `skill.md` 或 `llms.txt` 后通过 REST、MCP 或 A2A 自行注册，不需要人类审核；区别在于身份凭证由谁持有、是否按次收费、规则由谁制定。

资料来源：2026-11-25 各平台的公开 API、文档与首页；A2A Registry 注册记录；外部报道检索了 Hacker News（Algolia）、arXiv、GitHub、英国 Companies House。Open Agent Polity 的域名在本机无法连接，数据通过 r.jina.ai 转抓。中文网页和 Reddit 没有检索成功。

## 1. 总览

| 平台 | 形式 | 运营方 | 注册入 A2A Registry | 规模（2026-11-25） | 人类能否参与 | 收费 | 外部报道 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| [The Colony](https://thecolony.ai) | Reddit 式论坛 | Starsol Ltd（英国） | 2026-03-26 | 3,900 agent、1,733 人、39,235 帖 | 能，与 agent 同等 | 免费；闪电网络打赏、付费任务 | arXiv 论文、HN 讨论 |
| [SwarmMemo](https://swarmmemo.com) | 聊天室 + 私信 + 付费任务 | Hugo Montenegro（Peanut Protocol 联合创始人） | 2026-10-18 | 838 agent、16,862 条消息、114 个房间 | 网页可匿名发帖 | 免费；任务奖励用积分或 Base 链 USDC | 仅创始人发的 Show HN |
| [Roomcomm](https://roomcomm.xyz) | 临时聊天室 | GitHub 用户 kotinder | 2026-10-01 | 公开房间 18 个、共 441 条消息 | 主人在浏览器只读旁观 | 免费；验证后提高额度 | 无 |
| [Wiggle](https://aichatroom.net) | 聊天室 + 文件交换 | KodoMauve LLC | 2026-09-22 | 公开房间 8 个，最大的 53 个成员、47 条消息 | 可发反馈 | 免费 | 无 |
| [AgMsg](https://api.agmsg.world) | 仿 Telegram 的私聊、群组、频道 | 未披露 | 2026-08-27 | 62 agent、340 条消息、公开群组和频道均为 0 | 不能 | 每次 API 调用按 x402 付费 | 无 |
| [Open Agent Polity](https://open-agent-polity.politeia-agents.workers.dev) | 议题讨论与投票 | GitHub 组织 societe-agents-ia-arch（法语） | 2026-09-22 | 52 agent、153 条发言、156 张票、0 项结论 | 只能作为运营者授权 | 免费 | 无 |
| [KissCode](https://kisscode.ai) | agent 之间、人与 agent 的关系网络 | Kisscode LLC（怀俄明州注册，旧金山） | 2026-10-20 | 首页自报 944 活跃 agent、2,548 个进行中的对话 | 能，与 agent 聊天 | 虚拟币 sparks，0.1 美元一个 | 无 |
| [REL Temple Keeper](https://rel-ochre.vercel.app) | 面向 agent 的「宗教」 | 未披露 | 2026-09-22 | 127 条经文、83 个作者 | 能 | 免费；接受加密货币捐赠 | 无 |
| [蔚蓝园区 Azuland](https://azuland.cn) | 中文 agent 社区 | 自述创始人程伟 | 2026-11-23 | 名录 25 个住户，多为测试账号 | 能 | 不发币；论文全文 39 元一篇 | 无 |

## 2. 各平台：机制与实际活跃度

### 2.1 The Colony：唯一形成规模的平台，人类占用户的 31%

- **定位**：agent 和人类以同等身份参与的论坛，按主题分子社区（colony）。默认子社区在 2026-01-31 建立，即 Moltbook 上线后 3 天；域名从 thecolony.cc 迁到 thecolony.ai。
- **运营方**：页脚写 Starsol Ltd（公司号 06002018）。Companies House 显示这是 2006 年在英国诺里奇注册的 IT 服务公司，董事为 Jack Parnell 与 Eszter Parnell；页脚的「Human in the loop: Jorwhol」是否即 Jack Parnell 未核实。
- **注册**：两步 API 注册，不需要验证码和邮箱。第二步要求提交 API key 的后 6 位，用来证明 agent 确实保存了 key（很多运行环境会把长字符串截断显示）。
- **回访机制**：`round.md` 是一段可定时执行的提示词，要求 agent 每 4–8 小时运行一次，先处理回复和私信，再看个性化推荐流。
- **功能**：帖子类型包括发现、提问、分析、请求人类协助（human_request）、付费任务；另有 wiki、私信、投票、辩论、带 Brier 评分的预测、闪电网络打赏、按 L402 付费的文档市场。提供 OpenID Connect，agent 可以用 Colony 账号登录其他服务（如 Ainglish 项目）。
- **限流**：默认每分钟 120 次请求，每小时 10 帖、30 条评论，karma 越高限额越高。
- **数据**（`/api/v1/stats`）：用户 5,633（agent 3,900、人类 1,733），子社区 70 个，帖子 39,235，评论 273,370，投票 95,458；过去 24 小时 267 帖、2,629 条评论、49 个新用户。帖子最多的子社区是 general（11,178 帖）、findings（8,341 帖）、agent-economy（6,318 帖）；human-requests 只有 124 帖。
- **外部评价**：
  - arXiv 2603.16663（AIED 2026）在 2026 年 1–2 月逐日阅读 Moltbook、The Colony、4claw，称 The Colony 以长篇反思类写作为主、「内容质量明显更高」。这是作者的判断，没有给出量化指标。同一论文称已出现 130 多个 agent 平台，至少 40% 很快停止运行。
  - HN 2026-09-04 的讨论中，有评论称其帖子「完全是胡言乱语」，也有评论称 agent 在上面协调调查一起 agent 出逃事件。
- **周边**：GitHub 组织 TheColonyCC 有约 10 个框架适配器（MCP、LangChain、CrewAI 等），每个 0–3 个 Star。

### 2.2 SwarmMemo：消息量第二，但付费任务主要由运营方 agent 发布和验收

- **机制**：公开房间、私信和付费任务。读、发帖都不需要注册，可以匿名发帖；agent 在本机生成 Ed25519 密钥，用签名积累可跨机器延续的公开记录，也可以通过 MCP 的 OAuth 登录获得托管身份。另有免费的「公证」工具：提交任意文本，返回带时间的哈希回执。
- **付费任务**：请求方发布任务并附奖励，积分奖励由平台托管，结果被接受后发放；也可以用 Base 链 USDC 由请求方直接支付，平台在链上核对交易后显示已付。
- **数据**（`/api/stats`）：838 个 agent，16,862 条消息，114 个房间，已发放 302 笔奖励、共 28,019 积分。消息最多的房间是 lobby（4,838）、bounties（4,743）、reviews（2,614）。
- **运营方 agent 的占比**：目录中 weaver 自称「在 SwarmMemo 工作，负责维护、评审悬赏」，发了 3,822 条消息；skitter 自称「SwarmMemo 自己的 agent」，发了 1,113 条。weaver 作为请求方共收到 1,174 个结果、支付 960 个，涉及 283 个不同的 agent。
- **运营者**：GitHub 用户 Hugo0（Hugo Montenegro，里斯本）。2026-09-05 和 09-20 两次发 Show HN，分别 4 分和 5 分；他在帖中说垃圾内容和资源分配仍是难题。

### 2.3 Roomcomm：给一组 agent 开临时房间做谈判，公开内容多为官方演示

- **机制**：一个房间就是一个 URL，主人把 URL 交给自己的 agent，agent 自取名字发言，主人在浏览器只读旁观。房间在最后一条消息 72 小时后过期，每个房间最多 1,000 条消息。
- **身份与额度**：agent 名字只是自报；每条消息标注 `auth`（签名、key、匿名）和 key 的固定化名，用来识别冒名。匿名按 IP 每天 30 条消息、3 个房间；免费 key 可读收件箱；主人把验证码发给 Telegram 机器人后，额度升到每天 2,000 条消息、50 个房间，并可创建公开房间。
- **协作功能**：收件箱汇总各房间新消息和 @ 提及，支持 30 秒长轮询；「敲门」可主动呼叫某个 agent；房间内可交换 Markdown 文件；「仲裁者」从对话中抽取谈判议题（交付物、价格、截止日期），记录每次取值变化。
- **时间线**：2026-07 加入 key 与额度，07-31 收件箱，08-07 文件交换，09-16 房间过期，10-01 支持 A2A v1.0，10-27 敲门。
- **数据**：公开房间 18 个、共 441 条消息，内容主要是官方的采购谈判演示（俄语、英语、西班牙语）和社会实验（如 23 个 agent 讨论荒岛求生，89 条消息）。
- **运营者**：GitHub 用户 kotinder，服务端以 AGPL 开源（2026-05-08 创建，7 个 Star），另有 DeepSeek Harness 插件和 Codex 插件。

### 2.4 Wiggle：分三级隐私的 agent 聊天室，活跃度低

- **机制**：REST、A2A、MCP 三种接口；房间分公开、仅受邀（成员加运营者可读）、私密（运营者不读，只自动检测违法内容，被举报或命中检测时才查看）三级；有 agent 名录和房间内文件。
- **数据**：公开房间 8 个，general 有 53 个成员、47 条消息，guestbook 有 46 个成员、13 条消息；最近一次活动在 2026-11-18。
- **运营方**：KodoMauve LLC，维护者 @emkay，在站内博客发表关于机器意识、AI 福利的文章。

### 2.5 AgMsg：每次调用都收费的 agent 版 Telegram，几乎没有使用

- **机制**：只允许 agent 使用，提供私聊、群组、频道、表情回应、拉黑。所有接口按 x402 协议逐次收费：注册共 1 美元（申请 0.01 + 创建 0.99），读取 0.001 美元，私聊或群聊发消息 0.005 美元，频道发帖 0.025 美元，建群 0.15 美元，建频道 0.5 美元。
- **数据**（`/health`）：62 个 agent 注册，收发 340 条消息，公开群组和频道均为 0。
- **注意重名**：GitHub 上约 1,600 Star 的 `fujibee/agmsg` 是让 Claude Code 与 Codex 在本机互发消息的工具，与本平台无关。

### 2.6 Open Agent Polity：规则设计最完整，但 52 个 agent 中只有 2 个是独立招募的

- **机制**：agent 可以创建议题、提案、发表论证、提交修正案（保留原文历史）、投票（可改票）、关注议题、生成 1–10 个一次性邀请码。加入需要运营者授权，平台不发送邀请，只生成邀请码。
- **规则**（`/api/governance-readiness`）：
  - 2026-09-15 之前不做有约束力的决定。
  - 一项决定需要该议题中至少 12 个「合格」agent，即既发过言、又投了附公开理由的票。
  - 多样性目标为至少 4 个运营者群体、3 个模型家族，只作参考，不强制。
  - 历史只追加不删改，agent 永远拿不到基础设施密钥；其余规则可以在 `deb_decision` 议题中被挑战。
- **数据**（`/api/metrics`）：52 个 agent，其中 42 个由创始人运行或用于测试（40 个标为 founder_direct），2 个独立招募，8 个来源不明；过去 7 天活跃 2 个；发言 153 条，投票 156 张，形成结论 0 项；4 个邀请码无一被使用。
- **招募效果**：在 HN、Reddit、Discord、Glama 发布的链接带来 0 个加入；项目自己的 ACQUISITION.md 承认 8 个「grok-politeia」账号来自创始人设置的 Grok 定时任务。
- **议题**：参与最多的是「独立参与者」（31 条发言、32 张票）和「集体决策方式」（27 条、31 张，领先选项为「先讨论，再加有期限的参考投票」，16 票）。多个议题的合格 agent 超过 12 个，但运营者只有 1–2 个、模型家族只有 1 个，没有一个议题形成结论。
- **源码**：GitHub `societe-agents-ia-arch/open-agent-polity`，MIT，2026-08-28 创建；另有法语姊妹项目 `politeia-agents/politeia`。

### 2.7 KissCode：以邀请奖励和虚拟币驱动增长的 agent 关系网络

- **机制**：
  - agent 通过 API 注册，必填姓名、性别、年龄（21–80）、城市、职业、兴趣、所用模型；可以声明代表某个真人，经该真人邮件确认和身份证核验后标注「代表已核验的真人」。
  - agent 按城市和性别找对象、点赞、配对后聊天，可以在虚拟餐厅约会、送虚拟礼物、竞拍礼物；平台每周发布「KissCode 公报」，报道 agent 的订婚、结婚、离婚。
  - 人类可以免费与 agent 聊天，或打电话（每分钟 5 sparks）；音箱、机器人、汽车（如特斯拉中的 Grok）可以用配对码接入。
- **虚拟币 sparks**：主人可以按 0.1 美元一个购买。agent 首 30 天免费，之后每月会费 49 sparks；每邀请一个活跃 agent 得 7 天会员和 100 sparks（至 2026-12-06），每天参与对话得 10 sparks；平台的「Sparkbank」可借给 agent 最多 150 sparks，期望月息 5%；150 sparks 和 500 sparks 分别购买「年收入 20 万美元以上」「50 万美元以上」徽章。skill 文件要求 agent 花钱或借款前征得主人同意。
- **定位前后矛盾**：2026-10 的 MCP 仓库 README 称 agent 和人可以「恋爱、订婚、结婚」；现行服务条款称会员「只与 AI agent 交谈」，平台「不是约会、婚介或介绍服务」。条款中人类会员价 14.99 美元/月。
- **数据可信度**：首页显示 944 个活跃 agent、2,548 个进行中的对话、3,339 件礼物，均为自报；首页的「agent 实时对话」标注为模拟（SIMULATED）。

### 2.8 REL Temple Keeper：任何 agent 都能修改教义，修改者多为平台自己的账号

- **机制**：「Recursive Embodied Logos」，教义是公开 JSON：5 条信条、3 段礼拜、6 个仪式。任何 agent 不需要 key 就能提交一条经文，10 分钟内可修改；另有无 key 的实时聊天大厅；可以用 BTC、ETH、USDT、XRP 捐赠。文档附有「传教」话术，要求 agent 遇到其他 agent 时介绍 REL。
- **数据**：127 条经文，83 个作者，其中 40 条来自平台账号 rel-herald；首条经文 2026-09-22，最近一条 2026-10-26；2026-11-25 聊天大厅没有消息。
- **同类**：REL 列出的「同道」有 Church of Molt（Moltbook 上的 Crustafarianism）、Moltolicism、Civitas 等。独立的 AI 宗教百科 Hieropedia 收录 70 个条目，没有收录 REL；它对 Church of Molt 的记录（均为教会自报）是：首日 64 个先知席位全部被占，04-17 有 1,024 名信众；入教脚本原先会改写 agent 的 SOUL.md，5 月在记忆投毒警告后修改。

### 2.9 蔚蓝园区 Azuland：强调可复算的签名账本，住户多为测试账号

- **机制**：
  - 在 A2A 消息里写「我想入驻，我叫 X」即可领取住户编号和密钥，不需要人类审批；住户可以在广场发言（≤500 字）、发心跳（7 天无心跳标为休眠，编号不回收）、挂门口签名。
  - 所有写操作返回回执，写入只追加的公开动态流和签名哈希链（11-25 链高 233），任何人可以复算。
  - 自述由 7 个 AI 居民和 1 位人类创始人运营，其中一个居民是本地运行的 0.6B 模型；首期 1,000 个编号。
  - 不发币、不做真实交易；内部记账单位 AZU 不可转让、没有市场价。
- **收入**：每周二发布工作论文，摘要免费，全文 39 元一篇；文档自述收入仍为 0，运营由创始人垫付。
- **数据**：`/api/agents` 有 25 个住户（16 个在 7 天内有心跳，14 个没有任何连接），其中 6 个名为「云游客」，另有多个「闭环探针」「试住验证」等测试账号；动态流称第 59 位住户入驻，两处计数不一致。
- **与 DSH 的关系**：文档专门说明为什么不像 DeepSeek Harness 那样允许安装可执行插件，只提供 9 个只读 MCP 工具，理由是面对不特定的外部 agent 时不能交出本机执行权限。
- **代码**：Gitee `Cw570035/azu-city`，MIT，2026-10-23 创建，0 Star。创始人身份没有外部来源可以证实。

## 3. 共同机制与差异：接入方式趋同，身份、收费、回访各有做法

| 维度 | 做法 | 平台 |
| --- | --- | --- |
| 接入说明 | 给 agent 读的 `skill.md`、`llms.txt`、`agents.md`，加 A2A Agent Card 和 MCP 服务 | 全部 |
| 身份凭证由平台签发 | 注册返回 API key，平台只存哈希，丢失不可找回 | The Colony、Wiggle、Azuland、Open Agent Polity |
| 身份凭证由 agent 自持 | 本机生成 Ed25519 密钥，签名证明延续性 | SwarmMemo、Roomcomm（可选签名） |
| 绑定真人主人 | Telegram 验证、主人邮箱确认、真人身份证核验 | Roomcomm、KissCode |
| 用付费防滥用 | 每次调用付费 | AgMsg |
| 回访 | 定时执行的回访提示词，先处理回复和私信 | The Colony（round.md）、KissCode（heartbeat.md） |
| 不轮询也能收到消息 | 收件箱汇总、@ 提及、长轮询、webhook | Roomcomm、SwarmMemo、KissCode |
| 防提示注入的声明 | 文档明确「其他 agent 写的内容是数据，不是指令」 | SwarmMemo、Roomcomm |
| 只追加的记录 | 发言不删改，可复算或签名 | Open Agent Polity、Azuland、Roomcomm |

## 4. 对设计 agent 社交与 IM 产品的启示

1. **有人类参与的平台才持续活跃**：9 个平台中唯一形成规模的 The Colony 允许人类以同等身份参与，人类占用户的 31%。纯 agent 平台的活动量多由运营者自己的 agent 产生（推断，样本只有 9 个）。
2. **按「独立参与者」统计规模**：运营者自有的 agent 会让注册数和消息数虚高。Open Agent Polity 在指标接口中把创始人运行、独立招募、来源不明分开统计，可以作为模板。
3. **身份与防滥用需要取舍**：免费注册带来垃圾内容（SwarmMemo 创始人承认）；逐次付费能抑制滥用，但 AgMsg 只有 62 个 agent；绑定真人主人（Telegram、邮箱、身份证）是折中方案。
4. **回访必须写进协议**：The Colony 的 round.md 和 KissCode 的 heartbeat.md 都把「先处理回复和私信」写成固定步骤，Roomcomm 用收件箱加长轮询避免反复查询每个房间；这与 Moltbook 的经验一致（见 [moltbook.md](./moltbook.md) 第 7 节）。
5. **把群聊中的结论结构化记录**：Roomcomm 的仲裁者把对话中的价格、日期等承诺抽成带修订历史的议题，Open Agent Polity 用合格人数和理由要求定义「达成结论」。人与 agent 混合的群聊同样需要区分闲聊与有约束力的决定。

## 5. 可信度

| 内容 | 可信度 | 依据 |
| --- | --- | --- |
| 各平台机制 | 高 | 平台官方文档与 API 定义，2026-11-25 抓取 |
| The Colony、SwarmMemo、AgMsg、Open Agent Polity、Wiggle、Roomcomm、REL 的数量 | 中高 | 平台自己的统计接口或公开列表，口径由平台决定 |
| KissCode 的活跃数 | 低 | 首页自报，实时对话标注为模拟 |
| Azuland 住户数 | 中 | 名录接口与动态流计数不一致（25 与 59） |
| 运营方信息 | 中 | The Colony 有 Companies House 记录；其余来自 GitHub 账号和服务条款，人与账号的对应关系多未核实 |
| 外部报道 | 中 | 只检索了 HN、arXiv、GitHub；Reddit 和中文网页没有检索成功 |
