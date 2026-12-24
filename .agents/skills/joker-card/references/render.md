# 参数与噜噜示例

## 渲染参数

在仓库根目录运行 `node .agents/skills/joker-card/scripts/render.mjs 输入文件 新输出目录 [选项]`。同名目录已存在时换版本号。所有输入统一输出静态 PNG，动图默认选第 0 帧。

| 参数 | 使用场景 |
| --- | --- |
| `--pixeloe` | 用 [PixelOE Web 的固定版本](https://github.com/sm079/pixeloe-web/tree/64d4fc16ac2dff632b0169cd292760d64485cc1d) 在本地转换。首次从 GitHub 获取模块，校验 SHA-256 后缓存在仓库 `.cache/joker-card/`。下载受限时可省去此选项使用 Sharp，并告知用户转换方式不同。 |
| `--frame 3` | 只选第 4 帧制作一张静态卡。帧号从 0 开始，单帧图仅支持 0。 |
| `--zoom 1.1 --x 2 --y=-8` | 在 213 × 285 卡面上放大 10%，右移 2 格、上移 8 格。负数使用等号。透明图默认底部居中，铺满时以牌面中心为锚点。 |
| `--key 00FF00 --tolerance 40` | 根据 RGB 距离移除纯色底，默认容差 40。同一颜色会从整张图中去掉。 |
| `--cover` | 用原图填满牌框，超出部分居中裁掉。不透明素材默认采用这种方式。 |

普通角色图等比放入 192 × 255 的范围。项目的 71 × 95 卡牌使用 3 倍尺寸输出，保留像素边缘。模板由 `assets/moon.png` 和 `assets/foreground.png` 组成，圆角采用仓库 `apps/client/public/art/classic.png` 的透明轮廓。模板素材随技能提供，不依赖临时草稿。

## 噜噜全身站姿

使用随技能提供的透明静态素材 `assets/lulu-standing.png`。保留仰头看草穗的姿势、小鸟挎包和橙色短裤。素材已是像素画，直接合成。以下参数保留全身静态原稿的比例和横向位置，补偿脚下的透明留白，让两只脚贴住蓝色内边。

```bash
skill=.agents/skills/joker-card
node "$skill/scripts/render.mjs" "$skill/assets/lulu-standing.png" release/lulu-standing --zoom 1.05 --x=-6 --y 11
```

## 噜噜半身原图取帧

仅在拿到原始 300 × 299、100 帧狗尾巴草 GIF 时使用此示例。源图由用户提供，技能不包含原图。这个预设的轮廓判断依赖角色的暖色和具体位置，不能套用到其他角色。

```bash
node .agents/skills/joker-card/scripts/render.mjs "$input" release/lulu-replay --lulu
```

- 固定为 PixelOE 192 × 192，分块大小 3，轮廓扩展 1，对比度缩小，拉普拉斯锐化 0.35，保留原色，不抖动。
- 默认选择首帧，保留仰头看草穗的姿势。
- 取角色图层上方 184 行，原始左边距 6 像素，贴着底边，从牌底中心等比放大 10%。保留小鸟挎包、爪子与草，最后叠加两侧字标。

## 首页预览

制卡只输出 `card.png`（213 × 285）和两倍预览 `preview.png`（426 × 570）。

需要首页预览时先确保 `apps/client/dist` 是最新的构建。项目使用本机 Chrome，使用已安装的 Playwright Chromium 时设置 `PW_BUNDLED=1`。

```bash
pnpm --filter @deveek/client build
node .agents/skills/joker-card/scripts/preview.mjs release/lulu-replay
```

预览在独立浏览器里拦截 `/art/classic.png`，只加载 `card.png`。同一目录下的 `desktop.png` 和 `mobile.png` 每次预览会刷新。预览不写入游戏资源。
