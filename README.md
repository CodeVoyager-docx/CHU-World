# CHU-World · 长大世界 2.0

[![开始漫游](https://img.shields.io/badge/%E2%96%B6-%E5%BC%80%E5%A7%8B%E6%BC%AB%E6%B8%B8-167347?style=for-the-badge)](https://codevoyager-docx.github.io/CHU-World/)

> **说明**：本项目为**长安大学渭水校区 3D 校园开放世界游戏**，体验和还原度仍在持续打磨中，如遇问题欢迎反馈。

**长大世界（CHU-World）2.0** 是长安大学渭水校区的 3D 漫游游戏。用像素角色步行、骑车、开车、乘坐校车或飞行，按 `/` 搜索教学楼、宿舍、食堂和地标。

[建筑](校园建模素材/实景校准说明.md)和[宿舍区道路](校园建模素材/道路实景校准.md)参考校方资料、校园实拍和卫星影像。部分位置与尺寸为估算。按 `/` 搜索「3号宿舍」「14号宿舍」或「23号宿舍」可从楼前开始漫游。

---

## 打开方式

### 🌟优先方式一：GitHub Pages 在线打开

- 直接访问在线地址：<https://codevoyager-docx.github.io/CHU-World/>（推荐使用支持 WebGL 2 的 Chrome 或 Edge 浏览器）
- 2.0 版本内置多 CDN 自动竞速切源、真实字节进度、低速滴流熔断、单文件传输停滞自动重试与持久缓存；若全连接 20s 无任何数据或总加载超 120s，会自动弹出「重试加载 / 下载离线单文件」提示，不会无限卡在加载进度条。
- 若希望自建国内访问更快的在线站点，可将 `npm run build` 产出的 `dist/` 文件夹直接托管至 **Cloudflare Pages** / Netlify 等静态托管平台（无需额外后端配置）。

### 方式二：下载单文件 HTML 本地直开（弱网 / 离线最推荐）

1. 如果方式一进不去：点击链接直接下载单文件 HTML：**[⬇️ 下载 CHU-World.html](https://github.com/CodeVoyager-docx/CHU-World/releases/download/latest/CHU-World.html)**（也可在 [Releases 页面](https://github.com/CodeVoyager-docx/CHU-World/releases/tag/latest) 手动下载 `CHU-World.html`）。
   - 国内下载慢或打不开时，使用国内加速通道：[国内加速下载](https://codevoyager-docx.github.io/CHU-World/download.html)。
2. **下载到本地，直接右键用 Chrome / Edge 浏览器打开、即可畅玩**（资源与全部 15 首背景音乐已内嵌，无需安装 Node.js）。

> **注意**：
>
> - 建议使用 Chrome 或 Edge 浏览器打开。**Mac 用户不建议使用 Safari，移动视角会自动唤出侧栏**。

---

## 核心特性

- **开放探索与无缝进出**：覆盖逸夫图书馆、四大食堂（树蕙园 / 滋兰苑 / 采芹苑 / 天行健）、明远/修远/鸿远等教学楼、21A/21B 等学生公寓、乾健体育馆、游泳馆、明远创客咖啡、**1951 瑞幸咖啡**、**75 周年校庆地标**、**汽车试验场飞跃坡道**与东/西区商业街。
- **多元交通工具**：
  - **7MA 共享单车 & 电动单车**：全校多处停放点可靠近按 `F` 解锁骑行，也可按 `B` 一键召唤（在坡道入口按 `B` 召唤单车、按住 `W + Shift` 即可冲上坡顶）。
  - **校园汽车**：支持上车驾驶、`Shift` 加速、倒车、第一人称驾驶（按住左键环视、松开回正）、`X` 切换无敌模式、`R` 鸣笛及可行走车顶。
  - **「小白」通勤车**：沿 8 站环校运行，支持候车搭乘与大地图查看路线；路上 NPC 会主动侧移避让，发生载具碰撞后支持温和对白与起身归队。
- **自由飞行与蜘蛛侠飞丝彩蛋**：
  - 按 `G`、点击左上角 **「飞行」** 按钮，或直接从建筑物/楼梯护栏跳出即可进入飞行模式（`Space` 上升、`C` 下降）。
  - 飞行模式下且脚底世界高度达到 `3.8m` 时，左上角 **「蜘蛛侠」** 按钮亮起（站在屋顶不解锁）；按 `Z` 或点击按钮开启后，可按 `F` / **鼠标右键** 发射最远 `480m` 的飞丝，点「蜘蛛侠 · 退出」可切回普通飞行，落地自动关闭。
- **15 首原创校园配乐**：首次操作后自动播放，右上角「设置」支持调节音量、关闭音乐、单曲循环或开启「自动换曲」（随游戏时段、天气与地点自动切换）；离线版完整包含全部曲目，关闭音乐后仍保留环境与交互音效。
- **活态校园生态**：约 1000 名室外活态师生（12 类持久人设、分时段作息轨迹与多轮防重对话、含 120 名骑行者与 25 辆巡航汽车）与 56 只 5 种花色的可互动像素小猫咪共同构筑生动校园。
- **实时昼夜、个性换装与内置反馈**：首次进入自动同步当前现实时间与光影；设置面板支持切换时段、天气、校园活动、画质、灵敏度、UI 主题、**男女各 10 套穿搭**及查看版本更新记录；右上角内置反馈采集工具，支持截屏、录制最长 30 秒 3D 游戏视频（不含声音）或添加系统截图。

---

## 基础操作指南

| 按键 | 功能 |
| :--- | :--- |
| `W / A / S / D` | 移动 / 骑行与驾驶方向控制 |
| `Shift` | 奔跑加速 / 车辆冲刺 |
| `Space` | 跳跃 / 二段跳 / 蹲趴时恢复站立 / 飞行时上升 |
| `C` | 地面切换下蹲 / 飞行时下降 |
| `Z` | 地面切换趴下或起身；飞行中蜘蛛侠按钮亮起时按 `Z` 进入蜘蛛侠模式 |
| `鼠标移动` | 回访按 `WASD` 或单击画面开启连续环视。关地图后自动尝试恢复，Safari 请单击画面，移动端滑屏 |
| `Alt`（Mac：`Option`） | 唤出 / 重新隐藏鼠标指针（唤出后可点击界面按钮或左键拖拽切换视角） |
| `滚轮` | 缩放镜头距离 |
| `V` | 切换第一人称 / 第三人称视角（汽车第一人称下按住左键观察，松开回正） |
| `F` | 统一交互（骑车 / 开车 / 乘小白 / 开关教室门 / 落座 / 对话 / 撸猫 / 蜘蛛侠飞丝） |
| `右键` | 蜘蛛侠模式下随时发射飞丝 |
| `B` | 一键召唤 7MA 共享单车 |
| `X` | 切换汽车无敌模式 |
| `R` | 鸣笛或按铃（卡住时按提示复位） |
| `G` | 进入 / 落地后退出飞行模式（也可用左上角按钮） |
| `M` | 打开大地图（分类筛选、搜索传送、查看通勤车路线、蓝色位置箭头；骑乘时请先下车再传送） |
| `/` 或 `Ctrl / Cmd + K` | 打开搜索目录（方向键选结果，回车查看） |
| `H` | 一键隐藏 / 恢复界面拍照 |
| `Esc` | 逐层关闭弹窗、从当前建筑固定门口退出或结束录屏 |

---

## 本地开发与高级运行（进阶）

> 若你需要二次开发、修改源码或本地托管 `dist/`，请先安装 **Node.js LTS**（<https://nodejs.org/>）。

### 双击本地静态服务启动器
- **macOS**：双击项目根目录 **`启动 CHU-World.command`**（如遇安全提示请右键 → 打开，或执行 `chmod +x "启动 CHU-World.command"`；首次启动需联网安装依赖）。
- **Windows**：双击项目根目录 **`启动 CHU-World.bat`**（首次启动需联网安装依赖）。

### 开发者命令行

```bash
# 安装依赖
npm install

# 启动本地开发服务器
npm run dev

# 运行全部单元测试
npm test

# 构建纯静态生产包 dist/
npm run build

# 构建离线单文件包 CHU-World.html（可 file:// 双击直开；已加入 .gitignore，不入库）
npm run build:single

# 启动生产包本地服务（与双击启动器等价）
npm start

# 运行 Playwright 端到端冒烟测试
npm run test:e2e

# 在真实场景检查通行与防穿模
npm run test:roads

# 手动兜底发布到 GitHub Pages（日常无需执行，push main 已由 CI 自动发布）
npm run deploy
```

### CI/CD 自动发布机制（维护者须知）

仓库内置 `.github/workflows/release-and-pages.yml`：
- **触发时机**：代码或资产 push 到 `main` 分支时自动触发（仅修改 `*.md` 文档不会触发），也可在 GitHub Actions 页面手动 `Run workflow`。
- **自动完成**：push 到 `main` 后自动跑测试并重新构建，同时更新 `gh-pages` 在线版、国内加速下载页 `download.html` 和固定 `latest` Release 中的离线 `CHU-World.html`。
- **权限要求**：Settings → Actions → General → Workflow permissions 需保持 **Read and write permissions**（本仓库已配置）。

### 打包分享与公网部署

| 场景 | 需要发/传的东西 | 不需要发/传的东西 |
| :--- | :--- | :--- |
| **1. 发给朋友零门槛本地玩** | 仅发下载链接或下载好的单个 **`CHU-World.html`**（国内朋友推荐发加速链接 `https://codevoyager-docx.github.io/CHU-World/download.html`） | 其余全部文件都不用 |
| **2. 直接部署静态站点**（Cloudflare Pages / Netlify） | **只传 `dist/` 文件夹** | 其他所有文件和文件夹都不用 |
| **3. 开源到 GitHub / 自动部署**（GitHub Actions / Pages / Release） | `src/`、`index.html`、`package.json`、`package-lock.json`、`vite.config.js`、`scripts/`、`.github/workflows/`、`启动 CHU-World.*`、`README.md`、实体 **`public/assets/`** 与 **`public/music/`** | `CHU-World.html`（CI 构建产物）、`node_modules/`、`dist/`、`test-results/`、原始 68 段源 `*.html` |

- 架构与二次开发规范见：[项目开发介绍与规范.md](./项目开发介绍与规范.md)。

---

## Contributor & 致谢

### Contributor
1. **长大小肥鱼**（可承接信院保研咨询或辅导，QQ：`1512496086`）
2. **Yuqi Lou**

### 声明与致谢
- 15 首校园配乐由 CHU-World 使用 OpenAI Sound 原创生成，曲名见设置。项目对这些曲目未另行指定独立许可。
- 三维校园基础数据致谢原校园漫游资产作者 `Lcrab1 / Weishui-Campus-Tour` 及 OpenStreetMap 贡献者。
- 交互设计与界面风格参考 `hibuaa.com` 开放世界、Minecraft、GTA等。
- 本项目仅供学习、交流与校园文化展示使用，请勿用于商业用途。
- 本项目为独立开发的非官方校园同人作品，画面风格致敬《我的世界》（Minecraft）方块体素风，与 Mojang、微软及网易无任何官方关联；《我的世界》/ Minecraft 商标归其权利人所有。
