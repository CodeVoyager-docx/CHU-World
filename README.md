# CHU-World · 长大世界 2.0

[![开始漫游](https://img.shields.io/badge/%E2%96%B6-%E5%BC%80%E5%A7%8B%E6%BC%AB%E6%B8%B8-167347?style=for-the-badge)](https://codevoyager-docx.github.io/CHU-World/)

> **说明**：本项目为**长安大学渭水校区 3D 校园漫游游戏**，体验和还原度仍在持续打磨中，如遇问题欢迎反馈。

**长大世界（CHU-World）2.0** 是一款基于 **Vite + Three.js + three-mesh-bvh** 构建的浏览器端 3D 校园自由漫游游戏，采用类似《我的世界》（Minecraft）的方块体素画风还原真实渭水校园。打开网页即可自由走动、骑共享单车/电动单车、开车、搭乘校园通勤车「小白」、进入教学楼/图书馆/食堂/宿舍/商街，还可以开启自由飞行登上建筑房顶并解锁「蜘蛛侠飞丝」彩蛋。

---

## 打开方式（任选其一）

### 方式一：下载单文件 HTML 本地直开（弱网 / 离线最推荐）

1. **国内免梯子首选（推荐）**：打开 **[⬇️ 国内免梯子高速下载页](https://codevoyager-docx.github.io/CHU-World/download.html)**，页面会自动并行从 jsDelivr 国内可直连节点拉取 4 个分片并校验拼回 **`CHU-World.html`**（约 43MB，无需翻墙、无需解压；若浏览器未自动弹出保存，点击页面里的蓝色「点击保存」按钮即可）。
   - 想纯链接直接下载、不开下载页：点 **[ZIP 压缩包直链](https://codevoyager-docx.github.io/CHU-World/CHU-World.zip)**（走国内免梯子可达的 `github.io` CDN，约 31MB，浏览器原生直接下载不预览源码，下载后解压出 `CHU-World.html`）。
   - 有梯子或 GitHub Release 直连稳定的用户，也可下 **[GitHub Release 原版 .html](https://github.com/CodeVoyager-docx/CHU-World/releases/download/latest/CHU-World.html)** 或在 [Releases 页面](https://github.com/CodeVoyager-docx/CHU-World/releases/tag/latest) 下载（随 `main` 更新自动同步）。不再使用第三方 ghproxy 镜像链接（实测开不开梯子都会失败或超时）。
2. 将下载到本地电脑的 `CHU-World.html`（若下载的是 ZIP 包请先解压）**直接右键用 Chrome / Edge 浏览器打开、即可畅玩**

> **注意**：
>
> - 建议使用 Chrome 或 Edge 浏览器打开。**Mac用户不建议使用Safari，移动视角会自动唤出侧栏**
>
> - 请将 `CHU-World.html` **下载到本地后再用浏览器打开**，不要在浏览器标签页或 GitHub 网页中直接在线预览。
>
>   

### 方式二：GitHub Pages 在线打开

- 直接访问在线地址：<https://codevoyager-docx.github.io/CHU-World/>（Mac 用户建议使用 Chrome 或 Edge 浏览器）
- 2.0 版本内置 4 路并发、真实字节进度、单文件传输停滞自动重试（15s 无数据）与持久缓存；若全连接 25s 无任何数据或总加载超 90s，会自动弹出「重试加载 / 下载离线单文件」提示，不会无限卡在加载进度条。
- 若希望自建国内访问更快的在线站点，可将 `npm run build` 产出的 `dist/` 文件夹直接托管至 **Cloudflare Pages** / Netlify 等静态托管平台（无需额外后端配置）。

---

## 核心特性

- **开放探索与无缝进出**：覆盖逸夫图书馆、四大食堂（树蕙园 / 滋兰苑 / 采芹苑 / 天行健）、明远/修远/鸿远等教学楼、21A/21B 等学生公寓、乾健体育馆、游泳馆、明远创客咖啡与东/西区商业街。
- **多元交通工具**：
  - **7MA 共享单车 & 电动单车**：全校多处停放点可靠近按 `F` 解锁骑行，也可按 `B` 一键召唤。
  - **校园汽车**：支持上车驾驶、`Shift` 加速、倒车与下车。
  - **「小白」通勤车**：沿 8 站环校运行，支持候车搭乘与大地图查看路线；路上 NPC 会主动侧移避让。
- **自由飞行与蜘蛛侠飞丝彩蛋**：
  - 按 `G`、点击左上角 **「飞行」** 按钮，或直接从建筑物/楼梯护栏跳出即可进入飞行模式（`Space` 上升、`C` 下降）。
  - 飞行模式下达到一定高度后，左上角可解锁 **「蜘蛛侠」** 模式；开启后可按 `F` / **鼠标右键** 发射最远 `480m` 的飞丝。
- **活态校园生态**：约 1000 名室外活态师生（12 类持久人设、分时段作息轨迹与多轮防重对话、含 120 名骑行者与 25 辆巡航汽车）与 56 只 5 种花色的可互动像素小猫咪共同构筑生动校园。
- **实时昼夜与个性换装**：首次进入自动同步当前现实时间与光影；设置面板支持切换时段、天气、校园活动、画质、灵敏度、UI 主题、**男女各 10 套穿搭**，以及查看版本更新记录。

---

## 基础操作指南

| 按键 | 功能 |
| :--- | :--- |
| `W / A / S / D` | 移动 / 骑行与驾驶方向控制 |
| `Shift` | 奔跑加速 / 车辆冲刺 |
| `Space` | 跳跃 / 二段跳 / 蹲趴时恢复站立 / 飞行时上升 |
| `C` | 地面切换下蹲 / 飞行时下降 |
| `Z` | 地面切换趴下（再按 `Z` 或 `Space` 起身） |
| `鼠标移动` | 进入默认隐藏指针直接环视（无浏览器顶部干扰条；移动端保持触控滑屏） |
| `Alt`（Mac：`Option`） | 唤出 / 重新隐藏鼠标指针（唤出后可点击界面或左键拖拽切换视角） |
| `滚轮` | 缩放镜头距离 |
| `V` | 切换第一人称 / 第三人称视角 |
| `F` | 统一交互（骑车 / 开车 / 乘小白 / 开关教室门 / 落座 / 对话 / 撸猫 / 蜘蛛侠飞丝） |
| `右键` | 蜘蛛侠模式下随时发射飞丝 |
| `B` | 一键召唤 7MA 共享单车 |
| `G` | 进入 / 落地后退出飞行模式（也可用左上角按钮） |
| `M` | 打开大地图（分类筛选、传送、查看通勤车路线、蓝色位置箭头） |
| `/` | 打开搜索目录 |
| `H` | 一键隐藏界面拍照 |
| `Esc` | 关闭弹窗，或从当前建筑固定门口退出 |

---

## 本地开发与高级运行（进阶）

> 若你需要二次开发、修改源码或本地托管 `dist/`，请先安装 **Node.js LTS**（<https://nodejs.org/>）。

### 双击本地静态服务启动器
- **macOS**：双击项目根目录 **`启动 CHU-World.command`**（如遇安全提示请右键 → 打开，或执行 `chmod +x "启动 CHU-World.command"`）。
- **Windows**：双击项目根目录 **`启动 CHU-World.bat`**。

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

# 手动兜底发布到 GitHub Pages（日常无需执行，push main 已由 CI 自动发布）
npm run deploy
```

### CI/CD 自动发布机制（维护者须知）

仓库内置 `.github/workflows/release-and-pages.yml`：
- **触发时机**：代码或资产 push 到 `main` 分支时自动触发（仅修改 `*.md` 文档不会触发），也可在 GitHub Actions 页面手动 `Run workflow`。
- **自动完成四件事**：先跑 `npm test` 把关 → `npm run build:single` 构建 → ① 切 4 个分片并以单提交 orphan 方式强推 `offline-cdn` 分支，生成国内免梯子下载页 `dist/download.html` 与 `dist/CHU-World.zip`；② 以单提交 orphan 方式强推更新 `gh-pages`（GitHub Pages 在线版、下载页、ZIP 直链自动更新且分支历史不膨胀）；③ 更新固定 tag 为 `latest` 的滚动 Release，用最新 `CHU-World.html` 覆盖同名资产；④ 保证永久下载链接 `releases/download/latest/CHU-World.html` 与 `download.html` 永远对应最新离线包。
- **权限要求**：Settings → Actions → General → Workflow permissions 需保持 **Read and write permissions**（本仓库已配置）。

### 打包分享与公网部署

| 场景 | 需要发/传的东西 | 不需要发/传的东西 |
| :--- | :--- | :--- |
| **1. 发给朋友零门槛本地玩** | 国内免梯子直接发 `https://codevoyager-docx.github.io/CHU-World/download.html`（或 ZIP 直链 `.../CHU-World.zip`），或下载好的单个 **`CHU-World.html`** | 其余全部文件都不用 |
| **2. 直接部署静态站点**（Cloudflare Pages / Netlify） | **只传 `dist/` 文件夹** | 其他所有文件和文件夹都不用 |
| **3. 开源到 GitHub / 自动部署**（GitHub Actions / Pages / Release） | `src/`、`index.html`、`package.json`、`package-lock.json`、`vite.config.js`、`scripts/`、`.github/workflows/`、`启动 CHU-World.*`、`README.md`、实体 **`public/assets/`** | `CHU-World.html`（CI 构建产物）、`node_modules/`、`dist/`、`test-results/`、原始 68 段源 `*.html` |

- 架构与二次开发规范见：[项目开发介绍与规范.md](./项目开发介绍与规范.md)。

---

## Contributor & 致谢

### Contributor
1. **长大小肥鱼**（可承接信院保研咨询或辅导，QQ：`1512496086`）
2. **Yuqi Lou**

### 声明与致谢
- 三维校园基础数据致谢原校园漫游资产作者 `Lcrab1 / Weishui-Campus-Tour` 及 OpenStreetMap 贡献者。
- 交互设计与界面风格参考 `hibuaa.com` 开放世界、Minecraft、GTA等。
- 本项目仅供学习、交流与校园文化展示使用，请勿用于商业用途。
- 本项目为独立开发的非官方校园同人作品，画面风格致敬《我的世界》（Minecraft）方块体素风，与 Mojang、微软及网易无任何官方关联；《我的世界》/ Minecraft 商标归其权利人所有。
