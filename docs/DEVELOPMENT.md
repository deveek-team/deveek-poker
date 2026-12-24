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
2. [联机房间](../apps/server/src/room.ts)从连接识别玩家，管理计时、重连与补码审批。[命令处理](../packages/poker-engine/src/command.ts)检查权限、轮次和时限。
3. [牌桌引擎](../packages/poker-engine/src/index.ts)推进牌局，[牌力计算](../packages/poker-engine/src/cards.ts)参与结算。[陪练](../packages/poker-engine/src/bots.ts)按自己的视角结合[求解器](../packages/poker-engine/src/bot-strategy.ts)和[风格](../packages/poker-engine/src/bot-styles.ts)决策。[本地练习](../apps/client/src/practice.ts)复用引擎和命令，并通过独立 Web Worker 调用[GTO 建议](../packages/poker-engine/src/gto.ts)（仅读取玩家可见状态，查看时暂停本地倒计时）。
4. 按座位分别调用 `Table.view(seat)`。对手只看到按规则公开的牌，包含主动亮牌、技能亮牌与摊牌。牌堆、私密提示和未公开底牌不得泄露给其他座位。
5. [下注显示](../apps/client/src/Wagers.tsx)用 `bet` 表示本轮投入，`invested` 表示整手投入，`chips` 表示余额。`last` 只显示动作。[加注](../apps/client/src/Actions.tsx)传本轮目标总额。
6. 登录和恢复会话时可通过可选的 `joker` 字段读写 `poker_users.joker`。离线修改的头像缓存在本机，下一次登录或恢复会话时同步。普通模式入座和重返时采用玩家头像，超级模式只采用房间内的选牌结果。

