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

**重启会结束在线房间。** `pnpm local` 等同于 `pnpm local start`。也支持 `pnpm local:start`、`pnpm local:stop` 和 `pnpm local:restart`。

[脚本](../scripts/local.mjs)自动检查占用端口的进程，遇到无法确认归属的进程会报错并保留该进程，不换端口。启动后通过 [健康检查](http://localhost:5173/health) 确认前后端就绪，日志见 `.local/dev.log`。

Windows 或需要前台调试时用 `pnpm dev`，也可分别用 `pnpm web` 和 `pnpm server`，按 `Ctrl+C` 停止。测试[本地构建](#本地构建)前先停止开发服务，释放共用的 `2567` 端口。

### 本地静音测试

Agent 直接在本地运行测试。手动试玩、截图和自动化测试都要在打开游戏前将测试浏览器或模拟器静音，全程关闭声音输出。不要改动开发者的系统音量或个人游戏设置。

Playwright 测试复用 [fixtures.ts](../tests/fixtures.ts) 的静音处理。单独启动 Chromium 时加 `--mute-audio`。验证音乐或音效时，检查播放事件和播放进度，保持输出静音。

### 测试账号

测试账号仅用于本机或隔离环境。用不同浏览器配置或设备分别登录 `test_0001`、`test_0002`，共用测试密码 `PokerTest2026!`。新增账号用 `test_` 加四位数字。首次登录自动注册，已有账号密码不会被覆盖。服务端标记 `poker_users.is_test`，保留牌局记录并在排名前排除这些账号。

## 数据流

1. [客户端](../apps/client/src/network.ts)提交手数、轮次和动作。[协议](../packages/protocol/src/index.ts)定义命令、规则、技能与快照。
2. [联机房间](../apps/server/src/room.ts)从连接识别玩家，管理计时、重连、补码审批与[陪练主动社交](../packages/poker-engine/src/bot-social.ts)调度（道具反击、全下/结算/河杀/7-2 领赏、看牌回应与淘汰陪练外围对赌），并在 7-2 赏金于弃牌后补领时通过 `archive.update` 同步更新战绩与紧凑快照。
3. [牌桌引擎](../packages/poker-engine/src/index.ts)推进牌局（含鱿鱼游戏跨手堆叠/落单结算/补码优先还债与淘汰外围彩池分账），[牌力计算](../packages/poker-engine/src/cards.ts)参与结算，[胜率与高光](../packages/poker-engine/src/equity.ts)在全下跑马和摊牌时计算逐街胜率、转牌逆转张数以及河杀/冤家牌判定。[陪练](../packages/poker-engine/src/bots.ts)按自己的视角结合[求解器](../packages/poker-engine/src/bot-strategy.ts)、[翻前 GTO](../packages/poker-engine/src/gto-preflop.ts)、鱿鱼危险态意识和[24 小丑风格](../packages/poker-engine/src/bot-styles.ts)决策。[本地练习](../apps/client/src/practice.ts)复用引擎、命令与[陪练主动社交](../packages/poker-engine/src/bot-social.ts)，并通过独立 Web Worker 调用[GTO 建议](../packages/poker-engine/src/gto.ts)（仅读取玩家可见状态，查看时暂停本地倒计时）。
4. 按座位分别调用 `Table.view(seat)`。每手由引擎随机选定一种原位开牌风格 `revealStyle` 下发全桌。对手只看到按规则公开的牌，包含主动亮牌、技能亮牌、摊牌，以及淘汰出局后获对方「同意」或主动触发「总是（直接看）」的私密观牌；点看桌上未开公共牌（`peekBoard`）按真实切牌顺序仅向本人私密下发 3 秒（若 3 秒内恰好自动翻牌则保持正面转正）。引擎严格强制单手看牌（他人手牌或未开公共牌）与外围对赌双向互斥；牌堆、私密提示、他人看牌请求与未获授权的底牌或未开公共牌不得泄露给其他座位。
5. [下注显示](../apps/client/src/Wagers.tsx)用 `bet` 表示本轮投入，`invested` 表示整手投入，`chips` 表示余额。`last` 只显示动作。[加注](../apps/client/src/Actions.tsx)传本轮目标总额。
6. 登录和恢复会话时可通过可选的 `joker` 字段读写 `poker_users.joker`。离线修改的头像缓存在本机，下一次登录或恢复会话时同步。普通模式入座和重返时采用玩家头像；陪练在单人练习、普通模式和超级模式均从 24 张非默认小丑中随机分配对应角色，普通模式仅无技能，超级模式由真人三选一选牌、陪练直接沿用自身小丑与技能。

**排查问题**。在[调试页](http://localhost:5173/?debug=1)模拟掉线，核对座位、手数、轮次和原截止时间。日志不记票据和私牌。复现结算问题时给 [table.start(deck)](../packages/poker-engine/src/table.test.ts) 传固定牌序，从庄家左边开始发两圈，每轮公共牌前烧一张。

## 验收

按影响范围选择检查。记录本次运行的环境与结果，历史通过数不作为当前版本的结论。

| 改动 | 检查 |
| --- | --- |
| 文档、示例 | 代码定稿后逐项对照最新实现复核受影响文档和 `docs/screenshots/table.png`，检查相对链接和锚点，搜索旧路径，核对命令、默认值、文案与示例图，确保无落后内容 |
| 横屏限制 | 构建后运行 `pnpm exec playwright test -g "landscape only"`。手机竖屏打开默认自动旋转为横屏，不显示竖屏提示；旋转状态下点击输入框弹出与系统键盘同向的原生输入栏并实时同步；横竖屏反复旋转后牌桌和牌面完整保留 |
| 引擎、协议、账号或网络 | `pnpm test`，仅引擎可用 `pnpm exec vitest run packages/poker-engine` |
| 页面或素材 | `pnpm build` 后运行相关 `pnpm exec playwright test -g "用例名"`。增删静态资源时检查 `apps/client/dist/art/` 并跑 `-g "cached practice"`；凡改动影响牌桌可见画面，必须在最终构建后按[更新实机图](../DESIGN.md#更新实机图)重拍并替换 `docs/screenshots/table.png`，同时更新受影响的文档 |
| 全量构建、单测和 Chrome | `pnpm verify`。单独检查类型用 `pnpm typecheck` |
| 其他浏览器 | 构建后用 `pnpm exec playwright install chromium`、`PW_BUNDLED=1 pnpm test:e2e`，或安装 `webkit` 后运行 `pnpm test:webkit` |
| 牌力、模拟和负载 | `pnpm test:scale`。可单跑 `pnpm test:census`、`HANDS=100000 SEED=241222 pnpm test:simulation`，构建后可跑 `ROOMS=24 ROUNDS=5 pnpm test:rooms` |
| 陪练策略与博弈性 | `pnpm test:playability`（覆盖 4 / 6 / 8 人桌普通模式、极端反制与超级模式）。单项对照可用 `STYLE=solver SEATS=4 HANDS=300 SEED=241222 pnpm exec tsx tests/bot-simulation.ts`，详见[博弈性指标与测试](#博弈性指标与测试) |
| 超级模式 | `SEATS=4 HANDS=480 pnpm exec tsx tests/skill-simulation.ts` 运行完整陪练对局。`FAST=1 SEATS=8 HANDS=12000 pnpm exec tsx tests/skill-simulation.ts` 用脚本检查发动条件、冷却、私密提示和筹码守恒。构建后跑 `pnpm exec playwright test -g "skill room drafts"` |

### 博弈性指标与测试

评估牌局好不好玩不能只看单一胜率或翻前全下率，需要同时覆盖「翻前纪律、多街拉扯深度、战术变化、极端打法反制、技能对决」五个维度。改动陪练求解器、性格偏好、筹码补码或小丑技能后，统一用 [博弈性评估脚本](../tests/playability.ts) 跑 `4 / 6 / 8` 人桌对比。

#### 指标定义与目标区间

**1. 普通模式常规博弈**（覆盖 4 / 6 / 8 人桌；每 50 手换桌，桌内保留筹码与公开行动记忆；同时测单人练习默认 `100 BB`「1 名内置 GTO 玩家 + 陪练」与联机默认 `50 BB`「全陪练」）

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
  - [超级模式模拟](../tests/skill-simulation.ts) 额外统计 24 张小丑各自使用次数（`uses`）、非最佳牌诈唬偷池（`bluffSteal`）与 15/30 BB 大底池（`bigPot15` / `bigPot30`），并校验 52 张牌唯一性、私密提示隔离与筹码守恒。`FAST=1` 仅用于快速验证技能触发与边界，不能代替完整对局评估博弈性。

联机测试用 26579，浏览器用 26580，压测与便携包共用 26581，分开执行。报告见 `release/verification/`，浏览器失败记录见 `test-results/`。启动开发服务后，`node scripts/preview.mjs` 可将首页和满桌预览写到 `.local/previews/`，使用隔离测试服务，可用 `APP_URL` 指定地址。

## 发布

### 发布前检查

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

[存储层](../apps/server/src/archive.ts)以 `game_id` 和 `hand_no` 保存联机结果到 `hands`。账号与会话分别在 `poker_users`、`poker_sessions`。重启保留数据库，结束在线房间。备份或迁移时保留原数据卷。

生产环境使用 HTTPS，将站点根路径、WebSocket 和身份接口转发到同一进程。检查 `GET /health` 返回的 `game` 为 `deveek-poker`。`POST /identity` 负责登录，`/identity/session` 和认证入房续期 90 天，`/identity/logout` 注销当前会话。

### 网页更新

整包发布客户端。保留 `/`、`/index.html`、`/sw.js`、`/version.json` 的 `Cache-Control: no-store`，首次切换时清掉 CDN 旧缓存。首页末尾显示网页来源的构建哈希前七位。

[更新检查](../apps/client/src/updates.ts)在生产网页启动、回到前台、恢复联网和前台每分钟触发。检查或更新失败后依次间隔 10 秒、30 秒、60 秒重试，之后保持每分钟一次。首页版本号旁会出现警告，点版本号可手动检查或重试。

有 Service Worker 控制页面时，等新版[离线缓存](../apps/client/service-worker.js)接管后再刷新。「修复缓存」按构建清单校验当前版本，仅重新下载缺失或损坏的文件，校验通过后才写入。无 Service Worker 控制的网页（如局域网 HTTP）先验证带构建号的入口 HTML 与 `/version.json` 一致，再用该地址加载。两种路径都只在空闲首页刷新，牌局、重连和弹窗等到回首页再更新。

### Docker

运行 `docker compose up --build -d`，访问 [127.0.0.1:8080](http://127.0.0.1:8080/health) 检查服务，`docker compose down` 停止。默认只监听本机，SQLite 使用 `hands` 卷。[环境变量示例](../.env.example)包含绑定地址、端口和数据库配置。

镜像名为 `ghcr.io/deveek-team/deveek-poker`。主分支发布 `latest` 和 `sha-<完整提交号>`，版本标签单独发布。自测用 `docker compose build poker` 后运行 `node scripts/smoke-container.mjs`，可用 `POKER_IMAGE` 指定镜像。

### 移动端

在 `apps/client/.env.local` 配置 `VITE_POKER_URL` 或在应用内填写服务地址，只填协议、主机和端口。首次登录需要联网。`pnpm native` 构建网页并同步 Capacitor。

- **Android** 需要 JDK 21、Android SDK 36 和 Build Tools。设置 `ANDROID_HOME` 或使用 `.local/sdk`。运行 `pnpm android` 生成 `release/lulu-poker-debug.apk`。先构建服务端，再用 `pnpm test:android` 测试专用模拟器 `Deveek_API36`，期间会切换旋转和飞行模式。
- **iOS** 在 macOS 上同步后运行 `pnpm check:ios` 检查文件。完整 Xcode 环境运行 `pnpm ios` 生成 `release/LuluPoker.app`。真机需另配签名。

### 打包

安装 `zip` 和 `unzip`。`pnpm release` 构建并试跑含[独立说明](../scripts/portable/README.md)的 `release/LuluPoker.zip`。`pnpm source` 生成并检查 `release/LuluPoker-source.zip`。
