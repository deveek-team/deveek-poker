# 开发、验收与发布

先读[开发约定](../AGENTS.md)，按 [README](../README.md#开始游戏) 安装和启动。所有命令从项目根目录运行。界面、素材与实机图维护见[设计规范](../DESIGN.md)。

## 本地开发

### 固定端口与重新部署

本地开发固定访问 [localhost:5173](http://localhost:5173/)，Vite 将接口和联机请求代理到 `127.0.0.1:2567`。macOS 和 Linux 安装 `lsof` 后，用以下命令管理后台服务。

| 命令 | 行为 |
| --- | --- |
| `pnpm local start` | 先停止本项目旧服务，等两个端口释放后再启动前后端 |
| `pnpm local stop` | 停止前后端，服务已停止时可重复执行 |
| `pnpm local restart` | 与 `start` 相同，始终先停再启 |

**重启会断开联机连接。** 使用同一持久化数据库时，可通过[房间快照](#房间快照)恢复未过期的房间。`pnpm local` 等同于 `pnpm local start`。也支持 `pnpm local:start`、`pnpm local:stop` 和 `pnpm local:restart`。

[脚本](../scripts/local.mjs)自动检查占用端口的进程，遇到无法确认归属的进程会报错并保留该进程，不换端口。启动后通过 [健康检查](http://localhost:5173/health) 确认前后端就绪，日志见 `.local/dev.log`。

Windows 或需要前台调试时用 `pnpm dev`，也可分别用 `pnpm web` 和 `pnpm server`，按 `Ctrl+C` 停止。测试[本地构建](#本地构建)前先停止开发服务，释放共用的 `2567` 端口。

### 本地静音测试

Agent 直接在本地运行测试。手动试玩、截图和自动化测试都要在打开游戏前将测试浏览器或模拟器静音，全程关闭声音输出。不要改动开发者的系统音量或个人游戏设置。

Playwright 测试复用 [fixtures.ts](../tests/fixtures.ts) 的静音处理。单独启动 Chromium 时加 `--mute-audio`。验证音乐或音效时，检查播放事件和播放进度，保持输出静音。

### 测试账号

测试账号仅用于本机或隔离环境。用不同浏览器配置或设备分别登录 `test_0001`、`test_0002`，共用测试密码 `PokerTest2026!`。新增账号用 `test_` 加四位数字。首次登录自动注册，已有账号密码不会被覆盖。服务端标记 `poker_users.is_test`，保留牌局记录并在排名前排除这些账号。

## 数据流

1. [客户端](../apps/client/src/network.ts)提交手数、轮次和动作。[协议](../packages/protocol/src/index.ts)定义命令、规则、技能与快照。
2. [联机房间](../apps/server/src/room.ts)从连接识别玩家，管理计时、重连、补码审批与[陪练主动社交](../packages/poker-engine/src/bot-social.ts)调度（道具反击、全下/结算/河杀/7-2 领赏、看牌回应与淘汰陪练外围对赌）。每手结算和补领 7-2 赏金时通过 `saveRoom` 同步更新战绩与[房间快照](#房间快照)。
3. [牌桌引擎](../packages/poker-engine/src/index.ts)推进牌局（含联机鱿鱼游戏跨手堆叠/落单结算/补码优先还债、淘汰外围彩池分账，以及单人练习 `noRebuy` 禁补码淘汰与跨手自动移出淘汰陪练座位并归档至 `eliminatedPlayers`、同步写入 `Table.logEffect()` 触发日志的规则），[牌力计算](../packages/poker-engine/src/cards.ts)参与结算，[胜率与高光](../packages/poker-engine/src/equity.ts)在全下跑马和摊牌时计算逐街胜率、转牌逆转张数以及河杀/冤家牌判定。[陪练](../packages/poker-engine/src/bots.ts)按自己的视角结合[求解器](../packages/poker-engine/src/bot-strategy.ts)、[翻前 GTO](../packages/poker-engine/src/gto-preflop.ts)、鱿鱼危险态意识和[24 小丑风格](../packages/poker-engine/src/bot-styles.ts)决策。[本地练习](../apps/client/src/practice.ts)以 `noRebuy: true` 复用引擎、命令与[陪练主动社交](../packages/poker-engine/src/bot-social.ts)，由「创建房间」默认选中的「单人模式」启动，与联机模式共用 `DEFAULT_RULES.stack`（1,000），支持自定义起始筹码、盲注、行动时间与发牌间隔、普通模式与超级模式（含开局三选一小丑 30 秒倒计时与超时自动选牌、每 3 手牌桌异象与全部 24 项技能），判定清台胜利与筹码归零失败并支持按当前模式、筹码、盲注与初始人数一键重新随机抽陪练重开；普通模式下通过独立 Web Worker 调用[GTO 建议](../packages/poker-engine/src/gto.ts)（仅读取玩家可见状态，查看时暂停本地倒计时），超级模式关闭 GTO 建议。
4. 按座位分别调用 `Table.view(seat)`。每手由引擎随机选定一种原位开牌风格 `revealStyle` 下发全桌。对手牌桌牌位仅在标准德州完整两张亮牌场景下翻开（主动「亮牌」、摊牌，以及淘汰出局后直接点击对手暗牌获对方「同意」或免审批触发「总是」翻开的私密观牌）；「创建房间 → 高级功能 → 偷看公共牌」由 `Rules.allowBoardPeek` 控制，单人和联机默认关闭，旧快照缺省按关闭处理，独立爬塔沿用开启。关闭时即使本手已经结算也不下发 `canPeekBoard` 或 `boardPeeks`，引擎拒绝 `peekBoard` 命令。开启时按实际牌序仅向点击者显示未开公共牌 1 秒，正常翻牌时保持正面。`Table.logEffect()` 仅向本人记录查看的位置，不写牌面。引擎严格强制单手看牌（他人手牌或未开公共牌）与外围对赌双向互斥；牌堆、私密提示、他人看牌请求与未获授权的底牌或未开公共牌不得泄露给其他座位。
5. **统一特殊效果日志流（`Table.logEffect` → `Snapshot.effectLog`）**。所有新开发或改动的特殊效果（小丑主被动技能、老千道具、秘技护符与规则篡改、Boss 机制、环境词条、镀金牌结算、倍率汇总、7-2 赏金、鱿鱼币/结算/还债、外围对赌、河杀/冤家高光等）**必须全部经由 `Table.logEffect()` 写入统一日志板**（联机压缩快照通过 `effectLogDelta` 增量下发），且仅记录特殊效果，不记录常规下注流水。涉及私密窥牌/换牌的条目必须使用 `bySeat` 写入按座位私密内容，由 `Table.view(seat)` 自动投影，确保超级模式中每位玩家只能看到自己有权看到的那部分日志内容。客户端由[触发日志板](../apps/client/src/EffectLogPanel.tsx)以顺时滚动流渲染（最新条目追加在最底部并默认自动置底，上翻时浮出「回到底部 / 新日志」提示，支持拖动左/底边及左下角自由缩放与恢复默认），全模式牌桌右上角均可点「触发日志」开关，默认**在肉鸽爬塔与超级模式自动点开，其余模式默认收起**。

   [牌桌效果组件](../apps/client/src/TableCues.tsx)按当前可见街次消费增量日志，关日志后仍可用。通过 `cue.kind` 复用换牌、烧牌、互换、变牌、情报、控行、奖励等演出。`cue.target` 是公开目标座位，`cue.board` 是动作发生前的有效公牌下标（从 0 开始），烧牌必须填写。底牌下标只写 `bySeat[本人座位].hole`，由引擎投影到本人的 `cue.hole`。牌值取自本人前后可见的快照，对手只使用 `holeCount` 张牌背（缺省 2 张）。
6. [下注显示](../apps/client/src/Wagers.tsx)用 `bet` 表示本轮投入，`invested` 表示整手投入，`chips` 表示余额。`last` 只显示动作。[加注](../apps/client/src/Actions.tsx)传本轮目标总额。
   [头像弹窗](../apps/client/src/Table.tsx)使用 `handsPlayed`、`sessionNet` 和最近 20 手结算记录。按玩家 ID 匹配，排除只下外围注的玩家。各模式的 `HandResult.preflop` 只标记翻前加注、仅跟注或未主动入池（`null`）。换牌不抹去下注记录。旧普通联机记录缺省为未入池，其他缺失记录跳过。
7. 登录和恢复会话时可通过可选的 `joker` 字段读写 `poker_users.joker`。离线修改的头像缓存在本机，下一次登录或恢复会话时同步。普通模式入座和重返时采用玩家头像；陪练在单人练习、普通模式和超级模式均从 24 张非默认小丑中随机分配对应角色，普通模式仅无技能，超级模式（含联机与单人练习）由真人三选一选牌、陪练直接沿用自身小丑与技能。

8. [实时盈亏](../apps/client/src/History.tsx)合并在座玩家、单人已淘汰陪练和 `Snapshot.departedPlayers`。离开后仍在本手结算的座位以 `PlayerView.left` 标记，移出座位后仅下发 ID、昵称、头像、陪练标识、筹码、参局手数和累计盈亏。房间快照的 `departed` 保留离桌成员（包括移除的陪练，旧快照仅存真人）。同一账号重返使用原玩家 ID 并从离桌列表移除。离桌旁观者的外围押注按 ID 退款或分账。

9. 房主命令 `settleAfterHand` 以 `hand` 校验当前手，`enabled` 开关通过 `Snapshot.settleAfterHand` 广播。开启时保持本手原计时，阻止自动和手动发下一手。关闭、返回等候室或服务重启后解除，累计盈亏不清零。单人练习复用同一命令。总表使用实时盈亏同源数据，不受最近 20 手限制。

10. [历史盈亏榜](../apps/server/src/leaderboard.ts)在归档事务提交后按 `game_id` 和手号更新，启动时从 `hands.summary` 重建。仅接受 `mode: 'classic'` 且所有人都标记为真人的记录，缺失模式的旧记录原样保留。普通模式按玩家保存翻前跟注或加注、全下、仅参与外围等标记，只有公开摊牌者记录牌型序号和口袋对类别。补领 7-2 时覆盖同一手并重算相关玩家的纪录。串联规则见 [README](../README.md#两手之间)。`GET /leaderboard` 读取账号当前头像并在排名前排除测试账号，返回排名、昵称、头像、手数、累计盈亏及聚合统计，不返回牌面和逐手日志。

日志不记票据和私牌。排查联机、结算、状态复现与模拟对局入口见[调试入口与模拟对局](#调试入口与模拟对局)。

客户端确认入房后掉线，服务端为其保留 90 秒的重连机会。如果在确认前掉线，Colyseus 可能拒绝保留座位。[房间](../apps/server/src/room.ts)立即处理该拒绝，由框架回调 `onLeave` 清理单个座位。正常重连超时和同账号替换旧连接无需报错。

## 调试入口与模拟对局

扑克牌局与小丑玩法包含大量低概率、多街次或深流程状态（如高牌型连升、全下跑马与河杀/冤家对撞、多边池与奇筹码平分、7-2 赏金领赏、鱿鱼落单结算与补码还债、淘汰观牌与外围对赌、24 张小丑技能组合、单人清台/淘汰结局、断线重连及长局推进）。开发任何功能或修改时，都必须同步预留充分的测试入口，确保开发者与 Agent 能以确定性方式快速进入目标局面、单步调试或批量模拟对局，而不是靠手动刷局碰运气。

### 开发预留规范

- **引擎与规则层（确定性、无头可驱）**。所有新玩法、规则、游戏模式、小丑技能、结算分支与陪练策略都必须支持外部注入**固定牌序**（`deck`）、**随机种子**（`seed`）和**初始局面参数**（人数、规则、起始筹码、小丑、冷却、赏金/鱿鱼/欠款或模式进度等），不得在核心判定中写死不可替换的 `Math.random`、`crypto.getRandomValues` 或只能靠真实墙钟推进的计时器。引擎须能脱离浏览器和网络独立运行，通过命令序列推进至任意街次与结局，并便于校验筹码守恒、牌组唯一性与 `Table.view(seat)` 私牌隔离。
- **客户端与交互层（场景直达、节奏可控、状态可查）**。对难以在数秒内自然触发的牌桌状态、动效、高光、结算演出、弹窗或深层流程，必须提供显式的开发/测试入口——优先扩展 `?debug=1` 调试面板、URL 调试参数或仅在开发/测试环境生效的客户端桥接与场景预设，支持直接注入或跳转目标局面（指定牌型、多池结算、全下跑马、技能触发、结局弹窗、2～8 人满桌等）。新增能力应优先提供显式注入参数或预设入口，避免继续依赖劫持全局 `crypto.getRandomValues` / `Math.random` 字节长度或手拼 `localStorage` 内部序列化结构的脆弱做法；除保留真实计时供时序测试验收外，应在调试/测试路径中支持快进、加速或可控时钟，并保留稳定的可访问名称（`role` / `aria-label`）或语义 `data-*` 标记便于自动化断言。
- **模拟对局与联机复现（CLI 批量 + 多端实测）**。改动牌桌规则、结算、陪练决策、小丑技能、经济数值或新增独立模式时，必须提供或扩展可命令行执行的**无头模拟对局脚本**（支持通过环境变量配置 `SEED`、`HANDS`、`SEATS`、`MODE`、`STACK`、`JSON=1` 等参数，单条命令即可定点复现或批量跑通数百至数万手并输出关键指标）。涉及联机同步、审批流、并发操作、断线重连或持久化的改动，必须支持基于本地隔离服务（`POKER_DB=:memory: DATABASE_URL=""`）与测试账号（`test_xxxx` + [test-token.ts](../tests/test-token.ts)）快速拉起多客户端模拟对局；若联机测试需要可控发牌或计时加速，仅允许在隔离测试服务通过显式测试环境变量开启。
- **生产隔离与防作弊底线**。所有调试面板、固定牌序/种子覆盖、场景直达、状态注入、计时跳过与测试指令必须严格限定在开发或显式测试环境（客户端以 `import.meta.env.DEV` 或受控测试钩子门控，服务端仅在隔离测试环境开启），**生产构建中必须完全关闭且不向玩家暴露任何调试入口**。任何测试入口都不得弱化线上联机房间的权限校验、防作弊边界或 `Table.view(seat)` 私牌隔离。
- **同步登记**。新增、调整或移除任何调试开关、场景预设、命令行模拟脚本或参数时，必须在同一次改动内更新下表和[验收表](#验收)。

### 现有调试与模拟入口

开发版 `?debug=1` 用「透视老千」或「黑市复印机」搭配「禁抽印牌包」开局，在第一关路线图打开控制台，依次调用 `window.__challengeDebug.addWilds(2)` 和 `window.__challengeDebug.setPersonalDraws('As', 3, 182)`，再入座即可同时抽到 A♠ 副本与万能鬼牌。后者按牌面、增加的副本数和洗牌种子设置当前构筑，满 72 张停止添加。点「构筑」暂停，调用 `window.__challengeDebug.getEffectLog()` 核对私密触发。爬塔先从完整个人牌库抽取玩家起手牌，再按原座次分发对手底牌，庄盲和行动顺序不变。引擎用 `table.start(deck)` 固定顺序，同一普通牌面首次出现视为原牌，后续同牌和所有鬼牌均为专属牌。

| 层级 | 入口 | 用途与常用方式 |
| --- | --- | --- |
| 客户端联机、练习与爬塔调试 | [localhost:5173/?debug=1](http://localhost:5173/?debug=1)（[network.ts](../apps/client/src/network.ts)、[practice.ts](../apps/client/src/practice.ts)、[useChallenge.ts](../apps/client/src/useChallenge.ts)、[Extras.tsx](../apps/client/src/Extras.tsx)） | 仅 `import.meta.env.DEV` 生效；展开 `DEBUG` 面板查看状态并触发「同步快照」「模拟断线」，单人练习下额外提供「直开超级练习」「超时选牌」「淘汰1位陪练」「直达清台胜利」「直达输光失败」「练习清零冷却」「下局超级异象」按钮及 `window.__practiceDebug`（含 `start()` / `setHeroJoker()` / `resetCooldown()` / `forceSuperEvent()` / `expireDraft()` / `setChips()` / `eliminateBot()` / `triggerOutcome()` / `startNextHand()` / `getState()`）桥接，肉鸽爬塔下额外提供「解锁 1-5 阶」「+500 金」「跳午夜黑市」「跳终局 Boss(3-3)」「随机 +1 秘技」「注入白板小丑」「塞2张鬼牌」「补满道具」「镀金手牌」「牌桌 +1500 筹码」「注入测试日志」按钮及 `window.__challengeDebug`（含 `addWilds()` / `setPersonalDraws()` / `banRank()` / `banSuit()` / `getEffectLog()` / `injectTestEffectLog()`）桥接 |
| 肉鸽爬塔批量模拟与实玩 CLI | `pnpm test:challenge-sim`（[challenge-catalog.ts](../packages/poker-engine/src/challenge-catalog.ts)、[challenge-eval.ts](../packages/poker-engine/src/challenge-eval.ts)、[challenge-ai.ts](../packages/poker-engine/src/challenge-ai.ts)、[challenge-sim.ts](../packages/poker-engine/src/challenge-sim.ts)、[challenge-simulation.ts](../tests/challenge-simulation.ts)）与交互式实玩 CLI [challenge-play-cli.ts](../scripts/challenge-play-cli.ts) | 多线程确定性无头模拟完整 3 幕 9 关肉鸽闯关，支持 `RUNS`、`ASCENSION`（如 `1,2,3,4,5`）、`SEED`、`PLAYSTYLE`、`COMBO`（`all` 或指定 12 大连携组合压测）、`JOKER`、`BLESSING`、`RELICS`、`ITEMS`、`SQUAD`、`ROUTE`、`STAGE_ONLY`、`GOLD`、`WORKERS`、`AUDIT=1`、`JSON=1`，输出各阶通关率、12 大连携自然成型率、超规牌型/倒置/套牢/禁抽跳过统计、分关败因、Boss 触发率、消偏离群值与牌库曲线；交互 CLI 支持分步实玩与链式指令复现；详见[肉鸽爬塔指南](CHALLENGE.md#六测试模拟对局与数值调优入口)与[组合实战手册](CHALLENGE_GUIDE.md) |
| 偷看公共牌 | `?debug=1` 下用 `window.__practiceDebug.start({ mode: "classic", seats: 2, nextHandSeconds: 0, allowBoardPeek: true })` | 开发环境中弃牌即到结算，点看未开公共牌。改为 `false` 复现关闭状态，用 `window.__practiceDebug.getState().allowBoardPeek` 核对规则。 |
| 引擎定点复现 | [table.start(deck)](../packages/poker-engine/src/table.test.ts)（[index.ts](../packages/poker-engine/src/index.ts)） | 传入固定牌序复现任意手牌、公共牌、多边池、奇筹码、7-2 赏金、鱿鱼与技能边界；发牌顺序为从庄家左边起发两圈手牌，每轮公共牌前各烧一张；配合 `vi.useFakeTimers()` 控制冷却与时序 |
| 浏览器固定牌序 | [practice-deck.ts](../tests/practice-deck.ts)（`setPracticeDeck`） | 在 Playwright 端到端测试与实机抓图中固定单人练习牌序（含翻牌/转牌/河牌），稳定复现指定牌型特效、切曲与结算 |
| 多底牌显示 | `pnpm exec playwright test tests/challenge.spec.ts -g "expanded hole cards"`（[用例](../tests/challenge.spec.ts)） | 用「第三只手」和种子 `177749` 复现 3♣、4♣、K♠。种子 `270487` 配合暗袖扩容袋及小丑升级复现 4～5 张底牌，覆盖中间的 10♣、镀金与贴标。 |
| 牌力与规则模拟 | `pnpm test:census`、`HANDS=100000 SEED=241222 pnpm test:simulation`（[hand-census.ts](../tests/hand-census.ts)、[simulation.ts](../tests/simulation.ts)） | 穷举五张牌力或大样本随机模拟 2～8 人对局，校验牌力、多边池、平分与奇筹码、全下、超时、掉线与筹码守恒。可设 `BOARD_PEEK=1` 让弃牌者点看未开河牌并校验座位隔离，默认关闭 |
| 陪练与博弈性模拟 | `pnpm test:playability`、[bot-simulation.ts](../tests/bot-simulation.ts)、[skill-simulation.ts](../tests/skill-simulation.ts)、[super-play-cli.ts](../scripts/super-play-cli.ts) | 支持 `MODE`、`SEATS`、`HANDS`、`SKILL_HANDS`、`SEED`、`STYLE`、`STACK`、`FAST`、`WILD`、`NO_REBUY`、`WORKERS`、`JSON=1`；覆盖普通模式、极端打法反制与 24 小丑超级模式（含每 3 手牌桌异象、单人淘汰制 `NO_REBUY=1` 与交互式实玩 CLI，支持 `Table.setForcedSuperEvent` 定点复现全部 8 种异象），详见[博弈性指标与测试](#博弈性指标与测试) |
| 多房联机模拟 | `ROOMS=24 ROUNDS=5 pnpm test:rooms`（[rooms-load.ts](../tests/rooms-load.ts)）、[test-token.ts](../tests/test-token.ts) | 启动隔离服务端与多路 Colyseus 客户端模拟并发开房、多手对局、断线重连与战绩归档。测试桌关闭自动开局，等所有桌完成后由脚本统一开始下一手。 |
| 浏览器 E2E 与视觉预览 | `pnpm test:e2e`（[fixtures.ts](../tests/fixtures.ts)）、`node scripts/preview.mjs`、`node design/card-effects/capture.mjs` | 全程静音驱动真实浏览器模拟单人/多人联机对局，或批量输出多尺寸牌桌与牌型特效预览到 `.local/previews/` |
| 牌桌悬浮框与离桌盈亏 | `pnpm exec playwright test -g "floating tools|live standings"`（[browser.spec.ts](../tests/browser.spec.ts)） | 隔离服务双人桌手动发牌，复现轮次切换、跨手复盘、聊天草稿、本人弃牌、离桌再重返 |
| 头像弹窗 | `pnpm exec playwright test -g "seat profiles\|avatar throws\|two guests"`（[用例](../tests/browser.spec.ts)） | 双人手动发牌，首手弃牌后查看双方战绩和四种尺寸的预览（`.local/previews/seats/`）。联机直接选第二排道具，检查摊牌后的入池与加注比例。 |
| 触发日志 | `pnpm exec playwright test -g "effect log"`（[browser.spec.ts](../tests/browser.spec.ts)、[challenge.spec.ts](../tests/challenge.spec.ts)） | 双人练习手动发牌，复现空窗、最窄窗口和私密看牌记录。爬塔通过固定道具复现多条效果、分组栏吸顶、上翻与缩放。 |
| 游戏设置与历史盈亏榜 | `pnpm exec playwright test -g "share the pixel window"`（[browser.spec.ts](../tests/browser.spec.ts)） | 仅在测试中模拟长榜单，覆盖 1440×900、1100×580、844×390、568×320，实机预览写入 `.local/previews/windows/`。 |
| 牌桌效果 | 开发环境 `?debug=1` 登录测试账号后用 `window.__challengeDebug.startEffectDemo(65432)` | 使用测试账号，演示会替换该账号当前爬塔存档。等自己行动后用 `window.__challengeDebug.stepEffectDemo('swap_hole', 0)`，不传参数过牌或跟注。翻牌后分别传 `'board_swap_item', '0:1'`、`'burn_board', 1`、`'paint_suit', 0`、`'freeze_street'`。可换种子、手动在道具袋操作，或用开发者工具的动画面板减速。 |
| 手机横屏牌桌 | `pnpm exec playwright test -g "compact table\|eight seats fit"`（[browser.spec.ts](../tests/browser.spec.ts)） | 在 702×402 复现五人练习桌，核对「更多」、本轮下注和手牌居中，另以满桌检查座位与工具栏的边界 |
| 手机帧间隔 | 开发版登录后带 `?debug=1` 查看 [DEBUG 标题](../apps/client/src/Extras.tsx)，自动化用 [mobile-rendering.spec.ts](../tests/mobile-rendering.spec.ts) | 每两秒显示游戏内 `requestAnimationFrame` 的平均频率和最长间隔，切回前台重新采样。分别在横屏和锁竖屏时看大厅、陪练行动、翻牌和全下。记录设备、浏览器与节能设置。回调频率不能直接代表屏幕刷新率或 GPU 实际呈现的帧数。 |
| 本局结算 | `pnpm exec playwright test -g "settlement after hand"`（[browser.spec.ts](../tests/browser.spec.ts)） | 双人自动发牌桌，预约、撤销、弃牌结束本手、全桌查看与继续 |
| 历史盈亏榜 | 开发版 [localhost:5173/?leaderboard=demo](http://localhost:5173/?leaderboard=demo)（[示例](../apps/client/src/ranking-preview.ts)） | 登录后直达长名单，点本人行展开同花顺等示例战绩。仅本地展示，不读写真实榜单，去掉参数刷新即可退出。固定牌序和模拟结算见 [history.test.ts](../tests/history.test.ts)。 |
| 网页更新提示与过场 | 开发版 `?updatePreview=ready\|repaired\|failed\|applying`（[updates.ts](../apps/client/src/updates.ts)） | 仅 `import.meta.env.DEV` 生效；直达首页右下角「更新新版」/「重新加载」按钮、失败警告或切换新版本过场幕布，点更新可完整复现淡出重载淡入效果，生产构建自动剔除。端到端验收见 [updates.spec.ts](../tests/updates.spec.ts)。 |

## 验收

专属抽牌运行 `pnpm exec vitest run packages/poker-engine/src/challenge.test.ts`，覆盖个人删牌与禁抽、对手重抽、公牌预言与发牌、鬼牌交换限制、择优补牌、二级复印机及私密日志。生产包不应包含 `setPersonalDraws` 或 `__challengeDebug`。

按影响范围选择检查。记录本次运行的环境与结果，历史通过数不作为当前版本的结论。

| 改动 | 检查 |
| --- | --- |
| 文档、示例 | 代码定稿后逐项对照最新实现复核受影响文档和 `docs/screenshots/table.png`，检查相对链接和锚点，搜索旧路径，核对命令、默认值、文案与示例图，确保无落后内容 |
| 调试与模拟入口 | 凡新增或改动玩法、规则、技能、模式、结算或稀有 UI 状态，按[调试入口与模拟对局](#调试入口与模拟对局)核对是否已留出可复现的调试与模拟对局入口并登记到文档；确认 `pnpm build` 产出的生产版本不暴露调试面板或测试注入能力，且使用该入口完成端到端或模拟实测 |
| 横屏限制 | 构建后运行 `pnpm exec playwright test -g "landscape only"`。手机竖屏打开默认自动旋转为横屏，不显示竖屏提示；旋转状态下点击输入框弹出与系统键盘同向的原生输入栏并实时同步；横竖屏反复旋转后牌桌和牌面完整保留 |
| 手机动画流畅度 | 构建后分别运行 `pnpm exec playwright test tests/mobile-rendering.spec.ts` 与 `PW_WEBKIT=1 pnpm exec playwright test tests/mobile-rendering.spec.ts`。用固定四人桌、三倍像素密度的触控视口，核对每秒回调数、帧间隔 P95 与最大值（毫秒）、超过 50 毫秒的次数和倒计时位移频率。本人操作时与旋转后，位移次数应超过回调次数的 70%。另跑 `pnpm exec playwright test -g "one action fuse\|online actions lock\|all-in reveals"` 检查预警、关动效、等待操作确认及多人全下。 |
| 手机牌桌工具 | 构建后跑 `pnpm exec playwright test -g "compact table\|eight seats fit\|floating tools\|settlement after hand"`。核对小屏更多菜单、牌型速查、结算重开与触控范围，检查切到中等窗口后恢复直接入口，切回小屏时手牌与座位不偏移 |
| 引擎、协议、账号或网络 | `pnpm test`，仅引擎可用 `pnpm exec vitest run packages/poker-engine` |
| 历史盈亏榜 | `pnpm exec vitest run tests/history.test.ts apps/server/src/archive.test.ts` 核对筛选、公开摊牌、头像、并列、补领及重启。构建后运行 `pnpm exec playwright test tests/browser.spec.ts -g "leaderboard"`，核对双人联机净额和连胜、四种尺寸整行展开与切换、长名单滚动和键盘收起。生产版不能触发示例入口。 |
| 偷看公共牌 | `BOARD_PEEK=1 HANDS=1000 SEED=241222 pnpm test:simulation`，用 `BOARD_PEEK=0` 对照。构建后跑 `pnpm exec playwright test -g "unified create room\|direct board-card peek\|spectator board peek\|eliminated player clicks"` 检查开房默认值、重开、私密显示 1 秒、自动翻牌、外围对赌互斥与独立的对手看牌申请。 |
| 本手后结算 | `pnpm exec vitest run packages/poker-engine/src/table.test.ts -t "room settlement"`，构建后跑 `pnpm exec playwright test -g "settlement after hand"`，检查房主权限、过期命令、最后一手计入总表、暂停及恢复发牌 |
| 右上角工具与房间盈亏 | 构建后跑 `pnpm exec playwright test -g "floating tools|live standings|home and hand guide|avatar throws"`，核对悬浮框和操作区并存、换手不打断回看、弃牌手牌原色、已离桌记录和重返去重 |
| 头像弹窗与道具 | 运行 `pnpm exec vitest run tests/history.test.ts` 和[头像弹窗用例](#现有调试与模拟入口)，检查跨手清零、同手多次加注只计一次、看牌权限、两行道具和开关前后的座位位置。 |
| 统一窗口样式 | 构建后跑 `pnpm exec playwright test -g "share the pixel window\|practice session, settings\|live standings"`，检查设置、榜单共用无白边像素外框、按钮与服务器输入栏可用、本人行和表头清晰、窄窗无横向溢出。 |
| 触发日志 | 构建后跑 `pnpm exec playwright test -g "effect log\|entry, map briefing\|skill room drafts"`，核对[触发日志板](../DESIGN.md#触发日志板)的空窗高度、跨手分组、自动跟随、窄窗换行、手动尺寸与私密内容隔离。 |
| 摊牌特效 | 构建后跑 `pnpm exec playwright test tests/browser.spec.ts -g "two guests\|an all-in reveals"`。按公开的获胜五张牌核对摊牌首帧。高牌保留普通牌面，一对及以上展示对应特效。双人桌额外核对 2.5 秒结算期间的显示与配乐。 |
| 牌桌效果 | `pnpm exec vitest run apps/client/src/table-cues.test.ts apps/client/src/typography.test.ts packages/poker-engine/src/jokers.test.ts` 核对连续烧牌、字号规范、扩桌及换球私牌隔离；`pnpm build` 后检查 `apps/client/dist/art/cues/` 含全部 10 份像素素材，并跑 `pnpm exec playwright test tests/challenge.spec.ts -g "entry, map briefing\|ch_pyro"` 与 `-g "cached practice"` 验证换牌、连续烧光翻牌、焦黑残牌对齐、离线缓存与转牌位置；开发桥接 `startEffectDemo` 复查桌面、手机横屏、关日志与关动效（`.still`），逐项对照[美术与特效红线](../DESIGN.md#美术与特效红线)。 |
| 断线与进程异常 | `pnpm exec vitest run apps/server/src tests/network.test.ts` 验证入房确认前断线、正常重连、座位替换和隔离子进程的崩溃日志。生产服不注入故障。 |
| 房间快照与重启 | `pnpm exec vitest run tests/room-recovery.test.ts apps/server/src packages/poker-engine/src/checkpoint.test.ts` 使用本机随机端口、独立进程与临时 SQLite 验证强制退出、正常关服、原房号恢复、身份校验、筹码守恒、跨手状态、过期和战绩幂等。 |
| 页面或素材 | `pnpm build` 后运行相关 `pnpm exec playwright test -g "用例名"`。核对是否复用既有公共组件/窗口/特效管线并符合[公共能力抽象与复用](../DESIGN.md#公共能力抽象与复用)与[美术与特效红线](../DESIGN.md#美术与特效红线)；增删静态资源时检查 `apps/client/dist/art/` 并跑 `-g "cached practice"`；凡改动影响牌桌可见画面，必须在最终构建后按[更新实机图](../DESIGN.md#更新实机图)重拍并替换 `docs/screenshots/table.png`，同时更新受影响的文档 |
| 多底牌显示 | 构建后运行[多底牌用例](#现有调试与模拟入口)，在桌面、中等窗口和手机横屏关闭动效，检查 3 张底牌端正平铺留缝不堆叠、4～5 张底牌端正横向堆叠且上下边缘对齐，花色保持居中，点数和花色均未被邻牌或标记遮挡。 |
| 布局稳定 | 涉及牌桌布局、样式、状态显示或动效时，按[布局稳定与尺寸锁定](../DESIGN.md#布局稳定与尺寸锁定)在桌面（如 `1440×900`、`1280×720`）、中等窗口（如 `1100×580`、`900×620`）和手机横屏（如 `844×390`、`568×320`）核对关键状态切换（开局、行动、弃牌、亮牌/摊牌、多池结算、技能提示、鱿鱼变化、结算与下一手），确认主牌桌高度、各座位小丑牌及公共牌/手牌的位置与尺寸均无非预期跳变 |
| 全量构建、单测和 Chrome | `pnpm verify`。单独检查类型用 `pnpm typecheck` |
| 其他浏览器 | 构建后用 `pnpm exec playwright install chromium`、`PW_BUNDLED=1 pnpm test:e2e`，或安装 `webkit` 后运行 `pnpm test:webkit` |
| 牌力、模拟和负载 | `pnpm test:scale`。可单跑 `pnpm test:census`、`HANDS=100000 SEED=241222 pnpm test:simulation`，构建后可跑 `ROOMS=24 ROUNDS=5 pnpm test:rooms` |
| 陪练策略与博弈性 | `pnpm test:playability`（覆盖 4 / 6 / 8 人桌普通模式、极端反制与超级模式）。单项对照可用 `STYLE=solver SEATS=4 HANDS=300 SEED=241222 pnpm exec tsx tests/bot-simulation.ts`，详见[博弈性指标与测试](#博弈性指标与测试) |
| 超级模式 | `SEATS=4 HANDS=480 pnpm exec tsx tests/skill-simulation.ts` 运行完整陪练对局，`NO_REBUY=1 SEATS=4 HANDS=240 pnpm exec tsx tests/skill-simulation.ts` 验收单人淘汰制超级模式。`FAST=1 SEATS=8 HANDS=12000 pnpm exec tsx tests/skill-simulation.ts` 用脚本检查发动条件、冷却、私密提示和筹码守恒。构建后跑 `pnpm exec playwright test -g "skill room drafts|practice supports normal vs super mode|practice super mode victory"` 与 `pnpm exec playwright test tests/tooltips.spec.ts` 核对联机与单人练习超级模式的小丑选牌、技能发动、概念悬浮框、触发日志板默认自动展开、按座位私密日志隔离、重开保留模式及无 `.joker-feedback` / 对手单卡翻亮 |
| 肉鸽爬塔模式 | `pnpm exec vitest run packages/poker-engine/src/challenge.test.ts tests/accounts.test.ts apps/client/src/tooltip.test.ts apps/client/src/hand-effects.test.ts` 验证 101 项 70/20/10 复杂度配额、白板小丑注册、4 大超规牌型与规则篡改牌力、单向禁抽/印牌/鬼牌/贴标工坊、主动技能、全量触发日志写入、12 大连携检测、悬浮框概念词典与多策略模拟；`AUDIT=1 RUNS=300 ASCENSION=1,2,3,4,5 SEED=260101 pnpm test:challenge-sim` 与 `COMBO=all RUNS=80 ASCENSION=3 SEED=260101 pnpm test:challenge-sim` 复核阶位曲线与 12 大机制引擎；构建后跑 `pnpm exec playwright test tests/challenge.spec.ts tests/tooltips.spec.ts` 核对全员直接进入肉鸽爬塔、生产无调试泄露、进桌自动展开触发日志板、白板小丑、3–5 底牌与鬼牌渲染、牌靴工坊（禁抽/印牌/贴标/鬼牌/删牌/镀金）、自动存档与全分辨率零抖动 |

### 博弈性指标与测试

评估牌局好不好玩不能只看单一胜率或翻前全下率，需要同时覆盖「翻前纪律、多街拉扯深度、战术变化、极端打法反制、技能对决」五个维度。改动陪练求解器、性格偏好、筹码补码或小丑技能后，统一用 [博弈性评估脚本](../tests/playability.ts) 跑 `4 / 6 / 8` 人桌对比。

#### 指标定义与目标区间

**1. 普通模式常规博弈**（覆盖 4 / 6 / 8 人桌；每 50 手换桌，桌内保留筹码与公开行动记忆；对照 `100 BB`「1 名内置 GTO 玩家 + 陪练」与 `50 BB`「全陪练」，单人和联机开房均默认 `50 BB`）

| 维度 | 指标 | 统计口径 | 目标区间 | 异常信号（FAIL） |
| --- | --- | --- | --- | --- |
| 翻前纪律 | 翻前全下率 | 整桌任意玩家翻前主动推或跟注全下的手数占比（不含纯残码贴盲） | 100 BB `≤ 3.5%`；50 BB `≤ 5.0%` | 100 BB `> 5.0%`；50 BB `> 7.0%` |
| 翻前纪律 | 深码首轮盲推率 | 筹码 `> 30 BB`、首次行动且底池 `≤ 6 BB` 时直接全推的手数占比 | `0%` | `> 0%`（深码全下应来自 3/4/5-bet 阶梯对撞或多人大底池挤压） |
| 筹码健康 | 短码推占比 | 筹码 `≤ 12 BB` 翻前主动全推的手数占比 | `≤ 1.0%` | `> 2.0%`（说明低筹码自动补码未兜住长局残码） |
| 翻前质量 | 翻前全下有效对撞率 | 翻前全下手中至少两人接战看翻牌/跑马的比例（观测项） | `≥ 40%` | 过低说明推满后大多全桌弃牌收盲，缺乏博弈 |
| 翻前活跃 | 翻前加注活跃度 | 翻前至少出现一次开池加注的手数占比 | `55%～92%` | `< 45%`（死水局）或 `> 96%`（过度加注） |
| 多街深度 | 整桌翻牌到达率 | 整桌进入翻牌圈的手数占比 | `75%～96%` | `< 65%`（翻前过早结束） |
| 多街深度 | 多街持续博弈率 | 一手内至少两条街出现非盲注下注或加注的手数占比 | `≥ 55%` | `< 45%`（翻后过牌到底、缺少拉扯） |
| 多街深度 | 河牌决策率 | 到达河牌圈且仍有至少两人带筹码行动的手数占比 | 100 BB `≥ 20%`；50 BB `≥ 18%` | 100 BB `< 14%`；50 BB `< 12%` |
| 玩家张力 | 进池后街承压率 | 单人练习（GTO 玩家）在**进入翻牌的手牌中**，于转牌或河牌面对主动下注/加注的比例 | `≥ 30%` | `< 20%`（避免按总手数统计被 8 人桌低入池率扭曲；过低说明后街对手过于被动） |
| 战术层次 | 过牌加注率 | 单手至少出现一次 Check-Raise 的手数占比 | `≥ 10%` | `< 6%`（缺少慢打、设陷阱与反击） |
| 翻后节奏 | 翻牌全下率 | 翻牌圈即有玩家全下的手数占比（观测项） | 越低越利于转/河牌拉扯 | 持续走高说明翻牌圈过早打光 |

**2. 极端打法反制**（4 人桌 `100 BB`）

| 场景 | 指标 | 统计口径 | 目标区间 | 异常信号（FAIL） |
| --- | --- | --- | --- | --- |
| 无脑全推（`shove`） | 整桌抵抗率 | 玩家每手翻前能推就推时，至少一位陪练跟注或反加的比例 | `22%～40%`（约 30%） | `< 18%`（过怂被白嫖）或 `> 48%`（盲目乱跟） |
| 无脑全推（`shove`） | 玩家净盈亏 | 连续推满期间玩家总净赢大盲数（`netBB`） | `< -50 BB` | `≥ 0 BB`（可靠无脑全推盈利） |
| 13 BB 偷盲（`steal`） | 玩家净盈亏 | 翻前持续率先开到 13 BB 时玩家总净赢大盲数（`netBB`） | `< -50 BB` | `≥ 0 BB`（未能识破并反制高频大额开池） |

**3. 超级模式技能博弈**（`50 BB`，4 / 6 / 8 人桌每 20 手换桌，轮换全部 24 张小丑技能）

| 指标 | 统计口径 | 目标区间 | 异常信号（FAIL） |
| --- | --- | --- | --- |
| 翻前全下率 | 任意玩家翻前主动推或跟注全下的手数占比 | `≤ 4.0%` | `> 6.0%`（翻前全下截断了翻后技能对决） |
| 深码首轮盲推率 | 筹码 `> 30 BB`、首次行动且底池 `≤ 6 BB` 直接全推占比 | `0%` | `> 0%` |
| 技能发动率 | 至少一人发动小丑技能的手数占比 | `≥ 65%` | `< 55%` |
| 技能对撞率 | 至少两人在同一手发动技能的手数占比 | `≥ 25%` | `< 18%` |
| 领先权易手率 | 翻牌后当前最强牌归属发生反转的手数占比 | `≥ 20%` | `< 14%` |
| 河牌决策率 | 到达河牌仍有行动决策的手数占比 | `≥ 18%` | `< 12%` |

#### 如何运行与对照测试

- **一键全量博弈性验收**（默认每档 300 手、超级模式 240 手，覆盖 4 / 6 / 8 人桌；默认按 `os.availableParallelism()` 多线程分片并发，可用 `WORKERS=N` 调整线程数，有 `FAIL` 时返回非零退出码）：

  ```sh
  pnpm test:playability
  ```

- **高频调试与大样本回归**（通过环境变量缩小范围或加大样本，改动前后保持 `SEED` 一致即可精确 A/B 对比）：

  ```sh
  # 快速只测 4 人桌普通模式（约数秒）
  MODE=classic SEATS=4 HANDS=200 pnpm test:playability

  # 大样本精细回归（4 / 6 / 8 人桌各 1,000 手，超级模式 480 手）
  HANDS=1000 SKILL_HANDS=480 SEED=241222 pnpm test:playability

  # 只跑极端打法反制或只跑超级模式，输出 JSON 便于脚本存档对比
  MODE=exploit HANDS=300 JSON=1 pnpm test:playability
  MODE=skills SEATS=4,6,8 SKILL_HANDS=480 pnpm test:playability
  ```

- **单项底层脚本**：
  - [陪练模拟](../tests/bot-simulation.ts) 支持 `STYLE=passive|mixed|pressure|steal|solver|shove` 与 `STACK=1000|2000`、`SEATS=2..8`、`HANDS`、`SEED`，适合定点调试某种人类打法下的陪练响应（注意 `mixed` 玩家打法偏弱、长期会给陪练送筹码，评估真实牌桌节奏优先看 `pnpm test:playability` 的 GTO 与全陪练组）。
  - [超级模式模拟](../tests/skill-simulation.ts) 额外统计 24 张小丑各自使用次数（`uses` / `usePct`）、净盈亏（`bbPer100`）、8 种牌桌异象触发分布（`eventCounts`）、超规牌型/倒置/双河统计、非最佳牌诈唬偷池（`bluffSteal`）与 15/30 BB 大底池（`bigPot15` / `bigPot30`），并校验两档冷却（2/3 手）、`superState` 与私密日志按座位隔离及 100% 筹码守恒。`WILD=0` 可关闭牌桌异象对照；`FAST=1` 仅用于快速压测边界，不能代替完整对局评估博弈性。交互式分步试玩可用 `scripts/super-play-cli.ts`。

联机测试用 26579，浏览器用 26580，压测与便携包共用 26581，分开执行。报告见 `release/verification/`，浏览器失败记录见 `test-results/`。启动开发服务后，`node scripts/preview.mjs` 可将首页和满桌预览写到 `.local/previews/`，使用隔离测试服务，可用 `APP_URL` 指定地址。

## 发布

### 发布前检查

对 Agent 说「准备发版」或调用 [`$prepare-release`](../.agents/skills/prepare-release/SKILL.md)，默认递增补丁号，也可说「准备发版到 1.1.0」指定目标版本。Agent 会先提交当前分支的工作区改动，确认干净后升版并撰写日志，验证通过后单独提交发版并直接推送当前分支。

日常开发、修复和本地构建默认不改版本号，也不改更新日志。**每次上线前，必须同时递增游戏版本号并编写对应的更新日志。**

1. 相对上次上线递增版本号，同步根目录、`apps/client`、`apps/server`、`packages/poker-engine` 和 `packages/protocol` 的 `package.json`。同步 Android 的 `versionName` 和 iOS 的 `MARKETING_VERSION`，递增 `versionCode` 和 `CURRENT_PROJECT_VERSION`。
2. 在 [changelog.json](../apps/client/changelog.json) 顶部新增一条记录。`version` 填新版本号（不带 v），`changes` 用简短中文逐条概括自上次上线以来玩家能感知的变化。保留以往版本。
3. 运行 `pnpm build` 和 `pnpm exec playwright test tests/updates.spec.ts`。构建会检查首条日志与客户端版本一致、版本倒序且不重复、内容非空。首页版本号后的构建哈希自动生成，不能代替发版时递增版本号。
4. 先提交功能、修复和素材，再将各端版本号与更新日志放在同一个独立提交中。提交标题统一以 `chore(release):` 开头，正式发版格式为 `chore(release): vX.Y.Z`。仅补写或更正已发布版本的日志时保留原版本号，标题写作 `chore(release): 补充 v1.0.2 更新日志`，可列出多个版本。

用 `git log --oneline --grep='^chore(release): '` 查看版本及日志提交。整理新版本时，用 `git log --oneline --grep='^chore(release): v[0-9]'` 找到上次正式发版提交，再用 `git log --oneline <上次发版提交>..HEAD` 和 `git diff --stat <上次发版提交>..HEAD` 核对整段改动。旧提交尚未使用此前缀时，可用 `git log -p -G '"version"' -- package.json` 追溯版本号。

### 本地构建

`pnpm build` 检查类型并构建前后端。`pnpm start` 默认监听 [127.0.0.1:2567](http://127.0.0.1:2567/)。局域网开桌见 [README](../README.md#开始游戏)。

### 服务与存储

| 配置 | 默认与用途 |
| --- | --- |
| `HOST`、`PORT` | Node 服务默认 `127.0.0.1`、`2567` |
| `POKER_DB` | SQLite 文件，默认 `data/poker.sqlite` |
| `DATABASE_URL` | 提供 PostgreSQL 连接串时改用 PostgreSQL，首次启动需要建表权限 |
| `VITE_POKER_URL` | 客户端构建时指定服务地址。网页默认同源，应用内保存的地址优先 |

[存储层](../apps/server/src/archive.ts)以 `game_id` 和 `hand_no` 保存联机结果到 `hands`。账号与会话分别在 `poker_users`、`poker_sessions`。备份或迁移时保留原数据卷。使用 `POKER_DB=:memory:` 的进程退出后不保留数据。

生产环境使用 HTTPS，将站点根路径、WebSocket 和身份接口转发到同一进程。检查 `GET /health` 返回的 `game` 为 `deveek-poker`。`POST /identity` 负责登录，`/identity/session` 和认证入房续期 90 天，`/identity/logout` 注销当前会话。

联机断线时使用 `docker compose logs --since 1h poker` 查看标准错误输出。[异常日志](../apps/server/src/diagnostics.ts)每行一条 JSON，记录 UTC 时间、事件、异常类型、允许的错误码和最多 8 个调用位置，省略原始报错内容和完整路径。`reconnectionRejected` 表示无法保留重连座位，`not joined` 表示尚未完成入房。`uncaughtException` 和 `unhandledRejection` 是进程级故障，写入日志后仍由框架执行关服和退出流程。进程被系统强制终止时应同时查看 Docker 事件和内核日志。

### 房间快照

[服务启动](../apps/server/src/main.ts)时先清理过期记录，再把其余有效房间注册回 Colyseus，随后开始监听。SQLite 与 PostgreSQL 共用 `room_snapshots` 表，每个六位房号只保存最新一条记录，用 `game_id` 区分重复使用同一房号的不同牌局。当前部署按一个游戏进程独占这批房间设计。旧版本仅有战绩的房间无法补建。

[房间保存逻辑](../apps/server/src/recovery.ts)在首次加入、两手间的设置和座位变化、补码到账、筹码赠送时更新记录。结算与补领赏金时在同一事务内写战绩和快照。进行中只更新人员和已生效的独立转账，恢复时回到等候室，由房主手动重开未结算的一手。[引擎快照](../packages/poker-engine/src/checkpoint.ts)保存座位和筹码、庄盲、最近 20 手战绩及跨手状态。不保存牌堆、本手底牌、重连令牌、待审批请求、聊天或看牌授权。技能留到下一手的藏牌属于私密状态，仅归属玩家可见。数据库和备份应限制访问。

恢复后原成员先用登录凭据按房号加入，其他成员的座位保留 90 秒。房主未返回时沿用 15 秒移交规则。在线房间每分钟续期，空房保留 30 分钟。正常关服先停止更新，等待落盘，重启不会为仍然空置的房间重新计时。日志中 `roomSaveFailed` 表示保存失败，`invalidRoomCheckpoint` 表示跳过不兼容或损坏的快照。

### 网页更新

整包发布客户端。保留 `/`、`/index.html`、`/sw.js`、`/version.json` 的 `Cache-Control: no-store`，首次切换时清掉 CDN 旧缓存；`/assets/*` 使用 `immutable` 长缓存，`/fonts/*`、`/art/*`、`/sounds/*` 使用长缓存加 `stale-while-revalidate`。首页末尾显示网页来源的构建哈希前七位。

生产构建在[离线插件](../apps/client/offline.ts)中向 `index.html` 自动注入主入口 chunk（`main-*.js` / `main-*.css`）与核心中文字体切片（`QiuYeYuanTi-16-core.woff2`）的预加载标签，消除[横屏入口](../apps/client/src/entry.ts)到主应用的串行等待；同时按场景懒加载牌桌（[RoomView.tsx](../apps/client/src/RoomView.tsx)）、肉鸽爬塔（[ChallengeHost.tsx](../apps/client/src/ChallengeHost.tsx)）及设置/规则/榜单/更新日志弹窗，并在浏览器解锁音频上下文前延迟拉取 `table-music.mp3`，避免首屏抢占带宽。若新增大段界面中文文案，可用[字体子集脚本](../scripts/font-subset.mjs)重新生成核心字体切片与互斥 `unicode-range`。

[更新检查](../apps/client/src/updates.ts)在生产网页启动、回到前台、恢复联网和前台每分钟触发；首次冷访问（尚无已激活 Service Worker 时）会在首屏加载与核心字体就绪后再启动首次 SW 注册与后台预缓存，不与首屏渲染争抢带宽。检查或更新失败后依次间隔 10 秒、30 秒、60 秒重试，之后保持每分钟一次。首页版本号旁会出现警告，点版本号可手动检查或重试。

[离线缓存](../apps/client/service-worker.js)对页面导航请求 `/index.html` 采用短超时（1.2 秒）网络优先策略，离线、超时或响应异常时即时回退本地缓存，使在线用户发版后首次打开即可直接进入新版，并在后台静默升级 Service Worker。会话恢复采用乐观模式，已有本机凭据时直接进入首页并后台校验 `/identity/session`，避免重载时闪现「正在登录…」。

有 Service Worker 控制页面时，后台等待新版[离线缓存](../apps/client/service-worker.js)完全激活后进入就绪态；「修复缓存」按构建清单校验当前版本，仅重新下载缺失或损坏的文件，校验通过后才写入。无 Service Worker 控制的网页（如局域网 HTTP）先验证带构建号的入口 HTML 与 `/version.json` 一致，再进入就绪态。两种路径就绪后在空闲首页自动淡出配乐并经深色过场幕布平滑切换到新版，牌局、重连和弹窗期间不打断；同时保留首页右下角「更新新版」与更新日志内「立即更新」/「重新加载」手动触发入口。

### Docker

运行 `docker compose up --build -d`，访问 [127.0.0.1:8080](http://127.0.0.1:8080/health) 检查服务，`docker compose down` 停止。默认只监听本机，SQLite 使用 `hands` 卷。[环境变量示例](../.env.example)包含绑定地址、端口和数据库配置。

镜像名为 `ghcr.io/deveek-team/deveek-poker`。主分支发布 `latest` 和 `sha-<完整提交号>`，版本标签单独发布。自测用 `docker compose build poker` 后运行 `node scripts/smoke-container.mjs`，可用 `POKER_IMAGE` 指定镜像。

### 移动端

在 `apps/client/.env.local` 配置 `VITE_POKER_URL` 或在应用内填写服务地址，只填协议、主机和端口。首次登录需要联网。`pnpm native` 构建网页并同步 Capacitor。

- **Android** 需要 JDK 21、Android SDK 36 和 Build Tools。设置 `ANDROID_HOME` 或使用 `.local/sdk`。运行 `pnpm android` 生成 `release/lulu-poker-debug.apk`。先构建服务端，再用 `pnpm test:android` 测试专用模拟器 `Deveek_API36`，期间会切换旋转和飞行模式。
- **iOS** 在 macOS 上同步后运行 `pnpm check:ios` 检查文件。完整 Xcode 环境运行 `pnpm ios` 生成 `release/LuluPoker.app`。真机需另配签名。

### 打包

安装 `zip` 和 `unzip`。`pnpm release` 构建并试跑含[独立说明](../scripts/portable/README.md)的 `release/LuluPoker.zip`。`pnpm source` 生成并检查 `release/LuluPoker-source.zip`。