**排查问题**。在[调试页](http://localhost:5173/?debug=1)模拟掉线，核对座位、手数、轮次和原截止时间。日志不记票据和私牌。复现结算问题时给 [table.start(deck)](../packages/poker-engine/src/table.test.ts) 传固定牌序，从庄家左边开始发两圈，每轮公共牌前烧一张。

## 验收

按影响范围选择检查。记录本次运行的环境与结果，历史通过数不作为当前版本的结论。

| 改动 | 检查 |
| --- | --- |
| 文档、示例 | 检查相对链接和锚点，搜索旧路径，核对命令、默认值与示例图 |
| 横屏限制 | 构建后运行 `pnpm exec playwright test -g "landscape only"`。手机和电脑在竖屏和正方形窗口只显示转屏提示，恢复横屏后检查登录输入、弹窗触控和牌局。用手机浏览器核对系统键盘与输入框方向一致。出现横屏提示时练习暂停、联机继续 |
| 引擎、协议、账号或网络 | `pnpm test`，仅引擎可用 `pnpm exec vitest run packages/poker-engine` |
| 页面或素材 | `pnpm build` 后运行相关 `pnpm exec playwright test -g "用例名"`。增删静态资源时检查 `apps/client/dist/art/` 并跑 `-g "cached practice"` |
| 全量构建、单测和 Chrome | `pnpm verify`。单独检查类型用 `pnpm typecheck` |
| 其他浏览器 | 构建后用 `pnpm exec playwright install chromium`、`PW_BUNDLED=1 pnpm test:e2e`，或安装 `webkit` 后运行 `pnpm test:webkit` |
| 牌力、模拟和负载 | `pnpm test:scale`。可单跑 `pnpm test:census`、`HANDS=100000 SEED=241222 pnpm test:simulation`，构建后可跑 `ROOMS=24 ROUNDS=5 pnpm test:rooms` |
| 陪练策略 | `STYLE=mixed SEATS=4 HANDS=200 SEED=241222 pnpm exec tsx tests/bot-simulation.ts`。每 50 手换桌，桌内保留筹码和公开行动记忆。可用 `STACK=1000` 测试联机默认筹码 |
| 超级模式 | `SEATS=4 HANDS=480 pnpm exec tsx tests/skill-simulation.ts` 运行完整陪练对局。`FAST=1 SEATS=8 HANDS=12000 pnpm exec tsx tests/skill-simulation.ts` 用脚本检查发动条件、冷却、私密提示和筹码守恒。构建后跑 `pnpm exec playwright test -g "skill room drafts"` |

[超级模式模拟](../tests/skill-simulation.ts)每 20 手换桌，轮换全部 24 张小丑技能。用相同的 `SEED` 对比有技能发动的手数（`skillHands`）、至少两人发动技能对撞的手数（`contested`）、翻牌后领先权易手/翻盘手数（`leadChange`）、非最佳牌诈唬偷池手数（`bluffSteal`）、15/30 大盲以上大底池手数（`bigPot15` / `bigPot30`）、翻后全下（`postAllIn`）、转牌或河牌面对下注（`lateBet`）和河牌仍有决策（`river`），并校验 52 张牌唯一性、私密提示隔离与筹码守恒。快速脚本会在可用时立即发动，不能代替完整对局评估打法。

[陪练模拟](../tests/bot-simulation.ts)的玩家可选跟注过牌（`passive`）、随机混合（`mixed`）、持续下注（`pressure`）、翻牌前开到 13 个大盲（`steal`）、翻牌前能推就推（`shove`）或使用求解器（`solver`）。只有求解器参考自己的底牌。固定种子复测时，按手重新洗牌，行动次数不影响下一手牌序。

普通练习用 `mixed` 统计每手至少一位陪练翻牌前全下的比例（`preAllIn / hands`，含跟注，调优目标 4%～7%）。另看主动全下（`prePush`）、玩家在转牌或河牌面对下注（`latePressure`）和至少两轮面对下注（`multiStreet`）的手数。

单独运行 `STYLE=shove SEATS=4 HANDS=300 pnpm exec tsx tests/bot-simulation.ts`，检查连续推满时玩家净赢大盲数（`netBB`）和至少一位陪练跟注或反加的比例（`shoveDefended / playerShove`）。四人练习的整桌抵抗率目标约为 30%，随牌力、筹码和跟注代价浮动。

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

[更新检查](../apps/client/src/updates.ts)在启动、回到前台、恢复联网和前台每分钟触发。[离线缓存](../apps/client/service-worker.js)就绪后，空闲首页自动刷新，牌局、重连和弹窗等到回首页再更新。

### Docker

运行 `docker compose up --build -d`，访问 [127.0.0.1:8080](http://127.0.0.1:8080/health) 检查服务，`docker compose down` 停止。默认只监听本机，SQLite 使用 `hands` 卷。[环境变量示例](../.env.example)包含绑定地址、端口和数据库配置。

镜像名为 `ghcr.io/deveek-team/deveek-poker`。主分支发布 `latest` 和 `sha-<完整提交号>`，版本标签单独发布。自测用 `docker compose build poker` 后运行 `node scripts/smoke-container.mjs`，可用 `POKER_IMAGE` 指定镜像。

### 移动端

在 `apps/client/.env.local` 配置 `VITE_POKER_URL` 或在应用内填写服务地址，只填协议、主机和端口。首次登录需要联网。`pnpm native` 构建网页并同步 Capacitor。

- **Android** 需要 JDK 21、Android SDK 36 和 Build Tools。设置 `ANDROID_HOME` 或使用 `.local/sdk`。运行 `pnpm android` 生成 `release/lulu-poker-debug.apk`。先构建服务端，再用 `pnpm test:android` 测试专用模拟器 `Deveek_API36`，期间会切换旋转和飞行模式。
- **iOS** 在 macOS 上同步后运行 `pnpm check:ios` 检查文件。完整 Xcode 环境运行 `pnpm ios` 生成 `release/LuluPoker.app`。真机需另配签名。

### 打包

安装 `zip` 和 `unzip`。`pnpm release` 构建并试跑含[独立说明](../scripts/portable/README.md)的 `release/LuluPoker.zip`。`pnpm source` 生成并检查 `release/LuluPoker-source.zip`。
