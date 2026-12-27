# CHU-World 2.0 全面微调修复与新特性实施计划（AI 直接可执行版）

> **目标代码仓库**：[CodeVoyager-docx/CHU-World](https://github.com/CodeVoyager-docx/CHU-World)（`Vite 6` + `ESM` + `Three.js 0.160.0` + `three-mesh-bvh` + `Vitest`）
> **配图目录**：`/Users/xiaoxu/Downloads/CHU-World bug修复与优化/微调修复与优化/`（共 **15 张** 实拍图，`图01`–`图15` 严格按任务 1 对 1 编号）
> **执行方式**：本 Plan 已汇总原 11 项微调优化 + 第一轮新增 8 项 + 第二轮新增 8 项关键修复（含最高优先级无边界自由视角 Pointer Lock、全校空气墙系统性根治与品牌车真实 3D 物理模型）+ 收口打包同步，共计 **28 项任务**，划分为 **4 个解耦且可独立回归验证的实施阶段（Stage 1–4）**。各阶段按第 0.1 节完成测试、打包及三个本地入口验收，再进入下一阶段。

---

## 0. 全局架构红线与防返工守则（每阶段执行前必核）

1. **只读资产严禁修改**：绝对不要直接修改 `public/assets/` 下的任何二进制 `.gz`/贴图或原始源 HTML；所有几何剔除、补强、改色、去树与新地标/门店均须在 `src/` 运行时纯内存完成（原生网格局部裁剪必须采用退化三角形原地替换或 `src/world/meshCarver.js` 分桶裁剪，严禁破坏 `spec.cuts` 的 LOD 阶梯与离散 `paint[3]` 材质码）。
2. **坐标与朝向不变量**：三维世界严格采用 **Z 轴向上**（`+X` 东、`+Y` 北、`+Z` 上），主角身高 `1.68m`，局部朝向 `+Y`（`root.rotation.z = -heading`）。
3. **既有硬规范零回归**：
   - 永不恢复 `21A B1` 逻辑层；严守「零绿标」纯 3D 门洞进出原则；
   - 保持 `PERSONA_TYPES.length === 12`、`CHANGELOG_ENTRIES[0].version === '2.0.0'`、`index.sites.length === 130`（`campusIndex.test.js`）、室外建筑碰撞体数 `>= 115`（`collision.test.js`）等既有单测契约；
   - 所有弹窗统一纳入 `src/main.js` 的 `anyModalOpen()` / `closeOtherModals()` / `handleEscape()` 优先级链；
   - 所有非弹窗 HUD 按钮点击后必须调用 `hud._releaseFocus(btn)` 防 `Space` 误触；
   - 动态对象复用共享几何/材质/贴图，`dispose()` 严禁销毁全局共享资源（共享资源使用 `Set` 去重释放）；纯静态群组冻结 `matrixAutoUpdate = false`；
   - 所有新功能（含搜索整合、毛玻璃提示条、内置拍照/录屏反馈）在 GitHub Pages 在线版与 `file://` 双击离线单文件 `CHU-World.html` 下均零报错。

---

## 0.1 每阶段交付与最终发布

**Stage 1–4 每次收尾都同步三个本地入口。**

1. 以本阶段最终源码为准，执行 `npm run build:single`。该命令先执行 `npm run build` 生成 `dist/`，再将脚本、样式和资产内联到根目录 `CHU-World.html`。运行 `npm test`，完成本阶段回归。若验收后又改动源码，重新打包和验收。
2. 断网双击 `CHU-World.html` 验证可进入漫游。Windows 的 `启动 CHU-World.bat` 与 macOS 的 `启动 CHU-World.command` 都从各自所在目录调用 `node scripts/serve-dist.mjs --rebuild`，构建成功后打开本目录的服务。保留 .bat 的 CRLF、.command 的 LF 和可执行权限。
3. 比对三种入口的欢迎页、操作提示、HUD 和本阶段代表功能。检查已有服务和旧缓存不会打开其他目录或旧版页面。记录测试环境与未实测的平台。阶段 PR 同步提交最新离线 HTML 和必要的启动器改动。

**四个阶段全部验收后再统一更新两份文档和线上站点。** Stage 1–3 不改动 `README.md`、`项目开发介绍与规范.md` 或 `gh-pages`。Stage 4 完成本地交付后，按下文的文档与发布步骤收尾。

---

## 0.5 双 Agent 并行深度审查发现与纠偏总表（已全部融入下文）

> [!CAUTION]
> 以下 **10 项 P0 级必现冲突/方案失效点** 与 **多处既有单测硬契约破坏** 均经两名只读审查子 Agent 对照真实源码、`geo*.bin.gz` 解码实测与全部 23 个 Vitest 单测核实，已全部提前纠偏写入对应任务，施工时严禁退回旧写法：
> 1. **`T05` 屋顶空气墙与飞行落地跨端瞬移两处真正元凶**：`movement.js:409` 室外防掉回拉（`z > 1.25 && groundZ < state.z - 0.95`）会继续死拦屋顶边界；`movement.js:308-320` 用数字 OSM `hitBld.id` 去查字符串 `ENTERABLE_ID_SET` 恒为 `false`，把全校 60+ 开放建筑低空落地误当封闭建筑甩飞！已双双补齐根治方案，同时守住 `collision.test.js:102` 的 `>= 115` 建筑底线与 `LIB/WX2/GYM` 高挑空中庭不被误判为露天屋顶。
> 2. **`T04` `D23B` 1F 被 `extraStops` 覆盖 & 双座门厅交界闪退**：`isDorm23` 注入 `1F` 必须放在 `extraStops` 循环**之后**（否则被 `D23B` 原 stop 覆盖），且 1F 共享门厅内跨 `y = 366.625 / 335.365` 需原地无缝切换 `D23A <-> D23B` 避免闪退室外。
> 3. **`T02` 原生单车跨 24 个 Spec 过滤陷阱**：按单 spec 算 6.5m 邻居 `< 2` 会误删 **82%（903/1105 辆）** 正常混停单车！已改为在解码 chunk 前跨 24 个 spec 全局预建坐标索引与黑名单，并在 `for (ti)` 开头直接 `continue` 跳过；同步补改 `main.js:1367` 文案与 `isSummoned` 提示分支。
> 4. **`T09 & T10` `campusIndex.test.js` `sites.length === 130` 契约 + 瑞幸室内 OBB 失效 + 雕塑坐标撞树**：瑞幸与 75 周年地标一律仅注入 `searchItems`（不改 `sites.length`）；瑞幸背墙/吧台必须同步进 `bvhCollider`（因 `constrainInsideBuilding` 与 `IndoorNavGrid` 不读 `obstacles`）且店员室内外双态可见；`T10` 4 处坐标已全部通过脚本重新校准为 **0 撞树、0 占路、0 压单车集群** 实测坐标。
> 5. **`T11` `[579]` 过滤颜色写错 + `elevation.js` 漏东西弯道 + `stepCar` 无敌分支截断 `<=0.55m`**：`[579]` 的 `cuts[0]` 挡路三角面是 **934 个草坡竖坎/混凝土挡沿**（非 `cuts[1..5]` 护栏），须整项免进 `wallOut`；`inProvingZone` 须扩至 `x∈[-725,412]`；`stepCar` 缺 `vz/onGround/airborne/pitch` 且旧无敌早退把小白/无敌车锁死 `<=0.55m` 爬不上坡！已拆分为 **3 个正交无敌标志**（`manualCarInvincible`/`shuttleDefaultInvincible`/`stuntInvincible`）并统一 4 类载具垂直抛物线与 `pitch` / `FirstPersonCockpitRig` 同步。
> 6. **`T12` 汽车 1P 双指针状态机互搏 + 三处 `vh-sub` 覆写**：显示指针（`canvas pointermove`）与隐藏指针（`document pointermove`）及 `rotateKeys`、`wheel` 切 1P 须在 `CameraController` 内统一接管，并用共用函数统一 `main.js:1005,1281,2741` 副标题；文案用「按住左键环视」避开 `round3_controls.test.js:191`。
> 7. **`T12b` 字段名错误 + 多圆重复撞击 + LOD 冻结半空 + 既有单测冲突**：汽车 NPC 是 `behavior === 'drive_car'`（无 `isDriver`），须排除 `seated`/抢车态；`moveMultiCircle` 需按 NPC 引用去重 + 减速冷却；`npc.knockback` 须入 `isSpecialState` 并在 `lodTier >= 2` 继续推进落地；特效放 `src/entities/teleportBeam.js` 池化实现；同步更新 `round9_fix_r1.test.js:235-248`。
> 8. **`T13` 大地图搜索 3 处断链**：补通 `main.js:682` `focusSearch` 透传、`main.js:3443` 3 参 `onEnterIndoor`、及 `fullMapModal.js` 的 `selectedSearchItem`/`indoor-stop` 卡片迁移；与 `T16` 配对满足 `ui_smoke.test.js:11` 4 按钮断言并同步 `round3_controls.test.js:196`。
> 9. **`T14` `handleEscape()` 拍照穿透 & 顶部多浮条防重叠**：`#cursor-hint-banner` 响应 `Esc` 必须附加 `!app.photoHidden` 条件；同步更新 `round3_controls.test.js:186`；`T11` 卡死复位条移至中下方 `bottom: 102px`、与顶部提示条/录屏条零重叠。
> 10. **`T16` 隐藏指针锁死录屏条 + WebGL 黑屏 + Safari 编码坑 + 剪贴板图片兼容**：彻底弃用海外邮箱/FormSubmit，改用**国内飞书多维表格收集表单（免登录匿名，线上与离线 `CHU-World.html` 统一）**；录屏条与预览层放 `#hud` 外（避开 `body.is-cursor-hidden .hud * { pointer-events: none }`）；拍照在 `renderer.present()` 同帧同步截高清 PNG；`MediaRecorder` 动态探测 `webm/mp4`；支持**一键复制 Bug 文本**与**一键复制图片到剪贴板（`ClipboardItem('image/png')`，`file://` 或不支持时自动降级一键保存文件）**及视频一键保存。
> 11. **`T00` Pointer Lock 4 大并发竞态 & 旧单测禁令 + `Esc` 零冲突定调**：`round3_controls.test.js:170,173` 显式禁止 `requestPointerLock` / `edgeTurnRate`（已改正向契约并避开旧名）；`requestPointerLock()` Promise 需配单调代际令牌 `plEpoch` + `.catch()` + `pointerlockchange` 即时重校验（防弹窗打开后异步锁死光标）；**应用层取消 `Esc` 控制指针显隐**（仅 `Alt/Option` 控制 `cursorVisible`；浏览器内核因安全策略按 `Esc` 释放 Pointer Lock 时不切 `cursorVisible = true`，下次单击画面自动重锁，区分 `Alt+Tab` 失焦与 `Esc` 退锁并防 `150ms` 双触发）；Pointer Lock 期间严禁混用 `setPointerCapture`（改由 `lockedLeftBtnDown` 接管并与 `T12` 汽车/小白 1P 兼容），同步在 `welcome-start` 同步手势锁、Win `Alt` `keyup` 禁菜单抢焦与 `35ms` 1000Hz 鼠标毛刺窗。
> 12. **`T10b` `[969]` 巨型合批假点 + 线性截断挤掉图书馆 + 灌木埋贴花**：`[969] 中心广场 · 小叶绿篱侧面` 为 `t=[[]], r=62.09` 会把 `(0,0,0)` 纯石板再注为假浇水点！已加 `transforms[ti]?.length >= 3 && spec.r <= 12 && pz <= 2.0` + 滤除 135 处建筑内绿植 + **40–50m 空间网格轮询抽样**（`yard` 优先）+ 贴花向玩家外移 `0.35m` + 水珠按真实距离动态算水平初速。
> 13. **`T08b` 保留原生透明门厅不移外门防雨棚 Z-fighting**：实测 `[66] WH1` 在 `y∈[-76.86,-74.47]` 自带完整透明玻璃门厅与 `z=3.83` 雨棚，若移动 `campusAdditions.js:1191` 外门至 `y=-77.0` 会与雨棚严重穿插！已改为仅在 `campusRenderer.js ~L1250` 精准退化 10 个黑板三角面，不动外门位置（南门/WH2 已实测无黑板）。
> 14. **`T12c` / `T02b` / `T03c` 细节并发收口**：`T12c` 兼容左右 Shift 同按松一侧（仅 `e.shiftKey === false` 清双侧）并在 `document pointermove` 补调 `syncShiftFromEvent`、`prepareForVehicleMount` 清 `doubleTapSprint`；`T02b` 加 `0.35m` 直线偏移上限且单测分层断言（`extra-* < 0.20`、原版 `< 0.65` 避误杀 83 对斜停）；`T03c` 修正真实符号 `zoneAnchors.sports`/`classifyDialogueTopic`、放宽体育场路网搜边至 `130m`、3 条跑道分道错峰防 32 人双双叠生。

---

## 一、全部 15 张实拍图与任务总索引

| 图号 | 文件路径（相对本 Plan 所在目录） | 对应任务 | 所属阶段 | 核心视觉证据 |
| :---: | :--- | :---: | :---: | :--- |
| **图01** | [微调修复与优化/图01-需求04-修远三区共享大厅入口白盖板.png](./微调修复与优化/图01-需求04-修远三区共享大厅入口白盖板.png) | `T07` | Stage 2 | 修远三区 1F 共享大厅脚下多余白色叠层地板 |
| **图02** | [微调修复与优化/图02-需求04-树蕙园西侧楼梯入口白盖板与白色楼梯.png](./微调修复与优化/图02-需求04-树蕙园西侧楼梯入口白盖板与白色楼梯.png) | `T07` | Stage 2 | 树蕙园 2F/3F 西侧楼梯口高亮补洞板 + 门外白色楼梯 |
| **图03** | [微调修复与优化/图03-需求04-树蕙园立面补实白条与白色楼梯色差.png](./微调修复与优化/图03-需求04-树蕙园立面补实白条与白色楼梯色差.png) | `T07` | Stage 2 | 「树蕙园」金字上下两道亮灰白封槽横条 `f1UpperSlot1/2` 与楼梯色差 |
| **图04** | [微调修复与优化/图04-需求05-711便利店楼梯处残留灯管标注.png](./微调修复与优化/图04-需求05-711便利店楼梯处残留灯管标注.png) | `T08` | Stage 2 | 双红箭头标注 7-11 楼梯通道中上/中下 2 根灯管（店内 2 根保留） |
| **图05** | [微调修复与优化/图05-需求06-汽车试验场高速环道与阶梯草坡待升级物理坡道.png](./微调修复与优化/图05-需求06-汽车试验场高速环道与阶梯草坡待升级物理坡道.png) | `T11` | Stage 3 | 1951 旁「汽车试验场 · 双向变坡高速环道 `[579]`」弯道与阶梯草坡 |
| **图06** | [微调修复与优化/图06-需求09-v2.0版本更新记录精简对照.png](./微调修复与优化/图06-需求09-v2.0版本更新记录精简对照.png) | `T15` | Stage 4 | 设置页 v2.0.0 更新记录（需精简短句、标签改 `2.0版`、留彩蛋句） |
| **图07** | [微调修复与优化/图07-需求11-1951商业街瑞幸咖啡待放置空铺位与后方肯德基.png](./微调修复与优化/图07-需求11-1951商业街瑞幸咖啡待放置空铺位与后方肯德基.png) | `T09` | Stage 2 | 1951 一号楼拐角无招牌空玻璃铺位（背后紧贴肯德基内窗/门洞） |
| **图08** | [微调修复与优化/图08-新增01-23号宿舍楼右下角缺失1F按钮.png](./微调修复与优化/图08-新增01-23号宿舍楼右下角缺失1F按钮.png) | `T04` | Stage 1 | 北门 23 号公寓 A 座 1F 门厅内，右下角楼层栏仅 `2F`–`13F` 缺 `1F` |
| **图09** | [微调修复与优化/图09-新增02-23号楼东侧共享门厅入口误进2F与屋顶空气墙.png](./微调修复与优化/图09-新增02-23号楼东侧共享门厅入口误进2F与屋顶空气墙.png) | `T04` `T05` | Stage 1 | 23 号楼东侧矮层共享门厅 `[209]` 玻璃大门（进门误切 2F + 矮层屋顶空气墙） |
| **图10** | [微调修复与优化/图10-新增05-长安大学75周年校庆地标实拍参考.jpg](./微调修复与优化/图10-新增05-长安大学75周年校庆地标实拍参考.jpg) | `T10` | Stage 2 | 长安大学 75 周年校庆地标雕塑实景（公路学院草坪原址实拍参考） |
| **图11** | [微调修复与优化/图11-新增06-鸿渐园21号楼一站式社区入口树木草丛圈选.png](./微调修复与优化/图11-新增06-鸿渐园21号楼一站式社区入口树木草丛圈选.png) | `T06` | Stage 2 | 红圈标注配电间西侧至鸿渐园 21 号楼「一站式学生社区」入口阻路树带与草丛 |
| **图12** | [微调修复与优化/图12-新增07-图书馆门口草丛浇水点偏离实况.png](./微调修复与优化/图12-新增07-图书馆门口草丛浇水点偏离实况.png) | `T10b` | Stage 2 | 图书馆门口站在石板空地对着空气浇「步道绿植花坛」，实际绿植在右上数米外 |
| **图13** | [微调修复与优化/图13-新增08-公路学院门口运动服NPC抱团聚堆.jpg](./微调修复与优化/图13-新增08-公路学院门口运动服NPC抱团聚堆.jpg) | `T03c` | Stage 1 | 公路学院门口草坪上数十名红黄蓝运动服跑步 NPC 抱团挤成一圈 |
| **图14** | [微调修复与优化/图14-新增09-鸿远一区大门内部黑墙遮挡.png](./微调修复与优化/图14-新增09-鸿远一区大门内部黑墙遮挡.png) | `T08b` | Stage 2 | 鸿远教学楼一区 1F 共享研讨区室内回看大门，正中为一整块死黑实心墙 |
| **图15** | [微调修复与优化/图15-新增10-修远湖景观桥两侧2D水域空气墙.png](./微调修复与优化/图15-新增10-修远湖景观桥两侧2D水域空气墙.png) | `T05b` | Stage 1 | 修远湖景观桥 `[586]` 南北两端引桥在 `z=0.26–0.51m` 被 2D 水域多边形封成空气墙 |

---

## 二、分阶段实施总览（4 Stages）

| 阶段 | 主题 | 包含任务 | 预计改动模块 | 阶段门禁 |
| :--- | :--- | :--- | :--- | :--- |
| **Stage 1** | **【最高优先】无边界 PUBG 自由视角**、载具生态并排归置、NPC 分流/防抱团 & 23 号楼与**全校空气墙系统性根治** | **`T00` 原生 Pointer Lock 无限 360° 自由视角（必优先）**、`T01` 小白减至 5 辆、`T02` 单车集中管理与 15s 归位、`T02b` 全校自行车/电动车严格并排（禁止首尾相接）、`T03` NPC 身份/对话/电控更名、`T03b` NPC 人车分流、`T03c` 公路学院与朝晖 12 号公寓跑步 NPC 抱团修复、`T04` 23 号楼补 1F 与东门进 1F、`T05` 23 号楼屋顶空气墙与飞行落地瞬移根治、`T05b` 修远湖景观桥两端 & 全校亲水桥/台阶/步道 5 大系统性空气墙根治 | `cameraController.js`, `main.js`, `hud.js`, `constants.js`, `shuttleManager.js`, `vehicleManager.js`, `campusRenderer.js`, `campusAdditions.js`, `campusWalkGraph.js`, `npcManager.js`, `npcDialogues.js`, `indoorManager.js`, `collision.js`, `bvhCollider.js`, `movement.js`, `campusLifeManager.js` | 第 0.1 节测试、打包与三个入口验收 |
| **Stage 2** | 3D 校园场景精细修复、鸿远黑墙摘除、全校真实绿植浇水、瑞幸门店与 75 周年地标 | `T06` 清鸿渐园 21 号楼入口阻路树木草丛并还原空地、`T07` 修远/树蕙园白盖板与立面/楼梯色差统一、`T08` 7-11 楼梯 2 根残留灯管清除、`T08b` 鸿远一区大门内部黑墙摘除还原通透大门、`T09` 1951 瑞幸咖啡门店与肯德基隔离、`T10` 全校 4 处 75 周年校庆地标、`T10b` 全校花坛/草丛浇水锚点精准绑定真实绿植 | `campusRenderer.js`, `campusAdditions.js`, `bvhCollider.js`, `campusIndex.js`, `indoorManager.js`, `collision.js`, `campusLifeManager.js`, `npcManager.js`, `npcDialogues.js` | 第 0.1 节测试、打包与三个入口验收 |
| **Stage 3** | 核心驾驶物理与相机系统升级（坡道飞跃 + 汽车/小白 1P + 撞 NPC + 电动车 Shift 卡死 + 品牌车真实 3D 物理模型） | `T11` 汽车试验场东西双侧物理坡道 + 分人称特写/保视角 + 空中无敌智能退出 + 卡死 3s 按 `R` 复位、`T12` 汽车 & 小白代班司机第一人称默认朝前跟随车头 + 按住左键拖动环视 + UI 提示、`T12b` 开车撞击步行 NPC 撞开动作/特效/音效/车辆微减速与吐槽对话、`T12c` 修复电动车长按 Shift 松开后一直显示「冲刺中」（全载具 Shift 键粘滞根治）、`T12d` 全校 33 款品牌车真实 3D 阶梯物理模型（支持跳跃登引擎盖/沿风挡上车顶与飞行降落车顶） | `elevation.js`, `bvhCollider.js`, `movement.js`, `collision.js`, `cameraController.js`, `stylizedCharacter.js`, `npcManager.js`, `npcDialogues.js`, `teleportBeam.js`, `vehicleManager.js`, `shuttleManager.js`, `vehicleCatalog.js`, `main.js`, `hud.js` | 第 0.1 节测试、打包与三个入口验收 |
| **Stage 4** | HUD/UI 重构、飞书表单反馈系统与全量交付同步 | `T13` 搜索集成进大地图并取消右上角搜索键、`T14` 还原引导后顶部毛玻璃光标提示条、`T15` 精简 v2.0 版本更新记录、`T16` 右上角反馈按钮（Canvas 拍照/录屏 + 附件追加 + 一键复制 Bug 内容/附件 + 飞书多维表格表单统一提交）、`T17` 补齐专项单测、`T18` 同步 `CHU-World.html`、`README.md` 与 `项目开发介绍与规范.md` | `index.html`, `main.css`, `constants.js`, `fullMapModal.js`, `hud.js`, `changelogData.js`, `feedbackModal.js`(新), `main.js`, `tests/unit/*`, `CHU-World.html`, `README.md`, `项目开发介绍与规范.md` | 第 0.1 节验收，统一更新文档和 Pages |

---

# Stage 1 · 【最高优先】无边界 PUBG 自由视角、载具生态、NPC 精准匹配 & 23 号楼根治

### T00 · 【最高优先】彻底根治隐藏指针受浏览器边界限制：原生 Pointer Lock 无限 360° 自由视角（Win/Mac Chrome/Edge/Safari + 离线单文件全兼容）
- **改动文件**：`src/main.js`、`src/camera/cameraController.js`、`src/ui/hud.js`、`src/styles/main.css`、`tests/unit/round3_controls.test.js`。
- **已查明根因**：当前 `main.js:2482-2514` 的「隐藏鼠标指针模式」仅用 CSS `cursor: none` 视觉隐身，再计算 `e.clientX - prevX`；操作系统底层指针仍在窗口内真实移动，一旦撞到屏幕/浏览器四边（Chrome/Edge/Firefox 撞边 `clientX` 锁死不动、macOS Safari 撞左边还会强行拉出侧边栏），就彻底转不动视角！
- **浏览器最优解架构（W3C 原生 Pointer Lock API 为主 + 跨浏览器异常防坑 + 边缘自动兜底）**：
  1. **原生 Pointer Lock 核心锁定 + Promise 异步竞态防护（真正 PUBG / CS 级无限 360° 旋转）**：
     - 维护单调递增代际令牌 `let plEpoch = 0` 与 `let plReqEpoch = 0`；**凡调用 `exitCanvasPointerLock()`、打开任意弹窗、`setCursorVisible(true)`、`window blur`、`visibilitychange(hidden)` 均立即 `plEpoch++`**；
     - 封装 `requestCanvasPointerLock()`：记 `const myEpoch = ++plEpoch; plReqEpoch = myEpoch;`；优先尝试 `canvas.requestPointerLock({ unadjustedMovement: true })`（Win/Chrome 禁用鼠标加速），并用 **`Promise.resolve(ret).catch(...)`** 捕获异步 rejection（Safari/Firefox 不支持 options 时无报错降级无参 `canvas.requestPointerLock()`；Chrome `Esc` 后 1.25s 冷却期 `SecurityError` 或无 user activation `NotAllowedError` 静默吞掉绝不抛 `Uncaught (in promise)`！）；
     - 锁定后 OS 光标由内核冻结在画布中心，**永不触碰屏幕或浏览器边界、Safari 左划 0 触发侧边栏**；
     - 封装 `exitCanvasPointerLock()`：递增 `plEpoch++`，若 `document.pointerLockElement === canvas` 安全调用 `document.exitPointerLock()`，并清 `lastFreeMouse = null` 与 `lockedLeftBtnDown = false`。
  2. **用户手势触发、Windows `Alt` 防抢焦与 `Esc` 吞键/双触发/切窗竞态隔离**：
     - 触发时机（全部在同步用户手势内，**早于任何 `setTimeout`**）：
       1. `welcome-start` 点击回调中**同步**调用 `requestCanvasPointerLock()`（不等 `handleModalClosed` 的 `setTimeout(..., 0)`）；
       2. 桌面端隐藏指针态（`!cursorVisible && !anyModalOpen()`）且当前未锁定时，**单击 3D 画布任意处立即重新锁定**（当次点击只负责锁定，不叠加启动 `pointerDrag`）；
       3. 按 `Alt` / `Option` 切回隐藏指针时：先置 `cursorVisible = false` 并尝试 `requestCanvasPointerLock()`；因修饰键本身在 Chrome/Safari 常不授予 user activation，若未立即锁成功则显示轻量弱提示「单击画面进入无限 360° 自由视角」，首次单击即刻完成真锁定；
       4. **`onKeyUp` 防 Windows `Alt` 菜单抢焦**：对 `AltLeft`/`AltRight` 补 `if (app.ready && !anyModalOpen()) e.preventDefault()` 确保焦点稳留画布。
     - **监听 `document` `pointerlockchange` 与 `pointerlockerror`（严格防 3 类并发竞态）**：
       - **竞态 1（异步迟到锁定）**：变为 `document.pointerLockElement === canvas` 时，**即时重校验** `if (!app.ready || anyModalOpen() || cursorVisible || document.hidden || isTouchPrimaryDevice() || plReqEpoch !== plEpoch)`，任一命中当场 `document.exitPointerLock()`，100% 杜绝弹窗内锁死光标；
       - **竞态 2（`Alt+Tab` 切窗误杀录屏/室内）**：变为未锁定且非主动 `exitCanvasPointerLock()` 引起时，先判 `const isWindowLost = document.hidden || !document.hasFocus();` —— **失焦/切窗仅清输入、不切 `cursorVisible`、绝不执行任何 `Esc` 关闭语义**（保护 `T16` 录屏、`indoor-roam`、`seated`/`resting`）；
       - **竞态 3（取消 `Esc` 控制鼠标指针 + 防 Chrome 吞 `Esc` / Firefox 双触发）**：
         * **【终审硬规范】应用层绝不将 `Esc` 绑定为指针显隐键**（仅有 `Alt/Option` 键和弹窗开关控制 `cursorVisible`！）；
         * 当浏览器内核因安全策略在玩家按 `Esc` 时强制释放 Pointer Lock（窗口仍聚焦）时，**不将 `cursorVisible` 翻为 `true`**（维持隐藏指针自由视角语义，依托软兜底 + 轻量提示「点击画面恢复无限自由视角」，下次单击画布瞬间重锁），并记录 `lastExternalUnlockAt = performance.now()`（规避 1.25s 冷却报错）与 `lastPlEscAt = performance.now()`；
         * 若当前存在应由 `Esc` 关闭的最高优先级业务态（如 `#cursor-hint-banner`、`T16` 录屏、`resting`/`seated`、`indoor-roam` 等），仅当聚焦且浏览器吞掉 `keydown('Escape')` 时由 `pointerlockchange` 兜底触发单层 `handleEscape()`，并让 `onKeyDown('Escape')` 在 `performance.now() - lastPlEscAt < 150` 内直接 `return` 彻底消灭双触发！
     - 同步更新 `index.html:426` 引导页文案为「移动鼠标无限环视（点击画面锁定）· `<kbd data-cursor-key>Alt</kbd>` 显隐指针」。
  3. **`setPointerCapture` 互斥隔离 + `movementX / movementY` 尖峰与高刷屏滤波**：
     - **【P0 严禁与 Pointer Lock 混用 `setPointerCapture`】** 仅在 `!isPointerLocked()` 时走原有 `hiddenCaptureId` / `canvas.setPointerCapture`；**`isPointerLocked() === true` 时严禁调用 `setPointerCapture`**，左键按下态改由独立变量 `lockedLeftBtnDown`（监听 `window` `pointerup`/`pointercancel` 并以 `(e.buttons & 1)` 实时校验）维护，与 `T12` 汽车 1P 左键环视共享同一干净状态，零 `InvalidStateError`、零粘滞！
     - **高刷屏（1000Hz）+ 归中毛刺双滤波 + 高 DPI 鼠标灵敏度校准**：Pointer Lock 激活时设 `plWarmupFrames = 2` 且记录 `plLockedAt = performance.now()`，丢弃锁定后前 2 帧事件，并在锁定后 `35ms` 窗口内丢弃 `|mx| > 80 || |my| > 80` 的归中跳变；常态下丢弃 `|mx| > 350 || |my| > 350` 硬件尖峰，对 `unadjustedMovement` 原始硬件增量做平滑基础系数校准并限幅 `[-140, 140]` 传入 `controller.rotateFreeLook(dx, dy)`；同步将设置页灵敏度滑块下限（`main.js:810`、`index.html`、`settingsModal.js`）由 `0.5×` 放宽至 **`0.25×`**（上限维持 `1.8×`），兼顾高 DPI 游戏鼠标与 Mac 触控板；
     - 每次退出 Pointer Lock 同步重置 `lastFreeMouse = null` 防退锁首帧视角跳变；`probeWebTarget()` 纯走相机视线，右键飞丝与 Pointer Lock 100% 兼容。
  4. **未锁定软兜底 & 既有单测更新**：
     - `!cursorVisible && !isPointerLocked()` 时保留 `clientX/Y` 追踪 + 贴近四边 `<= 20px` 持续平滑旋转兜底（**严禁命名为旧标识符 `edgeTurnRate`**，如命名为 `unlockedEdgePanSpeed`）；
     - 同步更新 `tests/unit/round3_controls.test.js:168-174`：将 `L170` 的 `not.toContain('requestPointerLock')` 改造为正向契约断言（校验 `requestPointerLock`、`pointerlockchange`、`pointerlockerror`、代际校验与降级保护存在，继续守住无 `triggerGroundClick`/`Comma` 与无 `edgeTurnRate`）。
- **验收**：
  - [ ] 在 Windows/Mac 的 Chrome、Edge、Safari 中点击「开始漫游」进入隐藏指针模式，鼠标朝左/右/上/下连续狂转多圈（>1080°），视角无限丝滑自由旋转（PUBG 手感），绝不撞边卡死、Safari 向左转绝不拉出侧边栏；
  - [ ] 按 `Alt/Option` 瞬间释放锁定并呼出指针可点击所有按钮，再按 `Alt/Option` 或单击画面立即恢复无限自由视角；
  - [ ] 打开/关闭弹窗、拍照、录屏、汽车第一人称左键环视、离线 `CHU-World.html` 下均零报错零视角甩飞。

---

### T01 · 将小白通勤车数量减至 5 辆
- **改动文件**：`src/world/constants.js`、`src/entities/shuttleManager.js`、`tests/unit/round4_experience.test.js`、`tests/unit/round6_life_and_hijack.test.js`。
- **精确执行步骤**：
  1. 将 `src/world/constants.js` 中 `SHUTTLE_SCHEDULE.BUS_COUNT` 由 `7` 改为 `5`。
  2. 检查 `src/entities/shuttleManager.js:613-615` 中 `_parkBusAtDepot(bus, idx)` 在 `idx ∈ [0..4]` 时的停库坐标偏移，将 `(Math.floor(idx / 2) - 1.5) * 6.5` 按 5 辆微调居中（如 `-1.0`），确保回库整齐居中不重叠，同步顶部注释。
  3. 同步更新全部 4 处既有测试行（推荐引用 `SHUTTLE_SCHEDULE.BUS_COUNT`）：
     - `tests/unit/round4_experience.test.js:201-202`：`expect(SHUTTLE_SCHEDULE.BUS_COUNT).toBe(5)` 与 `expect(mgr.buses).toHaveLength(5)`；
     - `tests/unit/round6_life_and_hijack.test.js:304, 324`：将 `L304` 模拟构造数组 `length: 7` 与 `L324` 断言 `toBe(7)` 同步改为 `SHUTTLE_SCHEDULE.BUS_COUNT`（`5`）。
- **验收**：`shuttleManager.buses.length === 5`，环线等距 `totalLength / 5` 发车，大地图同步显示 5 个小白标记。

---

### T02 · 自行车与电动车集中停放管理 + 下车 15s / 15m 自动归位
- **改动文件**：`src/world/campusRenderer.js`、`src/world/campusAdditions.js`、`src/entities/vehicleManager.js`、`src/main.js`。
- **精确执行步骤**：
  1. **原生马路孤立散车跨 Spec 全局过滤（`campusRenderer.js`）**：
     - **【P0 防误删红线】** 实测 1,105 辆原生单车分散在 **24 个不同颜色/车型的独立 `spec`**（`[692..1063]`），若在 `_addSpec()` 内按单 spec 计算 6.5m 邻居数会误删 **82%（903/1105 辆）** 正常混停车棚！
     - 必须在 `CampusRenderer.init()` 解码几何 chunk **之前**，统一扫描 `this.meta.items` 中所有 `isRideableBikeSpec(it)` 的 `it.t` 构建全校静态单车统一坐标索引，预算全局过滤黑名单 `Set<"${specIdx}:${ti}">`：
       - **车行道入侵过滤**：距离 OSM 车行道中心线 `< 3.2m` 且不紧贴 `BIKE_STATIONS` 的实例（实测约 109 辆）；
       - **孤立单车过滤**：全校跨 spec 半径 `6.5m` 内静态单车邻居数 `< 2` 且距离全部 `BIKE_STATIONS` `> 12m` 的实例（实测约 174 辆，0 辆电动单车误删）。
     - 在 `_addSpec()` 的 `for (ti)` 循环开头命中黑名单**直接 `continue` 跳过**（参考 `[606] ti=794` 银杏树写法，绝不用 0 矩阵污染 `InstancedMesh` 实例槽位，同步不入 `vehicleRegistry.bikes`、不注 OBB、不建 `parkedCatalogProxies`）。
  2. **增补集群复核（`campusAdditions.js` `EXTRA_VEHICLE_CLUSTERS`）**：确认全部 10 处集群严格排列在硬化广场边沿、统一朝向、等距 `1.38m`，0 压占机动车道/草坪/门洞。
  3. **下车超时归位收紧与文案同步（`vehicleManager.js` & `main.js`）**：
     - 自行车/电动车（含 `F` 骑走静态车、`B` 键召唤 7MA、`isHijacked` 被弃车辆）滑行停稳（`< 0.15 m/s`）后，自动归位阈值统一调整为 **`maxAge = 15` 秒** 或 **`maxDist = 15` 米**（汽车保持 `30s / 22m`）；
     - 同步修改 `src/main.js:1367` 硬编码文案为 `'已落锁停放 · 远离或 15 秒后自动归位'`；
     - 在 `vehicleManager.js:932` `_returnRecord()` 中增加 `rec.isSummoned` 分支，输出 `'7MA 共享单车已自动回收'`；对抢来的被弃 NPC 单车/电驴（`rec.isHijacked`）触发 `onReturn` 归位时，确认若原 NPC 处于 `chase_hijacker` 态可干净恢复骑行、不与 `hijackSystem` 重入冲突。
- **验收**：巡检全校主干道 0 辆孤立单车横在马路上；静态车整齐集中停放于各广场停放区；下车停稳 15s 或走远 15m 必自动归位。

---

### T02b · 修复全校自行车/电动车首尾相接乱象，统一严格并排整齐摆放
- **改动文件**：`src/world/campusAdditions.js`、`src/world/campusRenderer.js`。
- **已查明根因（100% 定位）**：
  - 实测全校 1,105 辆原版资产静态单车/电动车本身全部并排（`sideBySide = 843, headToTail = 0`）；
  - **全部首尾相接乱象 100% 源自 `campusAdditions.js:1087-1122` 的 `EXTRA_VEHICLE_CLUSTERS`（10 处共 ~100 辆增补单车/电动车）！**
    - 队列沿数学角排布：`rx = cl.x + Math.cos(cl.dir) * offset, ry = cl.y + Math.sin(cl.dir) * offset`（如 `dir = 0` 沿 `+X` 东西向排布）；
    - 但第 `1104` 行却写了 `const heading = cl.dir + Math.PI * 0.5;` —— 按本项目 Z-up 指南针约定（`euler(0, 0, -heading)`，车头局部 `+Y` 映射为 `(sin(heading), cos(heading))`），`heading = +π/2` 指向 **`(+1, 0)` 即 `+X`，与队列方向完全平行！** 导致全部 10 处集群、近百辆单车/电动车每一辆都车头顶前车车尾首尾相接！
- **精确执行步骤**：
  1. **修正朝向公式（数学保证车头严格垂直于队列轴）**：
     - 队列轴单位向量 `rowDir = (cos(dir), sin(dir))`，车头单位向量 `bikeFwd = (sin(heading), cos(heading))`，二者严格垂直等价于 `rowDir · bikeFwd = sin(dir + heading) = 0`，即 **`heading = -cl.dir`**（或 `Math.PI - cl.dir`，可按各广场面向人行道方向选定朝外统一整齐方向）：
       - `dir = 0`（东西向排成一排）→ `heading = 0`（全部车头朝北）或 `Math.PI`（全部车头朝南），严格并排！
       - `dir = Math.PI / 2`（南北向排成一排）→ `heading = -Math.PI / 2`（全部车头朝西）或 `+Math.PI / 2`（全部车头朝东），严格并排！
  2. **优化并排车距、直线偏移守卫与 OBB 校验**：
     - 单车/电动车 OBB 宽 `0.72m`（`halfW = 0.36m`），将 `campusAdditions.js:1089` 同排相邻间距由 `1.38m` 微调为更真实紧凑美观的并排间距 **`1.15m`**（`isTooClose` 阈值同步调整为 `1.00m`，左右留足 `0.43m` 间隙、绝不穿模）；
     - **【P1 防推歪队列 & 清理空产集群】** 在 `addExtraParkedFleet` 中增加直线偏移上限校验：`if (Math.hypot(safe.x - rx, safe.y - ry) > 0.35) continue;`，防止 `findNearestSafeGround` 把单车螺旋推偏离队列轴破坏笔直并排；同时排查并微调或清理实测产出为 `0` 辆的两处僵尸集群（`cluster[7] (-78,-90)` 明远湖东路与 `cluster[9] (14,-192)` 南门内东），确保配置全部有效；
     - 确认原版烘焙单车、烘焙电动车与 `createMergedStaticEbikeMesh` 局部前向轴全为 `+Y` 且统一采用 `-heading` 约定（已二进制解码实测一致，无需二次偏转）。
  3. **全校防回归分层硬校验**：在 `T17` 专项单测中分层断言——**全部增补单车/电动车（`extra-*`）严格 `|dot(rowDir, bikeFwd)| < 0.20`**（绝对笔直并排）；全校原版保留车按「禁止首尾相接」断言 **`|dot| < 0.65`**（避免误杀原版 83 对合法微斜/双排停放车）。
- **验收**：巡检全校 10 处增补集群（图书馆门前、鸿远、修远、明远、树蕙园、采芹苑、乾健体育馆、南门等）及原版车棚，100% 自行车与电动车均并排整齐停放，0 首尾相接、0 穿模叠放。

---

### T03 · 全面审查并修复 NPC 身份、学院与对话精准匹配（电控更名）
- **改动文件**：`src/entities/npcDialogues.js`（及全仓检索 `电控|电子与控制` 同步清理）。
- **已查明根因**：
  1. `COLLEGES` 同时保留 `'机器人与具身智能学院'` 与旧名 `'电子与控制工程学院'`；
  2. `getNpcProfile()` 用 `GRADES[index % 4]` 分配年级，而 `createNpcPersistentProfile()` 用 `['freshman_stem', 'senior_grad', 'postgrad_lab'][index % 3]` 分配人设，导致大量 `大一` 拿到 `senior_grad`（大四毕业）或 `postgrad_lab`（研二开题）；
  3. `TOPIC_DIALOGUES.teaching` 硬编码 `'你在哪个学院？我公路的，经常在明远和修远之间折返跑。'`，致使信息工程学院等任意学院同学自称公路学院；`ROLE_DIALOGUES.international`、`TOPIC_DIALOGUES.dorm21` 等也存在未做身份约束的硬编码。
- **精确执行步骤**：
  1. **学院名单去重与更名**：从 `COLLEGES` 删除 `'电子与控制工程学院'`（注释同步改为 20 个学院），全仓统一为 `'机器人与具身智能学院'`（检查无任何旧名残留）。
  2. **单一身份档案源 + 强绑定映射（守护 `round8.test.js:304-322`）**：
     - 保持 `PERSONA_TYPES.length === 12`（守护 `tests/unit/round8.test.js:284`）；
     - 重构 `createNpcPersistentProfile(role, rng, index, homeAnchor)`：先确定唯一 `college = COLLEGES[index % COLLEGES.length]` 与 `personaType`，再由 `personaType` 严格决定 `grade`、`activity` 与 `roleBadge`：
       - `freshman_stem` → `grade` 必为 `'大一'` 或 `'大二'`（对话仅含高数/大物/四级/社团/适应校园）；
       - `senior_grad` → **严格绑定 `'大四'`**（杜绝混入 `'大三'` 再过滤导致 `round8.test.js:304` 缺失 `grade` 的 `fakeNpc` 测试桩链条清空、15 轮防重失败；且 `getNpcDialogue()` 在 `npc.profile?.grade` 缺失时按 `personaType` 提供安全默认 `grade`）；
       - `postgrad_lab` → `grade` 必为 `'研一'` 或 `'研二'`，`roleBadge` 显示 `${grade} · ${college}`（匹配课题组/实验室/开题/论文台词）；
       - 其余 9 类角色（`professor`、`intl_student`、`couple_student`、`foodie_squad`、`athlete_runner`、`commuter_cyclist`、`cafe_barista`、`dorm_warden`、`shuttle_driver`）全部保持自身身份、年级与 `college` 一致，不跨级串戏。
  3. **消除全部硬编码学院与 4 处已查明错配语料**：
     - 将 `'你在哪个学院？我公路的...'` 改为 `'你在哪个学院？我{college}的，经常在明远和修远之间折返跑。'`，并在 `getNpcDialogue()` 出口统一执行 `.replace(/\{college\}/g, npc.profile?.college || '信息工程学院')`；
     - 清理审查发现的 4 处具体错配：
       1. `npcDialogues.js:274`：`ROLE_DIALOGUES.lecture_prof` 中的 `'工程机械与智能装备学院'` 统一更正为 `COLLEGES[2]` 的 `'机械工程与智能装备学院'`；
       2. `npcDialogues.js:267`：`ROLE_DIALOGUES.warden[3]` 删除违背红线的 `'下到 B1 就是地下书廊和生活荟！'`，改为 1F/广场相关生活台词；
       3. `npcDialogues.js:70, 89`：`library[16]`（高数下册）与 `teaching[13]`（大物实验）加年级限制（仅 `大一/大二` 触发）或改为全年级通用教学楼/自习台词；
       4. `npcDialogues.js:224`：`ROLE_DIALOGUES.international[9]` 去除硬编码 `'Highway & Bridge Engineering'`，改为通用校园交流或动态匹配学院；
     - 审查净化其余 `TOPIC_DIALOGUES`、`ROLE_DIALOGUES`、`PERSONA_CHAINS` 台词，确保年级/人设/学院零串戏。
- **验收**：全仓搜 `电子与控制|电控学院` 为 0；自动化遍历 200+ 样本与 12 类 `personaType` 多轮对话 0 错配；`round8.test.js` 全绿。

---

### T03b · NPC 交通人车分流：绝大多数步行 NPC 走人行道，自行车/电动车/汽车 NPC 上马路
- **改动文件**：`src/entities/campusWalkGraph.js`、`src/entities/npcManager.js`。
- **已查明根因**：`campusWalkGraph.js:11` 将 `footway` / `pedestrian` / `path`（人行道/步道）与 `residential` / `service`（机动车道）混入同一 `WALK_HIGHWAYS` 等权采样且无侧边人行道偏移；`npcManager.js:634` 步行路由同样等权混用机动车道，导致大量普通步行 NPC 走在校内马路中央，频繁挡车与占用机动车道。
- **精确执行步骤**：
  1. **边级道路属性分级（`campusWalkGraph.js`）**：
     - 给 `CampusWalkGraph` 每条边增加 `roadKind: 'sidewalk' | 'road'` 字段：`footway`、`pedestrian`、`path`、`steps` 标记为 `'sidewalk'`；`residential`、`service`、`unclassified` 标记为 `'road'`。
     - 保留 `edges` 总表兼容既有单测，同时暴露 `sidewalkEdges` 列表；`nextEdgeFrom(nodeId, prevEdgeId, prevDirX, prevDirY, rng, { preferSidewalk = true })` 在 `preferSidewalk === true` 时给 `'sidewalk'` 出边 **`8×–10×` 权重加成**，使步行 NPC 在路口自然优先走人行道/步行道，仅在必要过街或局部无人行道路段短距离借道。
     - **马路边肩人行道偏移（双点安全校验）**：当步行 NPC 落于 `'road'` 边时，在 `samplePointOnEdge` 与 `npcManager.js:3064` `_advanceRoute` 推进目标上均施加合法垂直路肩偏移（`±2.6m–3.3m` 靠路沿侧），并严格经过 `pointSafeForWalkEdge`（含 `containsBuilding`、`containsWater`、`isInGrass`、`bvh.resolveCapsule`）校验，不安全则回退缩小偏移，严守 `round8.test.js:241` 的 `inWater === 0 && inBuilding === 0` 断言。
  2. **步行 vs 载具 NPC 分流 + Water-Filling 防单格爆满（`npcManager.js`）**：
     - **同步改造 `_extractWalkRoutes()`（`npcManager.js:620-640`）**：将供约 280 名情侣/小队/老师/留学生/学生使用的 `walkRoutes` 优先按 `footway/pedestrian/path/steps` 提取，保留独立 `bikeRoutes`（`residential/service/unclassified/tertiary/secondary`）专供 120 名骑行与 25 名汽车 NPC；
     - **防单格超限回退（守护 `round7_8_fix_b2.test.js:138`）**：实测纯 `sidewalkEdges` 仅覆盖 140 个 60m 网格，若硬塞 1,000 名室外 NPC 的 85% 易破 `max 60m cell <= 18`！因此在 `npcManager.js:1285` Water-Filling 补足时优先选 `sidewalkEdges`，一旦某 60m 格人数达到 `cellCap`（如 `<= 10`）即回退至带合法路肩侧偏的 `'road'` 边，同时确保 `occupied 60m cells >= 80` 且 `max 60m cell <= 18`；
     - **骑行 NPC（自行车/电动车 `_spawnCyclist`）与巡航汽车 NPC（`_spawnCarDriver`）**：继续专走机动车道/非机动车道，不受人行道过滤影响；
     - 同步核查 `tests/unit/round8.test.js`、`tests/unit/round7_8_fix_b2.test.js` 与 `tests/unit/npcSchedule.test.js`（空路网 `{ features: [] }` 兜底正常）。
- **验收**：全校主干机动车道（问远路、修远大道、南门中轴、1951 门前等）普通步行 NPC 占用显著减少，绝大部分行人在人行道/步道/广场行走，骑行与汽车 NPC 正常行驶在马路上，无穿墙/卡死。

---

### T03c · 修复公路学院门口（及朝晖园 12 号公寓）运动服 NPC 抱团聚堆
- **对应配图**：![图13-新增08-公路学院门口运动服NPC抱团聚堆](./微调修复与优化/图13-新增08-公路学院门口运动服NPC抱团聚堆.jpg)
- **改动文件**：`src/entities/npcManager.js`。
- **已查明双料真凶（实测坐实！）**：
  1. `npcManager.js:1117-1119` 中 `sportsCenters` 把「西区体育场」写成了 **`{ cx: -1028, cy: -38, rx: 32, ry: 52, count: 32 }`** —— 实测 **`公路学院` 大楼**位于 `x ∈ [-1075.6, -1018.6], y ∈ [-38.7, 25.2]`，`(-1028, -38)` 正好落进公路学院大楼内部！导致 32 名红黄蓝运动服 `athlete` NPC 出生时被 `findNearestSafeGround` 集体推到公路学院门口草坪同一处，且后续跑道航点全在楼内，全部挤成图13 的圆球死循环抱团！
  2. 连带查明同处「东区运动场」也被错写成 **`{ cx: 560, cy: 195, rx: 28, ry: 48, count: 24 }`** —— 正落进 **`朝晖园 12 号公寓`**（`x ∈ [468.7, 588.6], y ∈ [182.0, 212.5]`）内，造成另外 24 名跑步 NPC 异常聚堆！
- **精确执行步骤（经 `geo*.bin.gz` 红色塑胶跑道解码实测校准）**：
  1. **修正 `npcManager.js` 两大真实体育场标准跑道坐标、多道错峰与真实符号名**：
     - **西区 · 鸿翔体育场 `[555]`**：实测塑胶跑道 `x ∈ [-778.0, -666.1], y ∈ [-204.7, -18.0]`，改为 **`{ cx: -722.0, cy: -111.4, rx: 42, ry: 74, count: 32 }`**；
     - **东区 · 朝晖体育场 `[561]`**：实测塑胶跑道 `x ∈ [679.8, 779.2], y ∈ [168.0, 345.3]`，改为 **`{ cx: 729.5, cy: 256.7, rx: 38, ry: 72, count: 24 }`**（经实测两椭圆 0 撞 3D BVH，叠加非 athlete 后各 60m 格最多仅 8 人，远低于 `<= 18` 契约）；
     - **【P1 防 32 人双双叠生】** 原代码 `oval` 仅 16 点却放 32 名 athlete 导致每 2 人同坐标叠生互推！改为按 **`sp.count` 独立生成出生点并分 3 条同心跑道**（`lane ∈ {-1, 0, 1}`, 半径偏移 `lane * 2.2m`），均匀错峰慢跑；
     - **【P1 修正真实符号名与搜边半径】** 同步更新 **`npcManager.js:352` `zoneAnchors.sports`**（设在两大体育场外围真实道路入口旁，或将 `L376` `sports` 搜索半径由 `75m` 放宽至 **`130m`**，因实测 `findNearestEdge(-722,-111,75)` 返回 `null` 会导致作息派人失效！），以及 **`npcManager.js:126` `classifyDialogueTopic(x, y)`** 改为精确匹配鸿翔体育场 `Math.hypot(x + 722, y + 111.4) < 95`、朝晖体育场 `Math.hypot(x - 729.5, y - 256.7) < 95` 与乾健体育馆 `x < -960 && y < -90 && y > -210`（不再把公路学院南沿错划为 `sports`！）。
  2. **通用防抱团安全阀（根治全校任何潜在聚堆）**：
     - 为跑道 `oval` 航点在生成时增加安全校验：剔除任何撞入建筑/看台/水域的异常点；
     - 在 `NpcManager` 出生与 `stepOutdoorNpcMove` 中增加聚堆检测：若某步行/跑步 NPC 周围 `2.5m` 内同向聚集 `>= 5` 名 NPC 且自身连续停滞 `> 2.5s`，对其施加带随机切向角的速度扰动与安全分散步进，彻底杜绝任何地点出现图13 式“人形肉球”。
- **验收**：巡视公路学院门前草坪与朝晖园 12 号公寓周边，0 运动服 NPC 抱团聚堆；前往鸿翔体育场与朝晖体育场，56 名运动服同学沿真实红色塑胶跑道均匀分散慢跑热身。

---

### T04 · 修复 23 号宿舍楼缺失 `1F` 按钮 & 东侧玻璃大门误进 `2F` 宿舍
- **对应配图**：
  
  - ![图08-新增01-23号宿舍楼右下角缺失1F按钮](./微调修复与优化/图08-新增01-23号宿舍楼右下角缺失1F按钮.png)
  - ![图09-新增02-23号楼东侧共享门厅入口误进2F与屋顶空气墙](./微调修复与优化/图09-新增02-23号楼东侧共享门厅入口误进2F与屋顶空气墙.png)
- **改动文件**：`src/world/indoorManager.js`、`src/main.js`、`tests/unit/round9_fix_r2.test.js`。
- **已查明根因**：
  - `meta.data.info.D23A` / `D23B` 的 `rooms` 仅包含 `2F`–`13F`（1F 是双座共享门厅 `[209]`，无居住单元），而 `indoorManager.js:645` 仅对 `isDorm21` 手动补了 `byLevel.set(1, ...)`，漏掉了 `D23A` / `D23B`！
  - 结果 `getBuildingFloors('D23A'|'D23B')` 返回 `[2F..13F]`、`defaultIndex = 0`（`2F`, `z = 4.60`）；从东侧大门步入后 `checkAutoEnter` 调用 `enterBuilding(..., { transition: true, door: enterDoor })`（`seamlessInPlace: false`），直接把玩家传进 `2F` 宿舍且右下角按钮没有 `1F`。
- **精确执行步骤**：
  1. **【P0 防覆写】** 在 `src/world/indoorManager.js` `getBuildingFloors()` 的 `access.kind === 'rooms'` 分支中，将 `const isDorm23 = siteId === 'D23A' || siteId === 'D23B';` 注入逻辑**放在 `extraStops` 循环（`L658-674`）之后**（参考 `WX3` 在 `L677` 的写法！因 `meta.json.gz` 中 `D23B` 自带一条 `level: 1` 的楼内 stop `(565.81, 368.80, z=0.45)`，若写在 `extraStops` 之前会被当场覆写）：
     ```js
     if (isDorm23) {
       byLevel.set(1, {
         level: 1,
         label: '1F',
         name: siteId === 'D23A' ? '北门 23 号公寓 A 座 · 1F 共享门厅' : '北门 23 号公寓 B 座 · 1F 共享门厅',
         x: 588.5,
         y: siteId === 'D23A' ? 348.5 : 353.3,
         z: 0.31,
         yaw: -Math.PI / 2,
         walkPolygon: FLOOR_1F_POLYGONS[siteId] ?? site.polygon,
         walkInset: 0.35,
         isHall: true,
       });
     }
     ```
  2. `indoorManager.js:253-264` 东侧大门已含 `entryLevel: 1`；在 `src/main.js:2942` 命中 `checkAutoEnter` 时，对 `D23A`/`D23B` 共享门厅大门优先采用 `seamlessInPlace: true`（落于 `1F` 门厅 `z = 0.31` 紧贴门内），确保从图09 东侧玻璃门走入后原地无缝留在 **1F 共享大厅**，右下角楼层列表完整显示 **`1F`–`13F`** 且高亮 `1F`。
  3. **【P0 共享门厅跨座防闪退】** 因 `D23A`/`D23B` 共享东门（`(591.85, 350.9)` 总是先命中 `D23A`），当玩家在 `D23A` 1F 共享门厅内向北步入 B 座（越过 `y = 366.625`）或从 `D23B` 1F 向南步入 A 座（越过 `y = 335.365`）时，在 `main.js` 触发 `exitIndoor` 前检测是否进入相邻另一座 `D23B`/`D23A` 的 `FLOOR_1F_POLYGONS`，若命中则**原地无缝切换 `app.indoor` 归属楼座**而不闪退回室外第三人称。
- **验收**：从图09 东侧玻璃大门走进 23 号楼，保持在 1F 共享门厅 (`z ≈ 0.31`)，右下角清晰显示 `1F` 至 `13F` 按钮且 `1F` 为当前激活态，可自由切换各层及走楼梯上楼。

---

### T05 · 根治 23 号楼矮层门厅 `[209]` 屋顶空气墙 & 23 号楼附近飞行落地跨端瞬移
- **对应配图**：![图09-新增02-23号楼东侧共享门厅入口误进2F与屋顶空气墙](./微调修复与优化/图09-新增02-23号楼东侧共享门厅入口误进2F与屋顶空气墙.png)
- **改动文件**：`src/physics/collision.js`、`src/physics/movement.js`、`src/physics/bvhCollider.js`、`src/world/indoorManager.js`、`src/main.js`。
- **已查明五重根因（双 Agent 补全 2 条 P0 隐藏主干根因！）**：
  1. **巨型 71m×71m 粗糙 2D 建筑多边形作祟**：GeoJSON 中存在未拆分多边形 `23号宿舍楼`（OSM `id = 255697337`，`x ∈ [532.66, 604.03], y ∈ [314.78, 385.90]`），把 23A、23B、中庭和 `[209]` 全包死。
  2. **【P0 飞行落地跨端瞬移真正头号元凶】`movement.js:308-320` ID 类型失配**：室外飞行落地且 `state.z < 2.0` 时执行 `const hitBld = collision.containsBuilding(state.x, state.y); const isOpen = hitBld && options.enterableIds?.has?.(hitBld.id);`——但 `collision.js:1098` 存的是**数字 OSM ID**（如 `255697337`），而 `ENTERABLE_ID_SET` 存的是**字符串站点 ID**（`'D23A'`/`'LIB'` 等），导致 **`isOpen` 在全校 60+ 栋开放建筑上恒为 `false`**！落地瞬间直接调用 `findNearestSafeGround` 把玩家跨端甩飞出楼外！
  3. **【P0 屋顶空气墙真正头号元凶】`movement.js:409-415` 室外高处防掉回拉**：室外贴地步行存在 `if (state.onGround && !input.jumpPressed && state.z > 1.25 && groundZ < state.z - 0.95)` 直接把玩家回拉至 `(prevX, prevY)` 并清零速度——即使删光 `[209]` 女儿墙，在屋顶走近边缘照样撞空气墙！
  4. **`[209]` 屋面未全量进 `floorBvh` + 屋顶女儿墙入 `wallBvh`**：`[209]`（`g: 'wall'`）不匹配 `/屋面|屋顶|屋冠/` 正则，导致 `useFullLodForRoof`（`L194`）和 `isRoofSurface`（`L370`）双漏，且 `z ∈ [4.95, 5.86]` 女儿墙进入 `wallBvh`。
  5. **飞行落地同帧无门洞防抖 + 门厅屋顶误吸进楼**：`flightExited` 同帧 `doorCooldown === 0` 触发 `checkAutoEnter`，且落在 `[209]` 屋顶（`z ≈ 5.0m`）容易被误吸进楼。
- **精确执行步骤**：
  1. **`collision.js:1098` 移除粗糙 `23号宿舍楼` + 映射 `siteId`（守住 `>= 115` 建筑单测红线）**：
     - 在 `createCollisionWorldFromMeta()` 遍历 `features` 时，显式跳过 `feature.id === 255697337`（`23号宿舍楼` 71m×71m 粗糙轮廓；实测跳过后 `buildings.length` 从 `116` 变为 `115`，正好守住 `tests/unit/collision.test.js:102` 的 `>= 115` 断言，**严禁再多删其他建筑**）；
     - 同时根据 `meta.data.info` 中各站点的 `osmid` 将对应开放站点 ID 挂到 `collider.siteId`（例如 `siteId: 'LIB'`），或在 `movement.js:310` 中同时比对 `options.enterableIds?.has?.(hitBld.id) || options.enterableIds?.has?.(hitBld.siteId)`（保留 `tests/unit/round2_physics.test.js:222` `P2-15` 封闭非开放建筑推出单测全绿），彻底根治全校开放建筑低空落地误瞬移！（注：`collision.js:559` 原本已有 `footZ >= 3.0` 的 `skip2dBuildings`，无需重复追加。）
  2. **`movement.js:409-415` 解除屋顶边缘回拉空气墙**：
     - 放开室外屋顶走落：当玩家站在高处屋顶/平台边缘（如 `state.z >= 3.8` 或处于 `[209]` 屋顶区域）走向边界导致 `groundZ < state.z - 0.95` 时，**不再回拉至 `(prevX, prevY)` 形成空气墙**，而是允许自然走出边界转入重力下落（滞空满 `AUTO_FLIGHT_AIR_TIME` 自动起飞），仅对低矮台阶/护栏（`1.25 < state.z < 3.8`）保留防误坠保护。
  3. **`bvhCollider.js:194, 370, 383` 两处联动放通 `[209]` 矮层门厅屋顶**：
     - 将 `isDorm23Lobby = spec.name === '23号公寓 · 双座共享门厅与入口'` 同时纳入 `useFullLodForRoof`（`L194`）和 `isRoofSurface`（`L370`，用 `Math.abs(nzn)` 收录可能法线反转的屋面），确保屋顶全量 LOD 进 `floorBvh` 零漏洞；
     - 在 `wallOut.push`（`L383`）前过滤 `isDorm23Lobby && mz >= 4.65` 的屋顶女儿墙/檐口不进入 `wallBvh`（`1F` 高度 `z < 4.5` 的正常玻璃幕墙与实墙完整保留碰撞）。
  4. **`indoorManager.js` & `main.js` 封死落地瞬移链路（保护高挑空中庭不误伤！）**：
     - 在 `indoorManager.js:500-523` `findEnterableSiteContaining(x, y, z)` 中：
       - 精准豁免 `D23A`/`D23B` 共享门厅屋顶：若 `x ∈ [579.4, 597.6], y ∈ [334.8, 367.0]` 且 `pz >= 3.5`，直接返回 `null`；
       - 通用露天屋顶判定**严禁用短距检测**（避免把 `LIB` 2F、`WX2` 天光中庭、`GYM` 挑空区误判为露天屋顶！）：必须仅当 `pz >= maxFloorZ + 1.5` 或向上长距 `25m` 射线 `bvh` + `floorBvh` 均无命中时才判定为露天屋顶并返回 `null`；
     - 在 `src/main.js` 检测到 `app.player.flightExited` 时，设置 **`doorCooldown = Math.max(doorCooldown, 0.9)`**，并严查全部 `exitFlightState` 调用点绝不改写 `(app.player.x, app.player.y)`。
- **验收**：
  - [ ] 登上图09 所示 23 号楼矮层共享门厅屋顶，向东/南/北/西自由走到边缘并越过边界，0 空气墙、0 漏洞。
  - [ ] 在 23A、23B 及门厅之间多次跨端飞行并落地（庭院、屋顶、南北两侧、门前广场），100% 原地平稳落地，**0 瞬移**。

---

### T05b · 修复修远湖景观桥 `[586]` 两侧空气墙 & 全校 5 大系统性空气墙彻底根治
- **对应配图**：![图15-新增10-修远湖景观桥两侧2D水域空气墙](./微调修复与优化/图15-新增10-修远湖景观桥两侧2D水域空气墙.png)
- **改动文件**：`src/physics/bvhCollider.js`、`src/physics/collision.js`、`src/entities/campusLifeManager.js`。
- **全校空气墙普查实测结论（已用真实 `CampusBvhCollider + CollisionWorld` 跑完全校 3 大湖泊、116 栋建筑与全部步道！）**：
  1. **系统性根因 1（本次主凶 · 2D 水域硬门槛 `footZ < 0.55` 盲杀全校亲水桥与亲水台阶）**：
     - 实测 `[586] 修远湖 · 景观桥 1208298164` 3D `bvhPush` 全程为 **`0.00`**，但南北两端桥头坡面高度为 `z = 0.24 → 0.35 → 0.47m`，正好压在修远湖 2D 水域多边形上且 `< 0.55m`，被 `collision.js:509` 推出的 2D 水域空气墙死死拦住（南端 `colPush = 1.30m`、北端 `colPush = 0.75m`）！
     - 全校 2m 网格普查顺藤摸瓜揪出**另外 15 处同源空气墙**，包括整片 **`[595] 修远湖 · 亲水台阶与观景廊`（14 格，`z = 0.50m`）** 及 **明远湖多处亲水石阶（`z = 0.22–0.52m`）**！
  2. **系统性根因 2（2D 粗糙包围框覆盖开放建筑）**：全校 116 栋建筑普查证实，唯独 `23号宿舍楼` (`255697337`) 包死开放双塔与门厅（已由 `T05` 清除），其余 115 栋无同类开放建筑包死问题。
  3. **系统性根因 3（无限高 2D 障碍物 OBB）**：33 款品牌车无限高空气柱（已由 `T12d` 升级为高度感知 3D 阶梯 OBB）。
  4. **系统性根因 4（室外硬编码防掉回拉）**：`movement.js:409` `state.z > 1.25 && groundZ < z - 0.95` 锁死屋顶与 SUV/MPV 车顶边缘（已由 `T05` & `T12d` 统一放通）。
  5. **系统性根因 5（静态装饰/草坡竖坎误入 `wallBvh`）**：全校所有 OSM 步道经真实 `wallBvh` 普查，**阻挡 `> 0.45m` 的步道数为 `0`**；`[579]` 试验场 934 个草坡竖坎与 `[209]` 屋顶女儿墙已分别由 `T11` 与 `T05` 精确清除。
- **精确执行方案（治本零硬编码，全校永久免疫水域桥头空气墙且绝不“水上漂”！）**：
  1. **`bvhCollider.js` 净化湖泊水面/莲叶不混入 `floorBvh`（【P0 防“水上漂”关键前置】）**：
     - 实测 `[592] 明远湖 · 绿岸、水面与莲叶`、`[593] 修远湖 · 绿岸、水面与莲叶`、`[594] 东侧园林水面 · 绿岸、水面与莲叶` 因属 `g = 'park'` 把湖面与莲叶（`z <= 0.19m`）也写进了 `floorBvh`；
     - 在 `bvhCollider.js` 收录 `floorOut` 时，对名含 `绿岸、水面与莲叶` 的 3 个湖泊 spec **跳过 `mz <= 0.20` 的水面、浅水莲叶与泥岸三角面**（保留真石阶与亲水平台），确保开阔湖面在 `floorBvh` 中严格返回 `null`，而所有真实硬质桥梁/亲水台阶/折廊（`[586]`、`[595]`、`[585]`、`[587]`、`[542]`）完整保留精确 `floorZ`！
  2. **`collision.js:509` 用真实 3D 硬质桥面动态取代死阈值 `footZ >= 0.55`**：
     - 在 `resolvePoint()` 处理 `collider.type === 'water'` 时，除原有 `footZ >= 0.55` 外，当 `this.bvh?.floorReady` 时动态检测目标点 `(x, y)` 是否存在高于水面的真实 3D 硬质行走面：
       ```js
       const dryDeckZ = this.bvh.sampleWalkableFloor(x, y, Math.max(footZ, 0.05), { maxStepUp: 0.75, maxStepDown: 0.45 });
       if (Number.isFinite(dryDeckZ) && dryDeckZ >= 0.18) continue;
       ```
     - 效果：全校任何跨水桥梁引桥（修远湖景观桥 `0.24–1.09m`）、亲水台阶（`0.50m`）、明远湖折廊与临水栈道 **100% 丝滑上下通行、0 空气墙**；同时开阔湖面 `dryDeckZ === null`，步行严密拦截、起跳落水正常触发游泳！
  3. **`campusLifeManager.js` `findPoolContaining()` 防桥头/亲水台误触发游泳**：
     - 当玩家位于室外且 `this.elevation?.floorBvh?.floorReady` 时，若当前 `(x, y)` 上存在 `dryDeckZ >= 0.18` 且 `pz >= dryDeckZ - 0.12`（即脚踩在真实桥面或亲水台阶上），`findPoolContaining` 直接返回 `null`，杜绝在修远湖桥两端或亲水台阶上走着走着突然切换成游泳动画！
- **验收**：
  - [ ] 从南北两端自由步行/跑步/骑车往返穿越图15「修远湖 · 景观桥 `[586]`」，全程 `z = 0.24 ↔ 1.09m` 丝滑无阻、0 空气墙、0 误触发游泳；
  - [ ] 步入修远湖亲水台阶 `[595]` 与明远湖折廊/亲水岸沿，全部顺畅可达；
  - [ ] 走到三座湖泊的真水面岸边仍正常受水域阻挡（起跳落入湖中正常开始自由泳），绝不出现“水上行走”。
- **Stage 1 门禁**：完成第 0.1 节的构建、单测及三个本地入口验收后进入 Stage 2。

---

# Stage 2 · 3D 校园场景精细修复、清障、瑞幸门店与 75 周年校庆地标

### T06 · 清除鸿渐园 21 号楼「一站式学生社区」入口阻路树木与草丛并还原同色空地
- **对应配图**：![图11-新增06-鸿渐园21号楼一站式社区入口树木草丛圈选](./微调修复与优化/图11-新增06-鸿渐园21号楼一站式社区入口树木草丛圈选.png)
- **改动文件**：`src/world/campusRenderer.js`、`src/world/campusAdditions.js`、`src/physics/collision.js`。
- **实测精确坐标**（以图11 实拍为准：左上小地图为 `配电间 (-1080.5, 139.6)` 向西望向 `[984] 鸿渐园 · 蓝字校训与入口栏板 (-1125.1, 106.0)` 与 5 块蓝白宣传展板之间的入口通道，红圈范围 **`x ∈ [-1118.0, -1096.0], y ∈ [84.0, 138.0]`**）：
- **精确执行步骤**：
  1. **剔除红圈内全部阻路树木（严格限定 `spec.g === 'leaves'`，绝不误伤路灯/长凳/回收箱/单车！）**：
     - 实测树干与树冠均内置于 `[602..606]`（`spec.g === 'leaves'`，`meta.woodland` 在该框为 `0`），同时红圈内还包含 3 盏庭院灯 (`[712]`)、4 盏挑臂灯 (`[722]`)、1 张长凳 (`[713]`)、1 个回收箱 (`[723]`) 与 4 辆单车/电驴；
     - 在 `campusRenderer.js:1598` 实例化过滤中，**严格限定 `spec.g === 'leaves'`** 且落在 **`x ∈ [-1118.0, -1096.0], y ∈ [84.0, 138.0]`** 内的 12 棵树木实例（`[602] ti=329,330`、`[603] ti=300..303`、`[604] ti=345`、`[605] ti=436,688`、`[606] ti=437..440`）直接 `continue` 跳过渲染、树冠卡与 `tree-*` 碰撞，不会遗留悬空树干或隐形树桩。
  2. **清除红圈内绿化草带/花坛并还原同色硬质空地地面**：
     - **实测纠偏**：`[600]` 在红圈内为 **`0` 面**，实际地面/绿化带位于 **`[598]`、`[599]`、`[1233]`、`[584]`**！动工前用 Node 脚本排查上述 4 个 spec 在 `x ∈ [-1118, -1096], y ∈ [84, 138]` 内的绿草坪/路缘矮绿化带三角面，通过退化裁剪清除或在 `campusAdditions.js` 以精确高度齐平、与周围深灰石板完全同色同暗度的实心硬质铺装无缝盖平（开启 `polygonOffset` 零闪烁）；
     - **【严禁整块删草】** GeoJSON 草坪 `1200833722` 横跨 `x ∈ [-1100.5, -941.4]`（159m 宽），**绝不可整块删除**，只能在 `collision.js:265` `isInGrass()` 中对该坐标盒做局部豁免。
     - 保留红圈内/外原有路灯、长凳、单车停放区与后方 5 块蓝白宣传展板及「一站式学生社区」蓝字招牌不受损。
- **验收**：站在图11 相同位置望向鸿渐园 21 号楼一站式学生社区，红圈内成排大树与绿色草带彻底消失，视野豁然开朗，地面铺装色彩与周围广场道路浑然一致，步行/骑车/开车可直通驶入社区入口无任何树干/草丛阻挡。

---

### T07 · 清理修远/树蕙园入口白盖板 & 统一树蕙园楼梯与立面封槽横条色调
- **对应配图**：
  - ![图01-需求04-修远三区共享大厅入口白盖板](./微调修复与优化/图01-需求04-修远三区共享大厅入口白盖板.png)
  - ![图02-需求04-树蕙园西侧楼梯入口白盖板与白色楼梯](./微调修复与优化/图02-需求04-树蕙园西侧楼梯入口白盖板与白色楼梯.png)
  - ![图03-需求04-树蕙园立面补实白条与白色楼梯色差](./微调修复与优化/图03-需求04-树蕙园立面补实白条与白色楼梯色差.png)
- **改动文件**：`src/world/campusAdditions.js`。
- **精确执行步骤**：
  1. **修远三区（`WX3`）1F 共享大厅（图01）**：实测原生 `[57]` 在 `z = 0.31` 已有完整地板，直接删除 `buildWX3SharedLobby()`（实际位于 **`campusAdditions.js:1275-1352`**）中多余的 `floor` 白色薄板（`0xebe6dc`, `z=0.33, h=0.05` → 顶 `0.355`），并**同步下调长椅（`L1299`）、导览牌立柱（`L1324`）、绿植花盆（`L1343`）的 Z 坐标 `4cm` 使底部严格贴齐 `z = 0.31`**（防悬空）。
  2. **树蕙园 2F & 3F 西侧入口补洞板（图02，严禁留洞、严禁删 BVH！）**：实测 `[283]`/`[300]` 在 `x ∈ [474.7, 478.5], y ∈ [52.0, 58.7]` 下方是拆除老楼梯后留下的 `3.8m × 6.7m` 镂空洞口。保留 `f1Patch2F`、`f1Patch3F` 及其 `buildCanteen2FBvhTriangles()` `pushFloorRect`（守护 `tests/unit/round7_8_fix_b1.test.js:317-318` 断言），将 `hallFloorMat` 由高亮 `0xd1ccc0` 改为**与周围原版树蕙园室内深灰地板实景明度完全一致的哑光暗灰材质**（`color: 0x5c6165`, `roughness: 0.90`, `metalness: 0.02`, 开启 `polygonOffset`），顶面严格齐平 `4.63m` / `8.95m`，彻底消除“白盖板”色差。
  3. **树蕙园立面封槽横条 + 西侧外部楼梯统一建筑色调（图02 & 图03，严禁改 `.name`！）**：
     - 将 `f1UpperSlot1` / `f1UpperSlot2`（`campusAdditions.js:687-693`）的 `fasciaMat` 由亮米白 `0xcfc9bd` 改为与周围原生墙体实景一致的**深炭灰哑光材质**（`color: 0x3a3e3d`, `roughness: 0.90`, `metalness: 0.02`），**完整保留 `.name = '树蕙园 · 上半部下槽封实墙'` 与 `'树蕙园 · 上半部上槽封实墙'`**（守护 `tests/unit/round9_fix_r2.test.js:172-173` 断言），彻底消除图03「树蕙园」金字上下两道亮灰白横条；
     - 将整座树蕙园西南外部 1F–2F–2.5F–3F 楼梯的 `stoneMat`、`concreteMat`、`treadTrimMat`、`silverRailMat` 统一改为树蕙园建筑主体深灰青/炭灰色系（承重柱/侧梁 `0x3a4042`、踏步与平台步行面 `0x555b5d`、防滑前沿 `0x2d3336`、护栏 `0x465056`）。
- **验收**：对照图01/图02/图03，修远三区无白盖板、树蕙园 2F/3F 入口地板色泽无缝融为一体不踩空、树蕙园立面金字上下白条与白色楼梯色差彻底消失。

---

### T08 · 精准清除 7-11 便利店楼梯处 2 根残留灯管（保留店内 2 根）
- **对应配图**：![图04-需求05-711便利店楼梯处残留灯管标注](./微调修复与优化/图04-需求05-711便利店楼梯处残留灯管标注.png)
- **改动文件**：`src/world/campusRenderer.js`（`~L1210` `[511] 一九五一 5 号楼 · 首层室内` 原地退化裁剪）。
- **已验证 100% 精确数学判别式**：
  - `[511]` 内 4 根平行荧光灯管位于 `lz ∈ [3.92, 4.18]`（发光面 `rgb(255,247,238)` + 灯座 `rgb(240,237,228)`），沿垂直方向投影 `perp = 0.9129 * lx - 0.4082 * ly`（其中 `lx = mx + c0[0], ly = my + c0[1], lz = mz + c0[2]`）：
    - 店内灯管 1：`perp ∈ [-2.37, -2.19]`（24 tris）→ **保留**；
    - 店内灯管 2：`perp ∈ [-0.04, +0.14]`（24 tris）→ **保留**；
    - 楼梯灯管 3：`perp ∈ [+2.29, +2.47]`（24 tris）→ **删除**；
    - 楼梯灯管 4：`perp ∈ [+4.62, +4.80]`（24 tris）→ **删除**。
- **精确执行代码规则**：在 `[511]` 退化剔除循环中增加：
  ```js
  const isTube = (r === 255 && g === 247 && b === 238) || (r === 240 && g === 237 && b === 228);
  const perp = 0.9129 * lx - 0.4082 * ly;
  if (isTube && lz >= 3.90 && lz <= 4.22 && perp >= 1.5) {
    out[i + 1] = out[i];
    out[i + 2] = out[i];
    removed++;
    continue;
  }
  ```
- **验收**：解码单测验证 `[511]` 退化后非退化面中 `perp >= 1.5` 灯管三角面数为 `0`（注：其中灯管 3 的 `24 tris` 与 `L1215` 现有货架裁剪盒重叠，新条件补删灯管 4 的 `24 tris`，退化后的 `ind` 在 `L1671` 自动同步入 `bvhCollider` 无需重复裁剪），`perp < 1.5` 店内 2 根灯管 `48 tris` 完整保留；现场俯视楼梯 0 残留灯管。

---

### T08b · 摘除鸿远教学楼一区（`WH1`）大门内部黑墙，还原与外部一致的通透明亮玻璃大门
- **对应配图**：![图14-新增09-鸿远一区大门内部黑墙遮挡](./微调修复与优化/图14-新增09-鸿远一区大门内部黑墙遮挡.png)
- **改动文件**：`src/world/campusRenderer.js`（**无需改动 `campusAdditions.js:1191` 外门位置**）。
- **已查明根因（解码 `[66] WH1 · 外墙与屋面` 精确命中）**：
  - 实测解码 `[66]` 发现：**原版 `[66]` 在 `y ∈ [-76.86, -74.47]` 本身就建有完整的外凸透明玻璃门厅**（含 `z = 3.83` 雨棚、透明前沿门扇与左右玻璃侧壁），且 `campusAdditions.js:1191` 在 `y = -75.5` 叠建了双面玻璃门；
  - 真正堵死室内视线的仅为 `y ∈ [-77.04, -76.70]` 内门洞处（`x ∈ [-507.39, -500.96], z ∈ [0.32, 3.83]`）的 **10 个 `cuts[0]` 大三角面**：
    - `rgb(81,79,80) m=9`（`y ∈ [-77.04, -76.91]`，`area = 11.29 m² × 4 tris`，室内侧 `ny = -1` 呈现为图14 整面死黑墙）；
    - `rgb(71,83,98) m=7`（`y ∈ [-76.85, -76.83]`，`area = 11.17 m² × 2 tris` 朝外封板）；
    - `rgb(153,155,153) m=9`（`y ∈ [-76.82, -76.70], z ∈ [0.32, 0.70]`，`4 tris` 门洞底踢脚挡板）。
- **精确执行步骤**：
  1. **原地退化摘除 `WH1 [66]` 门洞 10 个黑墙三角面（`campusRenderer.js ~L1250`，位于 `extractWindowIndices` 与 BVH 之前）**：
     - 针对 `spec.name === 'WH1 · 外墙与屋面'`，在退化裁剪阶段剔除位于 **`x ∈ [-507.45, -500.90]`、`y ∈ [-77.08, -76.68]`、`z ∈ [0.30, 3.85]`** 内、命中上述暗黑封门背板（`rgb(81,79,80) m=9`、`rgb(71,83,98) m=7` 及底部挡脚板 `rgb(153,155,153) m=9 && z <= 0.72`）的 10 个三角面（实测该盒零误伤左右柱边与窗框；`m=7`/`m=9` 不进 `panes`，退化后自动同步进 `bvhCollider` 且不破坏 `spec.cuts`！）；
     - 经实测 `WH1` 南门（`y ≈ -127`）为高窗外墙、`WH2` 主门无同类黑背板，均无需误裁。
  2. **【P0 严禁移动 `campusAdditions.js:1191` 外门到 `y = -77.0`】**：
     - `campusAdditions.js:1191` 的玻璃门自带 `z = 3.85` 白色雨棚，若往里移至 `y = -77.0` 会与原版门厅 `z = 3.83` 顶板与门楣严重穿插 Z-fighting！
     - 摘除那 10 个黑背板后，保持原版外凸透明玻璃门厅与 `y = -75.5` 双面玻璃门原位不动，从鸿远一区 1F 共享研讨区室内望出去即可直接透过敞通门洞与双面玻璃门清晰看见室外广场与停放车辆，实现内外完全一致！
- **验收**：进入鸿远教学楼一区 1F 共享研讨区面向北大门（图14 视角），黑色实心墙彻底消失，呈现与外部完全一致的通透明亮玻璃大门，可清晰看见门外广场与车辆，进出穿行零空气墙阻挡。

---

### T09 · 1951 商业街 1 号楼空铺位新建 luckin coffee 瑞幸咖啡门店（协调后方肯德基边界）
- **对应配图**：![图07-需求11-1951商业街瑞幸咖啡待放置空铺位与后方肯德基](./微调修复与优化/图07-需求11-1951商业街瑞幸咖啡待放置空铺位与后方肯德基.png)
- **改动文件**：`src/world/campusAdditions.js`、`src/world/campusRenderer.js`、`src/physics/bvhCollider.js`、`src/world/campusIndex.js`、`src/entities/npcManager.js`、`src/entities/npcDialogues.js`。
- **精确执行步骤**：
  1. **动手前 10 秒几何精测**：在 `[466]` 与 `[478]`（基准 `(444.1, 279.92)`, `rot = 0.44`）精确打印图07 空铺位（门楣 4 盏暖黄灯、左邻红牌、右隔玻璃墙见红圆牌绿伞、后方紧邻肯德基 `u ∈ [-18,-12], v ∈ [20,28]`）的四墙局部 `(u, v, z)` 与大门中心，并核实其完整落于 `B1202005649` 的 `site.polygon` 内。
  2. **边界隔离、BVH 双注册与缩退肯德基冗余部分（【P0 室内防穿墙红线】）**：
     - 在瑞幸铺位与后方肯德基交界处砌一道与瑞幸背墙一体的实心不透明隔断墙，封住图07 中右后方直通肯德基的内窗/门洞；
     - **【关键必做】** `collision.constrainInsideBuilding()`（`collision.js:763-880`）与 `IndoorNavGrid`（`npcManager.js:1651`）**根本不查询 `collision.obstacles`（含 `setObbObstacle`），只查询 `bvhCollider`！** 因此必须把瑞幸隔断背墙、两侧框体与点单吧台的三角面通过 `bvhCollider.addRawTriangles()`（在 `beforeBvhBuild` 阶段）同步写入 3D BVH，**同时**注册室外 `setObbObstacle(angle = 0.44)`，才能保证玩家进店（`indoor-roam`）与 1951 室内 NPC 均 0 穿墙穿吧台！
     - 如肯德基家具/红装潢有越界侵占瑞幸铺位的情况，在 `campusRenderer.js` 对 `[478]` 对应局部盒做退化裁剪，保证两店 0 穿模、0 家具重叠、0 区域归属冲突。
  3. **建造真实风格瑞幸咖啡门店（`buildLuckinCoffee` in `campusAdditions.js`）**：
     - **门头招牌（防 Z-up 镜像倒置）**：标准瑞幸蓝（`#0022ab`）发光灯箱 + 使用**独立正立 `PlaneGeometry`** 紧贴灯箱正面承载白色鹿头标识与 `luckin coffee 瑞幸咖啡` 双语贴图（参考 `buildMakerCafe` `L943`，严禁直接贴在旋转 `BoxGeometry` 某面索引导致文字倒置镜像！），支持 `setNight()` 夜间柔光；
     - 室内陈设：白/浅灰现代极简背墙、点单与取餐吧台、双头银黑商用咖啡机、杯架/蓝白纸袋、饮品灯箱菜单（生椰拿铁/橙C美式/酱香拿铁）及 1–2 组靠窗极简高脚凳，保持门内通行宽敞；静态柜体统一冻结 `matrixAutoUpdate = false`。
  4. **布置 2–3 名双态可见瑞幸店员 & 守契约搜索索引**：
     - **【P0 店员防隐身】** 因 `npcManager.setIndoorScene()` 会隐藏全部室外 NPC，瑞幸 2–3 名穿深蓝围裙+棒球帽像素员工必须在室外漫游与进入 `B1202005649` 1F 时**同步保持可见**（例如在室外 NPC 上挂 `keepVisibleInSite: 'B1202005649'` 跳过隐藏，且不阻挡门内步行），按 `F` 触发瑞幸专属台词（不破坏 `PERSONA_TYPES.length === 12`）；
     - **【P0 守 `sites.length === 130` 契约】** 严禁往 `index.sites` 数组追加新站点（`tests/unit/campusIndex.test.js:14,121` 强校验 `sites.length === 130`）！参照肯德基 `J11C` 的方式，将 `瑞幸咖啡 / luckin coffee` 作为 `type: 'shop'`、`buildingKey: 'B1202005649'` 注入 `campusIndex.js` 的 `searchItems` 与 `indoorAccess` stops，大地图搜索可直达定位与进店。
- **验收**：图07 空玻璃铺位完整升级为瑞幸咖啡门店，进出门顺畅、店员可对话、与后方肯德基零冲突、大地图搜「瑞幸/luckin」命中。

---

### T10 · 全校 4 处长安大学 75 周年校庆地标雕塑（图书馆门口必放 1 处）
- **对应配图**：![图10-新增05-长安大学75周年校庆地标实拍参考](./微调修复与优化/图10-新增05-长安大学75周年校庆地标实拍参考.jpg)
- **改动文件**：`src/world/campusAdditions.js`、`src/world/campusIndex.js`（可选加入搜索点位「75周年校庆地标」）。
- **雕塑精细建模规范（忠实还原图10 实拍）**：
  - 封装可复用工厂 `createAnniversary75Mesh(label)`（共享几何与高质量 `CanvasTexture`，支持夜间微自发光 + 地面暖白洗墙补光灯带，绝不每处新建重型点光源）：
    1. **红色长条矩形底座**：宽 `~8.8m`、深 `~1.05m`、高 `0.28m`，朱红色 `#c81e1e` 哑光烤漆；
    2. **左侧高耸米白/香槟金立体数字 `75`**：高 `~3.25m`，厚度 `0.26m`（使用 `ExtrudeGeometry` 或高精造型拼接），`7` 顶部带舒展飘带，`5` 的圆环内嵌长安大学圆形校徽与底部 `1951–2026` 铭牌；
    3. **中右斜切深红渐变展板**：左侧接 `75` 背后、向右下方斜切收窄，正面高清贴图印有白色长安大学校徽 + `长安大学 CHANG'AN UNIVERSITY` + 两行主标语 **`七十五载大道同行`** / **`奋进新程再攀高峰`**（背面同步覆以干净深红饰面+校庆徽标，确保 360° 绕行观赏无黑背无穿帮）；
    4. **右后方立体红色大圆弧拱环**：`TorusGeometry` 半圆拱环（深红 `#b91c1c`，半径 `~1.45m`）从展板后探出，形成图10 最具辨识度的层次剪影；
    5. **最右侧深红斜切铭牌块**：印有两行白色斜体字 **`弦歌不辍`** / **`逐梦前行`**。
  - 每处同步注册精确旋转 OBB 碰撞体（`halfW = 4.45, halfL = 0.62, layer: 'prop'`），防穿模同时不影响周围通行；4 座雕塑复用同一组共享 `CanvasTexture`/材质/`ExtrudeGeometry`/`TorusGeometry`，统一 `dispose()` 时必须用 `Set` 去重释放，纯静态群组冻结 `matrixAutoUpdate = false`；搜索注册仅写入 `searchItems`（**严禁修改 `index.sites.length === 130`**），且每处地标的传送落点均偏移至雕塑**正前方 `4.5m` 外空地并朝向雕塑正面**，确保大地图搜「75周年 / 校庆」一键传送即可直接打卡拍照不穿进底座。
- **全校 4 处已通过全量树表/车行道/单车集群碰撞脚本精确校准的黄金选址（0 撞树、0 占路、0 压单车集群！）**：
  1. **【必选】逸夫图书馆南广场门口**：**`(-1.0, 61.5)`，`angle = 0`**（面向南广场与出生点；实测 `grass=0`, `minTreeD=9.9m`, `minRoadD=15.1m`, `minBikeD=43.8m`，位于图书馆大台阶正面南侧开阔硬地，完美避开东侧 `x >= 16.5` 绿篱与棕榈树）；
  2. **公路学院门前大草坪路边（图10 实景原址！）**：**`(-994.0, -23.0)`，`angle = Math.PI / 2`**（面向东侧道路；实测 `minTreeD=12.4m`, `minRoadD=18.0m`, `minBikeD=74.3m`，复现图10 左侧公路学院大楼 + 背后公寓楼的真实校园草坪风貌）；
  3. **南校门内迎宾广场（硬化区）**：**`(5.5, -220.5)`，`angle = 0`**（面向南门入校人流；实测 `grass=0`, `minTreeD=12.0m`, `minRoadD=10.4m`, `minBikeD=11.9m`，彻底规避原坐标撞银杏树问题）；
  4. **1951 商业街南口硬地广场（东北片区）**：**`(395.0, 282.0)`，`angle = 0.44`**（与 1951 街区朝向一致；实测 `grass=0`, `minTreeD=12.0m`, `minRoadD=12.3m`, `minBikeD=30.4m`，覆盖校园中/西/南/东北 4 大核心片区）。
- **验收**：全校精准落地 4 座 75 周年校庆地标（图书馆门口必有 1 座），文字清晰正立不镜像，昼夜观赏质感佳，OBB 碰撞准确，无撞树、无堵路。

---

### T10b · 全面修复图书馆门口及全校花坛/草丛浇水点位偏移（彻底告别对石板空地浇水）
- **对应配图**：![图12-新增07-图书馆门口草丛浇水点偏离实况](./微调修复与优化/图12-新增07-图书馆门口草丛浇水点偏离实况.png)
- **改动文件**：`src/world/campusRenderer.js`、`src/entities/campusLifeManager.js`。
- **已查明根因（实测 27/32 兜底点全在空地！）**：
  1. `campusRenderer.js:1675` 仅收集了 `spec.g === 'flower'`（即 `[620]/[621]` 全挤在南校门 `y ≈ -253.7` 的 66 处花坛，经 `12m` 去重后全校实际仅产出 **1 个**真实锚点！），完全遗漏了全校 **`2,200+` 处真实绿植/花坛/灌木**（图书馆花境郁金香 `[966..967]`、黄杨球/金叶女贞/红叶小檗 `[959..961]`、林下麦冬 `[962]`、小叶绿篱 `[963]/[968]`、修剪灌丛 `[613]`、西院绿篱 `[1089..1094]`、采芹苑绿篱 `[1230..1242]`）！
  2. 于是 `campusLifeManager.js:35-44` 用 32 个手拍脑门坐标 `FALLBACK_PLANT_SPOTS` 凑数，经脚本全量核查其中 **`27 / 32` 根本不在任何草坪或绿植上**——如图书馆门口 `[-12, 34]` 距最近真实绿植 **`23.4m`**、`[10, 34]` 距最近绿植 **`19.0m`**、`[26, 52]` 距灌木 **`4.3m`**，这正是图12 站在灰砖空地对着空气浇「步道绿植花坛」的根源！
- **精确执行步骤**：
  1. **真实全校绿植锚点采集（`campusRenderer.js:1675`，【P0 严防 `[969]` 巨型合批注入 `(0,0,0)` 假点！】）**：
     - **【P0 三条硬过滤】** 必须同时满足 **`transforms[ti]?.length >= 3`**（严禁收录 `[969] 中心广场 · 小叶绿篱侧面` 这种 `t=[[]]` 退化为 `(0,0,0)` 的合批大网格！）、**`(spec.r ?? 0) <= 12`**（排除巨型围边资产）且 **`pz <= 2.0`**（排除屋顶绿植），并跳过水域内莲丛/蒲草/鸢尾 `[970..973]`；
     - 满足硬过滤后收录：
       - `spec.g === 'flower'`（南门花坛简形，高优先 `priority = 2`）；
       - `spec.g === 'yard'` 中名含 `郁金香|黄杨球|金叶女贞|红叶小檗|小叶绿篱|麦冬|彩叶花边|沿阶草|疏剪绿篱` 的陆生绿植实例（高优先 `priority = 2`）；
       - `spec.g === 'leaves'` 中名含 `修剪灌丛`（`[613]`）与 `spec.g === 'park'` 中名含 `绿篱叶簇`（`[1230..1242]`）的灌木实例（常规优先 `priority = 1`）；
     - 每条记录携带 `{ x: px, y: py, z: pz, priority, name: friendlyPlantLabel(spec.name) }`。
  2. **彻底废除空地假坐标 + 40–50m 空间网格轮询抽样（`campusLifeManager.js`）**：
     - 当 `rawFlowers` 非空（真实运行态）时，**完全不使用 `FALLBACK_PLANT_SPOTS`**，先滤除 `containsBuilding(x, y) || containsWater(x, y)`（实测可精准剔除 135 处建筑内绿植）；
     - **【P1 防图书馆门口被靠前大 Spec 挤掉】** 严禁线性遍历截断！改为按 **`45m × 45m` 空间网格分桶**（桶内按 `priority` 降序：`yard` 郁金香/黄杨球/金叶女贞优先于 `[613]` 灌丛），多轮轮询每格取 1 个、最小间距 `10m` 补足至 **`120` 处**，保证逸夫图书馆门口花境、教学楼、宿舍区、四大食堂、南门与 1951 均匀覆盖且 **100% 钉在真实绿植上**；
     - 仅当 `rawFlowers` 为空（纯离线轻量单测无渲染器）时，才启用经实测校验落在真实绿植坐标上的精选测试兜底列表（替换原 27 个假坐标！）。
  3. **浇水贴花防埋入灌木 + 水珠按真实距离精准落地**：
     - `findNearestWaterSpot` 保持交互半径 `2.65m`（`round9_fix_r2.test.js:90` 已确认玩家步行跳过 `layer='bush'` 不会够不到）；
     - **【P1 防贴花埋在实心灌木球内 & 水珠落半路空砖】** 实测图书馆门口 `[960]/[961]` 灌木球实心半径 `0.83–1.22m`：开启湿润贴花 `polygonOffset` 并将贴花中心沿 **`spot → player` 方向外移 `0.35m`**（精准落于灌木根部可见土壤沿）；同时在 `startWatering()` 中按玩家与绿植真实水平距离 `dist = Math.hypot(spot.x - px, spot.y - py)` 动态计算水珠水平初速 **`vH = clamp((dist - 0.65) / 0.52, 0.9, 3.6)`**，确保 48 颗水珠抛物线精准落进真实绿植，绝不再半路掉在石板空地上！
- **验收**：走到图书馆门口及全校任意教学楼/广场/宿舍旁花坛草丛，空石板地上 0 误触浇水提示；只有贴近真实绿植/郁金香/灌木球时才弹出 `[F] 给xxx浇水`，水珠与湿润贴花精准浇在真实绿植上。
- **Stage 2 门禁**：完成第 0.1 节的构建、单测及三个本地入口验收后进入 Stage 3。

---

# Stage 3 · 核心物理坡道 GTA 飞跃 & 汽车第一人称跟车视角

### T11 · 汽车试验场东西双侧物理坡道 + 分人称飞跃镜头 + 空中无敌（落地智能出障退出）+ 卡死 3s 按 R 复位
- **对应配图**：![图05-需求06-汽车试验场高速环道与阶梯草坡待升级物理坡道](./微调修复与优化/图05-需求06-汽车试验场高速环道与阶梯草坡待升级物理坡道.png)
- **改动文件**：`src/world/elevation.js`、`src/physics/bvhCollider.js`、`src/physics/movement.js`、`src/entities/vehicleManager.js`、`src/entities/shuttleManager.js`、`src/entities/vehicleCatalog.js`、`src/camera/cameraController.js`、`src/main.js`、`src/ui/hud.js`。
- **实测几何依据**：`[579] 汽车试验场 · 双向变坡高速环道`（`g: 'sport'`）覆盖 `x ∈ [-721.6, 407.4], y ∈ [181.6, 432.6], z ∈ [0.07, 6.35]`，包含**东侧弯道坡道（`x ∈ [200, 407.4]`，紧邻 1951 商业街）**与**西侧对称弯道坡道（`x ∈ [-721.6, -501]`）**，外沿为 3–4 级阶梯草坡与护栏。
- **精确执行方案**：
  1. **双向平滑物理坡道建模（【P0 纠偏：BVH 整项免进 `wallOut` + 扩展 `inProvingZone`】）**：
     - **【P0 纠偏】** 实测解码 `[579]`：`bvhCollider.js:200` 仅取 `cuts[0]`，其中原以为要滤的深灰护栏 `rgb(123,131,133)` 全在 `cuts[1..5]` 为 0 面，真正挡车的全是 `cuts[0]` 内 **934 个阶梯草坡竖坎与坡顶混凝土挡沿**（`rgb(109,128,64)`、`rgb(216,211,198)`、`rgb(159,157,148)`）！因此在 `bvhCollider.js` 中对 `isProvingTrack`（`[579]`）**仅收录路面/草坡至 `floorOut`，完全不推入 `wallOut`**（`[579]` 为独立环道构件，0 影响任何平地建筑或护栏）；
     - **【P0 纠偏】** 将 `src/world/elevation.js:272` 现有漏掉东西弯道的 `inProvingZone`（原 `[-680, 120]`）扩展覆盖全环道 **`x >= -725 && x <= 412 && y >= 178 && y <= 436`**，并新增 `testTrackRampElevation(x, y, zRef)` 对东西两侧弯道倾角路面及外沿阶梯草坡做连续平滑斜面拟合/滤波采样，同时输出局部坡度 `(slopeX, slopeY, slopePitch)`。
  2. **四类载具（自行车/电动车/小白车/汽车）统一 3D 坡道抛物线物理 + 三正交无敌解耦（【P0 根治小白与无敌车爬不上坡】）**：
     - **【P0 正交状态拆分】** 彻底解耦为 3 个独立标志，落地/出障**只清 `stuntInvincible`**，绝不误关玩家的手动 `X` 键无敌或小白默认无敌：
       1. `manualCarInvincible`（即原 `app.carInvincible`，仅 `KeyX` / 右下角按钮控制）；
       2. `shuttleDefaultInvincible`（小白通勤车默认 `true`）；
       3. `stuntInvincible`（4 类载具通用空中 + 出障保护态）。
     - **【P0 重构 `stepCar`（服务汽车 + 被抢小白）与 `stepBike`（服务单车 + 电动车）】**：
       - 为 `createCarState` 与 `stepCar` 补齐缺失的 `vz`、`onGround`、`airborne`、`pitch`、`rampLaunchSpeed` 字段，并在 `main.js:2656, 2727` 同步写入 `app.player.vz = app.carState.vz; app.player.onGround = app.carState.onGround;`（删除原硬编码 `vz = 0; onGround = true`）；
       - **移除 `movement.js:685-702` 的无敌早退与 `groundBaseZ <= 0.55` 截断**！水平推进是否走 `moveAgainstCollision` 由 `skipHorizontalCollision = manualInvincible || shuttleDefaultInvincible || stuntInvincible` 控制；**垂向高程、坡道起飞、重力抛物线 `vz`、落地检测与平滑 `pitch` 对无敌与非无敌统一执行绝不早退**！
       - **无敌贴地 vs 坡道双护栏**：仅当 `skipHorizontalCollision && !inProvingRamp && inBuildingOrWater`（穿越普通建筑如逸夫图书馆）时才平滑趋近 `targetZ = 0.08` 抑制爬楼顶（守住 `round7_8_fix_b3.test.js:197` 与 `round9_fix_r1.test.js:20,222` 全绿）；在坡道区强制 `state.z >= rampZ`，确保车辆永远正常沿坡道驶入与冲出，绝不穿进草坡内部！
       - **Shift 冲刺 vs 普通模式真实拉开差距**：高速越过坡顶/断崖（`groundZ` 骤降 `> 0.45m` 且 `speed >= launchMinSpeed`）时保留 `(vx, vy)` 并赋予 `vz = clamp(speed * sin(effectivePitch) * gain + baseLift, minVz, maxVz)`，抛物线飞行距离 `shiftDist >= normalDist * 1.35` 且最高点明显更高。
  3. **四类载具与第一人称座舱 `pitch` 全链路同步（【P0 防冲坡穿模/抽搐】）**：
     - `stepBike` / `stepCar` 统一输出平滑 `state.pitch`（贴坡取坡面梯度，空中取限幅 `clamp(atan2(vz, max(abs(speed), 6)), -0.45, 0.42)`）；
     - `vehicleManager.syncActive`（`:746-759`）对 `bike`/`ebike` 透传 `state.pitch`，对腾空 `car` 直接使用 `state.pitch`（不再在空中做 4 点地面采样导致车身掰平抽搐）；
     - `shuttleManager.syncHijackedBus`（`:909`）透传 `carState.pitch` 至 `setPose` 第 7 参数，并在 `computeShuttleSeatWorldPose` 纳入 `bus.pitch` 旋转补偿（防小白飞跃时司机与 6 名乘客穿出车顶/地板）；
     - `FirstPersonCockpitRig.update`（`vehicleCatalog.js:652-676`）新增 `pitch`、`lean`、`eyeZ` 参数，以 `rotation.set(pitch, lean, -heading, 'ZXY')` 对齐车身姿态并与相机平滑眼位同步（限幅 `[-0.48, +0.42]`）。
  4. **冲坡视角分流 + 完整生命周期清理**：
     - **第三人称冲出**：触发 `controller.startRampStuntCam({ target, velocity, heading })` 侧前 `35°–50°` 低仰角特写（动态 FOV `53° → 64°` + 局部物理/运镜轻慢放 `stuntTimeScale ≈ 0.65` 约 `0.8–1.2s`，严禁拖慢校园时钟与小白环线），落地平滑回正；
     - **第一人称冲出**：始终**保持第一人称**，依托上述座舱 `pitch/eyeZ` 同步与安全限幅，与 `T12` 完全兼容；
     - **【P1 生命周期闭环】** 在 `exitCurrentVehicle`、`toggleFirstPerson`、`handleNpcReclaimVehicle`、打开任意弹窗、`teleportTo` 全部统一调用 `controller.cancelRampStuntCam()` 并复位 `stuntTimeScale = 1`，杜绝卡死特写机位或永久慢放。
  5. **空中全程无敌 + 落地智能出障退出（多圆脚印判定 + 空中跳车保护）**：
     - 离坡腾空自动置 `stuntInvincible = true`（HUD 显示 `⚡ 腾空无敌`）；
     - **落地瞬间**：调用泛化的多圆脚印检测 **`isVehicleFootprintBlocked(state, footprints)`**（检查 `building`/`water`/3D BVH，绝不只查中心点防车头插墙！）：
       - 落回开阔空地/马路（脚印无障碍）→ **立即置 `stuntInvincible = false`** 恢复真实碰撞手感；
       - 落点仍有部分脚印在墙体/建筑/水域内 → 自动进入**出障保护态**（最长 `1.5s`，离开障碍瞬间立刻退出；超时仍受阻则自动平滑脱困至最近安全路面）；
     - **空中/障碍内按 `F` 跳车保护**：`main.js:1344` 的 `exitingInHazard` 扩展覆盖 `app.stuntInvincible || !vehState.onGround`，空中或障碍内跳车立即安全落回最近地面并回收车辆（绝不留下半空无重力滑行车）。
  6. **车辆防卡死 + 卡住 `≥ 3.0s` 提示按 `R` 复位（防误触 U-20 原地打方向 & 避让顶部浮条）**：
     - 碰撞/落地后自动清理 `NaN/Infinity`、多圆推离死角；
     - **严格卡死看门狗**：仅限**玩家主动驾驶态**（明确排除乘客观光小白 `app.vehicleKind === 'shuttle' && !app.drivingShuttle`）：仅当**持续输入油门 `Math.abs(input.forward) > 0.1` 连续 `>= 3.0s` 且位移 `< 0.35m`、速度 `< 0.4 m/s`**（或非起跳态异常嵌墙/悬空卡滞 `>= 3.0s`）时才置 `vehicleStuck = true`——**单纯停车或按 `A/D` 原地打方向（U-20）绝不误触发！**
     - 提示胶囊 **`车辆似乎卡住了 · 按 R 复位至最近安全地面`** 放置于中下方（`bottom: 102px`，**置于 `#hud` 外**避免隐藏指针屏蔽点击且彻底避开顶部提示条/录屏条），正常行驶位移 `>= 0.8m` 或速度 `>= 1.2 m/s` 自动消除；
     - **`KeyR` 零冲突分流**：`vehicleStuck === false` 维持响铃/按喇叭；`vehicleStuck === true` 按 `R`（或点击胶囊）执行 `rescueStuckVehicle()`，按载具安全半径（单车/电驴 `1.0m`、汽车 `2.0m`、小白 `2.4m`）调用 `collision.findNearestSafeGround(x, y, safeR, { allowOutsideBoundary: true })`（**必须透传 `allowOutsideBoundary: true`**，防止高速冲出试验场北/西围墙落到校外后复位失败或被拉回几十米外校内！），贴地复位并清零速度/倾角/`stuntInvincible`；同时将 **`汽车试验场 · 高速环道坡道`** 注入 `campusIndex.js` 的 `searchItems`（传送落点放在东侧坡道入口前空地，方便玩家搜「试验场 / 坡道」一键直达体验）。
- **验收**：
  - [ ] 4 类载具在东/西两侧坡道均能顺畅上坡、弯道行驶、高速冲出，0 护栏卡阻、0 阶梯卡轮、0 穿进坡道内部。
  - [ ] 物理单测定量验证普通模式 vs Shift 模式的腾空高度与飞跃距离差异显著。
  - [ ] **第三人称**冲出触发 GTA 侧前特写并落地平滑回正；**第一人称**冲出始终保持第一人称，座舱/车壳/俯仰零闪烁零穿模。
  - [ ] 空中全程无敌，落回正常空地瞬间立即退出无敌；若落点在建筑/障碍内自动出障脱困不卡死；模拟卡死持续 3s 自动弹出按 `R` 复位提示，按 `R` 瞬间安全复位至最近地面，未卡死时按 `R` 仍正常响铃/按喇叭。

---

### T12 · 汽车 & 小白代班司机第一人称默认始终朝前跟随车头 + 按住鼠标左键拖动环视 + 玩家提示
- **改动文件**：`src/camera/cameraController.js`、`src/main.js`、`src/ui/hud.js`。
- **覆盖范围（终审定调）**：**汽车（`app.vehicleKind === 'car'`）+ 小白通勤车代班司机（`app.vehicleKind === 'shuttle' && app.drivingShuttle`）**统一采用本规则（同属方向盘座舱 `stepCar` + `FirstPersonCockpitRig`）；自行车/电动车保持自由移动鼠标环视。
- **精确执行方案**：
  1. **状态与归中**：
     - 定义统一判定 `isCabinFirstPerson = (app.vehicleKind === 'car' || (app.vehicleKind === 'shuttle' && Boolean(app.drivingShuttle))) && controller.viewMode === 'first'`；
     - 在 `CameraController` 新增座舱第一人称相对视角偏移 `carFpYawOffset = 0`、`carFpPitchOffset = 0` 与 `carFpDragging = false`；
     - 只要触发「第一人称下上汽车/接管小白」或「驾驶期间按 `V`/滚轮切入第一人称」，立即执行 `controller.resetCarFirstPersonLook(app.carState.heading)`：偏移归零、`pitch = -0.04`（平视前方风挡），相机 `yaw` 严格对齐 `carState.heading`。
  2. **始终跟随车头 + 统一拦截双指针状态机（防 `canvas` vs `document` 互搏抖动，兼容 `T00` Pointer Lock）**：
     - **【P1 统一接管】** 在 `CameraController` 内部统一判断 `isCabinFirstPerson`（同时覆盖 Pointer Lock `movementX/Y` + `lockedLeftBtnDown`、显示指针 `canvas pointermove` → `rotateBy`、隐藏指针未锁 `document pointermove` → `rotateFreeLook` 及键盘 `rotateKeys`）：
       - 未处于 `carFpDragging` 时，忽略全部无按键鼠标移动，避免微碰鼠标拐歪视角或与跟车回正互搏抖动；
       - 在 `canvas` `pointerdown`（`e.button === 0`，无论当前 Pointer Lock、隐藏还是显示指针）进入 `carFpDragging = true`，拖动时仅累加 `carFpYawOffset`（限幅 `±135°`）与 `carFpPitchOffset`（`[-0.45, +0.42]`）；
       - `pointerup` / `pointercancel` 调用 `endCarFpDrag()` 将 `carFpDragging = false`，启动平滑阻尼回正至 `0`；
       - 在 `clearInputState`、`setCursorVisible`、`exitCurrentVehicle`、`toggleFirstPerson` 及**滚轮拉近自动切入 1P（`main.js:2539`）** 处统一调用状态重置/同步与提示，防止卡死在偏移态；
     - 在 `CameraController.update()` 中，处于座舱第一人称时始终以 `this.yaw = ctx.vehicleHeading + this.carFpYawOffset` 刚性对齐车头朝向。
  3. **玩家提示（统一汽车与小白 `vh-sub` 避免每帧覆写 + 守 `round3_controls.test.js:191`）**：
     - 抽取共用辅助函数 `getCarHudSub(isFirstPerson)` 与小白代班司机 1P 副标题（分别统一 `main.js:1005,1281,2669,2741`），汽车 1P 显示 `按住左键环视 · <kbd>F</kbd> 下车 · <kbd>Shift</kbd> 加速 · <kbd>R</kbd> 喇叭 · <kbd>X</kbd> 无敌`，小白代班 1P 同步加入 `按住左键环视`（严格不使用被 `round3_controls.test.js:191` 禁止的旧字样）；
     - 切入或上车进入汽车/小白第一人称时弹一次简洁轻提示（`第一人称驾驶：视角默认朝前跟随，按住鼠标左键可拖动环视四周`）。
- **验收**：第一人称上汽车/接管小白或车上切第一人称后，不按鼠标时无论怎么转向、甩尾，视野始终稳稳朝向车正前方；按住鼠标左键可顺滑 360°/±135° 环视四周，松手平滑回正；单车/电动车仍自由鼠标环视。

---

### T12b · 开车撞击步行 NPC 物理撞开表现（动作 + 特效 + 音效 + 车辆微减速 + 专属对话，零冲突）
- **改动文件**：`src/physics/collision.js`、`src/physics/movement.js`、`src/entities/stylizedCharacter.js`、`src/entities/npcManager.js`、`src/entities/npcDialogues.js`、`src/entities/teleportBeam.js`、`src/entities/vehicleManager.js`、`src/main.js`、`tests/unit/round9_fix_r1.test.js`。
- **现有冲突点排查（必须精准解耦）**：
  - 当前 `movement.js:705` 中 `stepCar` 向 `collision.js` 传入了 `solidActors: true`，导致普通步行 NPC 会像实心墙一样把汽车瞬间撞停（`align > 0.72 => state.speed = 0`），而 NPC 原地不动仅调用 `triggerWave`；
  - **【P1 必改旧单测】** `tests/unit/round9_fix_r1.test.js:235-248` 曾断言普通步行 NPC 会把汽车刚性顶停（`expect(carNpc.y).toBeLessThan(10.5)`），需同步改为断言撞步行 NPC 产生 `hitActors` 与轻度减速、同时建筑/障碍物仍刚性拦截；
  - **【终审定调：无敌态 & 小白车分流规则】**
    - **普通非无敌汽车**：触发 NPC 撞开动作/特效/音效/吐槽对话 + 车辆轻度减速 `10%–14%`；
    - **地面手动 `X` 无敌汽车 & 默认无敌小白通勤车（`!stuntInvincible && state.onGround`）**：同样采集接触的室外普通步行 NPC 触发**撞开动作/特效/音效/吐槽对话**，但**车辆保持 `0` 减速、`wallHit = false`、0 位置推回**（兼顾爽感与 `round9_fix_r1.test.js` 无敌零减速契约）；**且小白车额外豁免正在站点候车/登车的同学（`waiting_shuttle` / `boarding_shuttle` / 站台半径 `5.5m` 内候车 NPC），确保停靠拉客绝不误撞候车同学！**
    - **坡道空中无敌（`stuntInvincible`）**：不触发撞开与减速；
    - 任何模式下均绝对不误伤：抢车/追车/反抢 NPC（`hijackSystem`）、坐姿 NPC、骑行/驾车 NPC、小白乘客与室内 NPC！
- **精确执行方案**：
  1. **碰撞解耦、精确步行白名单与多圆去重减速（`collision.js` & `movement.js`）**：
     - 在 `collision.js` `resolvePoint()` 的动态 NPC 分支增加选项 `knockPedestrians: true`（由普通汽车调用，**建筑/水体/静止车辆/树干等障碍碰撞完全不变**）；同时提供轻量只读扫描 `collectKnockedPedestrians(state, footprints, radius)` 供**地面手动 `X` 无敌汽车与小白车**在不做硬碰撞推离的前提下采集被撞步行 NPC：
       - **【P1 修正真实字段名】** 仅命中室外普通步行 NPC 才走撞开分支：`!a.seated && !a.hijacked && !a.ridingBus && !a.boardingBus && !a.waitingBus && !a.knockback && !a.bikeMesh && !a.carMesh && !['cycle','drive_car','riding_shuttle','boarding_shuttle','waiting_shuttle','yanked','reclaiming','chase_hijacker','exhausted'].includes(a.behavior)`（小白车额外排除距 `SHUTTLE_STOPS` `< 5.5m` 的候车同学）；
       - 命中时不把汽车刚性顶停、不将 `actorHit` 混入墙体法线 `accNx/accNy`，而是记录到 `hitActors`（携带撞击点、汽车速度矢量 `(carVx, carVy)` 与侧向推出方向）；
       - **【P1 防 3 圆多子步重复撞击】** `collision.js:642-672` `moveMultiCircle` 中对 `hitActors` 按 `actor` 引用 `Set` 去重（单帧上限放宽至 `8`）；`stepCar` 新增 `knockSlowdownCooldown = 0.25s`，仅当**非无敌态**命中步行 NPC、车速 `>= 2.2 m/s` 且冷却归零时施加温和轻度减速（`state.speed *= 0.86`–`0.90`）与轻度镜头微震 `controller.addBump(0.24..0.38)`；**地面手动 `X` 无敌汽车与小白车保持 `0` 减速**，仅触发轻度微震、特效音效与 NPC 撞开！
  2. **NPC 被撞开位移 + 两段式具体动作 + LOD 防半空冻结（`npcManager.js` & `stylizedCharacter.js`）**：
     - 在 `npcManager.js` 新增 `onCarKnockNpc(npc, { carX, carY, carHeading, carSpeed })`：
       - 计算自然向车头侧前方弹开的单位方向（车前进方向与车侧向外推方向加权融合，确保把 NPC 撞向路边而不是压在车头正前方二次碾压）；
       - 按车速计算适当撞开距离 **`2.4m–4.2m`**（上限封顶不飞天），进入专属瞬态 `npc.knockback = { vx, vy, vz, timer: 0, duration: 1.65, phase: 'fly' }`；
       - 每帧更新 `npc.knockback` 时，水平位移严格经过 `collision.moveCircle`（`['building', 'water']`）校验，确保**被撞开的 NPC 绝不穿进建筑墙体或掉进水里**，同时叠加轻微抛物线弹跳 `Δz = sin(t * π) * 0.36m` 落回 `elevation.sample`；
       - **【P1 防远景 LOD 冻结半空】** 将 `Boolean(npc.knockback)` 加入 `npcManager.js:2706` 的 `isSpecialState`，并确保即使汽车驶离超过 38m 跌入 `lodTier >= 2`，`npc.knockback` 仍以正常 `dt` 推进至结束并精确贴回 `elevation.sample` 地面！
     - 在 `stylizedCharacter.js` 新增 `activityPose === 'knocked_aside'` 专属两段式生动动作：
       - **前段（`0–0.55s` 撞飞踉跄）**：躯干向受撞反方向后仰/侧倾、双臂张开惊慌挥舞、双腿小幅离地踉跄扑腾；
       - **后段（`0.55–1.65s` 落地稳住拍灰）**：稳住身形微微弯腰扶腰/拍拍衣服，结束后平滑切回正常步行与作息状态，零卡死、零残留姿态。
  3. **池化轻快特效与 WebAudio 音效（`src/entities/teleportBeam.js` & `vehicleManager.js`）**：
     - **特效**：在 `src/entities/teleportBeam.js`（`TeleportEffectManager`）中新增**池化复用**方法 `spawnKnockImpact(x, y, z)`（复用共享环面/尘土/星粒几何与材质、自动回收，零逐帧新建 GC 压力）；
     - **音效**：在 `vehicleManager.js` 新增 `playNpcKnockSound(speedRatio)`（WebAudio 合成轻快不刺耳的卡通感低频闷响「咚」+ 轻微滑擦提示音，内置 `280ms` 防连响节流，与原有 `playBumpSound` / `playHorn` 零冲突）。
  4. **触发专属被撞吐槽对话（`npcDialogues.js`）**：
     - 新增 `CAR_KNOCK_LINES` 接地气校园语料池（如「哎呦！校内限速 30 啊兄弟！」「哇差点把我早八高数作业撞飞啦！」「大哥看路呀，我刚在食堂买的热乎煎饼果子！」「好险好险，还好我体测折返跑反应快！」等），撞开瞬间立刻在 NPC 头顶弹出气泡（`bubbleTimer = 3.2s`）并设置 `bumpCooldown = 4.5s` 防止同一 NPC 连续重复触发。
- **验收**：
  - [ ] 驾驶汽车以正常/加速车速撞到室外步行 NPC 时，汽车不再像撞墙一样死停，仅略微减速并伴随轻震、卡通闷响与冲击波尘土特效；
  - [ ] 被撞步行 NPC 呈现清晰的「撞飞踉跄 → 落地稳住拍灰」动作，被平滑撞开约 `2.4–4.2m`（绝不穿墙入水）并弹出专属吐槽气泡，随后自然恢复正常步行；
  - [ ] 撞墙/撞树/撞静止车碰撞完全不变，抢车、骑行 NPC、小白乘客与室内 NPC 全程零冲突。

---

### T12c · 修复骑电动车长按 Shift 松开后右下角一直显示「冲刺中」（根治全载具 Shift 粘滞）
- **改动文件**：`src/main.js`、`src/ui/hud.js`、`src/physics/movement.js`。
- **已查明三重叠加根因**：
  1. **`main.js:451-459` `syncShiftFromEvent(e)` 漏清 `keys` 集合**：长按 Shift 期间一旦受 Windows/macOS 输入法切换、系统粘滞键或 `keyup` 丢失影响，`ShiftLeft`/`ShiftRight` 的 `keyup` 缺失；后续移动鼠标/按键传来 `e.shiftKey === false` 时，代码只把 `shiftHeld = false`，**却未调用 `keys.delete('ShiftLeft'); keys.delete('ShiftRight');`**，而 `main.js:2431` 写着 `const run = shiftHeld || keys.has('ShiftLeft') || keys.has('ShiftRight') || doubleTapSprint;`，导致 `keys.has('ShiftLeft')` 永久卡死为 `true`！
  2. **`doubleTapSprint` 未在松开 Shift 时复位且污染载具态**：连按两次 `W` 触发 `doubleTapSprint = true` 后，骑电动车（`EBIKE_ACCEL = 24.0` 极快、`cruiseSpeed = maxSpeed * 0.78` 极易触发 `boosting`）期间即便显式按下再松开 `Shift`，只要 `W` 还按着 `doubleTapSprint` 就永远不清除，右下角死锁显示 `⚡ 冲刺中`；
  3. **`hud.js:480-488` `updateVehicleHUD(null)` 漏清 `boosting` 缓存与样式**：下车时未清空 `this._vhCache.boosting = null`、未移除 `.is-boosting`、未隐藏 `#vh-boost-badge`。
- **精确执行步骤**：
  1. **加固 `syncShiftFromEvent(e)` + 兼容双 Shift 并发 + 补齐默认隐藏指针态校准（`src/main.js:451-459, 2482`）**：
     - 收到 `ShiftLeft`/`ShiftRight` 的 `keyup` 时：先 `keys.delete(e.code)`；若 `e.shiftKey === false`（或另一侧也不在 `keys` 中）则彻底 **`shiftHeld = false; keys.delete('ShiftLeft'); keys.delete('ShiftRight'); doubleTapSprint = false;`**（若玩家同时按住左右 Shift 仅松一侧且 `e.shiftKey === true`、另一侧仍在 `keys` 中，则保持 `shiftHeld = true` 防误关！）；
     - 收到任意其他键鼠事件且 `e.shiftKey === false` 时，**同步清除 `shiftHeld = false; keys.delete('ShiftLeft'); keys.delete('ShiftRight');`**；
     - **【P1 补漏默认模式自愈】** 在默认隐藏指针态走的 **`document.addEventListener('pointermove', ...)`（`main.js:2482`）开头补调用 `syncShiftFromEvent(e)`**，确保即使输入法吞掉 Shift `keyup`，轻微动一下鼠标也能当帧自愈！
  2. **载具态输入解耦与上下车清态（`src/main.js:607, 1340, 2424-2435`）**：
     - 步行/飞行态继续保留双击 `W` 冲刺（`doubleTapSprint`）；
     - **所有载具骑乘/驾驶态（`Boolean(app.vehicleKind)`，涵盖全部 10 款电动车、7MA 单车、汽车、小白车）**：`run` 仅取 **`shiftHeld`**（不受 `doubleTapSprint` 误锁且已核实全仓无单测依赖载具双击冲刺），并在 `prepareForVehicleMount()`（`L607`）与 `exitCurrentVehicle()` 同步清 `doubleTapSprint = false`！
  3. **失焦清态与 HUD 缓存收口**：
     - 核查 `window` `blur` 与 `document` `visibilitychange` 均调用 `clearInputState()`；
     - 在 `src/ui/hud.js:480-488` `updateVehicleHUD(null)` 中补齐：`this._vhCache.boosting = null; this.vehicleHud.classList.remove('is-boosting'); const badge = this.$('vh-boost-badge'); if (badge) badge.hidden = true;`。
- **验收**：骑任意款电动单车（含雅迪/爱玛/小牛/九号/极核等全 10 款），长按 `Shift` + `W` 冲刺 5 秒以上后松开 `Shift`（无论是否继续按着 `W`、无论是否连按过两次 `W`、无论输入法状态如何），右下角 `⚡ 冲刺中` 徽章**立刻同帧消失**且速度平滑回落至正常巡航速度；单车/汽车/小白同步回归正常。

---

### T12d · 优化全校 33 款品牌车 3D 阶梯物理模型（支持真实跳跃登车、沿风挡上车顶与飞行降落车顶）
- **改动文件**：`src/entities/vehicleCatalog.js`、`src/entities/vehicleManager.js`、`src/physics/collision.js`、`src/world/elevation.js`、`src/physics/movement.js`、`src/main.js`。
- **已查明双重根因**：
  1. **`collision.js:527-542` 无限高 2D OBB 空气柱**：`vehicleManager.js:101` 为 33 款品牌车注册的 `setObbObstacle` 不含高度（Z）维度，相当于从 `z = -∞` 到 `+∞` 的无限高实心方柱——人物起跳或飞行降落到车上方时会被 `resolveCircleVsObb` 瞬间水平推下车；
  2. **`elevation.js` 无品牌车可行走表面**：替代原版车后 `createMergedStaticCarMesh` 仅挂了渲染网格、未向 `elevation.js` 提供引擎盖/风挡/车顶/后备箱高度，即使不被推开也会直接穿车掉回地面 `z = 0`。
- **精确执行方案（基于 `ARCHETYPE_DIMS` 8 大构型的纯解析 2 层阶梯 + 前后风挡斜坡模型，零 BVH 膨胀、零 DrawCall 增长，自动覆盖静态停放车 & 临时停放活态车）**：
  1. **8 大构型真实 3D 阶梯车身轮廓（`vehicleCatalog.js` & `vehicleManager.js`）**：
     - 复用 `ARCHETYPE_DIMS`（`supercar`、`sport_coupe`、`luxury_sedan`、`mainstream_sedan`、`flagship_suv`、`coupe_suv`、`luxury_mpv`、`compact_ev`）导出 `getCar3dProfile(spec, baseZ = 0, scale = 1)`：
       - **下层车身（引擎盖 + 车尾箱）**：`halfW = w * 0.5 * scale`, `halfL = l * 0.5 * scale`, 顶面高度 **`lowerTopZ = baseZ + (groundClear + lowerH) * scale`**（超跑 `~0.58m`、轿车 `~0.69m`、SUV/MPV `~0.86–0.90m`，人物单跳最大高度 `1.11m` 轻松跃上引擎盖/后备箱！）；
       - **上层座舱车顶**：`cabHalfW = cabW * 0.5 * scale`, `cabMinY = (cabY - cabL * 0.5) * scale`, `cabMaxY = (cabY + cabL * 0.5) * scale`, 顶面高度 **`roofTopZ = baseZ + (groundClear + lowerH + cabH) * scale`**（超跑 `~1.02m`、轿车 `~1.23m`、SUV `~1.62m`、MPV `~1.66m`）；
       - **前后挡风玻璃斜坡过渡**：在座舱前后沿各 `slopeLen = 0.36 * scale` 区间内将表面高度由 `lowerTopZ` 线性过渡至 `roofTopZ`，实现「跳上引擎盖 → 踩着前风挡斜面走上车顶 → 从后备箱走下地面」的真实世界脚感！
     - 在 `vehicleManager.js` 初始注册静态停放品牌车（`L101`）及 `_syncParkedObstacle` 临时停放活态车（`parkedLive`）调用 `setObbObstacle` 时同步传入 `profile3d` 元数据（上车/归位禁用 OBB 时同步失效）。
  2. **3D 高度感知阶梯 OBB 碰撞 + 解析表面高度查询（`collision.js`）**：
     - 在 `resolvePoint()`（`L527`）命中带 `obs.profile3d` 的 `obb` 时：
       - **车辆行驶态隔离**：`stepCar`/`stepBike` 传入 `fullHeightVehicleObb: true`，仍按完整全高下层 OBB 碰撞（严防开车/骑车爬到别的车顶上，保持车-车与 NPC 避车 100% 严密）；
       - **玩家步行/跳跃/飞行态（`!options.fullHeightVehicleObb`）**：
         * `footZ >= obs.profile3d.roofTopZ - 0.14` → **跳过水平 OBB**（车顶自由走动、起跳、降落）；
         * `footZ >= obs.profile3d.lowerTopZ - 0.14` 且 `< roofTopZ - 0.14` → **跳过下层车身 OBB，仅对上层座舱内缩区（扣除风挡斜坡段）做水平碰撞**（跳上引擎盖/后备箱后绝不被推出，且可沿斜坡登顶或二段跳上车顶）；
         * `footZ < obs.profile3d.lowerTopZ - 0.14` → 完整碰撞下层车身 OBB（地面严密防穿车体）。
     - 新增高性能解析采样方法 **`collision.sampleVehicleDeckHeight(x, y, zRef)`**（直接查现有 OBB 空间索引，耗时 `< 0.005ms`）：将世界坐标 `(x, y)` 旋入每辆已启用 `profile3d` 车辆的局部 `(lx, ly)`，命中引擎盖返回 `lowerTopZ`、命中风挡斜坡返回线性插值高度、命中车顶返回 `roofTopZ`、未命中返回 `null`。
  3. **高程对接、飞行平稳落车顶 & 车顶自由走下（`elevation.js`、`movement.js`、`main.js`）**：
     - 在 `elevation.js` 新增 `attachVehicleDeckSampler(fn)`（`main.js` 初始化时绑定 `collision.sampleVehicleDeckHeight`）；在 `elevation.sample(x, y, currentZ, options)` 中叠加查询 `deckZ`：当玩家高于或接近车面（`deckZ <= Math.max(zRef, prevZ) + Math.max(0.55, stepUp)`，或腾空/飞行下降至车面上方 `zRef >= deckZ - 0.25`）时取 `Math.max(best, deckZ)`；
     - **飞行降落车顶**：`movement.js:304` 飞行下降触地自动命中 `deckZ`，平稳落在引擎盖或车顶站定；
     - **车顶自由走下防空气墙回拉（`movement.js:409`）**：SUV/MPV 车顶高 `1.62–1.66m`（超过原 `state.z > 1.25` 室外防掉回拉阈值），当检测到玩家此前站在车面上（`vehicleDeckSampler(prevX, prevY, prevZ) !== null`）时，**豁免回拉保护**，允许直接顺畅走下车顶落回引擎盖或地面，绝不被困在车顶边缘；
     - **车被开走/归位自然落地**：玩家站在车顶按 `F` 正常上车；若脚下车辆归位禁用 OBB，次帧 `groundZ` 自动回到 `0` 重力平稳落地不悬空。
- **验收**：
  - [ ] 针对全校超跑、轿车、SUV、MPV 等不同构型品牌车：地面靠近绝不穿模；单跳可稳稳踩上引擎盖/后备箱，继续沿前挡风玻璃斜面顺滑走上或跳上车顶，并可自由走下/跳下车顶（0 空气墙卡边）；
  - [ ] 飞行模式飞至任意品牌车上方下降，可精准平稳降落在车顶或引擎盖上站立行走，不被水平推飞也不穿入车内；
  - [ ] 驾驶汽车/骑单车撞停放品牌车仍严密碰撞，绝不会出现“车开到另一辆车顶上”的异常。
- **Stage 3 门禁**：完成第 0.1 节的构建、单测及三个本地入口验收后进入 Stage 4。

---

# Stage 4 · HUD/UI 重构、最简反馈系统与全量交付同步

### T13 · 搜索功能集成进大地图，取消右上角搜索按钮
- **改动文件**：`index.html`、`src/ui/fullMapModal.js`、`src/main.js`、`src/styles/main.css`、`tests/unit/ui_smoke.test.js`、`tests/unit/round3_controls.test.js`（清理无用 `directoryModal.js` 引用，全仓单测无直接导入）。
- **精确执行步骤**：
  1. `index.html`：删除右上角 `#quick-nav` 中 `data-action="search"` 按钮（与 `T16` 新增 `feedback` 按钮配对，保证 `#quick-nav` 维持恰好 4 个按钮满足 `ui_smoke.test.js:11`），删除冗余的 `#directory-modal` DOM；同步更新 `#welcome-modal`（`L426`）快捷键说明为 `M / / 打开大地图与搜索`。
  2. `src/ui/fullMapModal.js`（**【P0 补齐 3 处断链】**）：全面补齐原 `DirectoryModal` 检索体验：
     - 新增 `this.selectedSearchItem` 状态与 `indoor-stop` 动作分支，完整移植 `directoryModal.js:211-269` 的食堂档口/1951 商铺（含 `T09` 瑞幸咖啡）/室内视点卡片与 `stopName/level/eye/target` 透传；
     - 搜索框获焦且为空时，展示精选常用地标与 7MA 站点快捷推荐；
     - 补齐 `ArrowUp` / `ArrowDown` / `Enter` / `Esc` 完整键盘导航；
     - 选中食堂档口/1951 商铺/室内点位后，右侧卡片支持「传送至楼外」与「直接进入该室内点位」（同步受 `canTeleport` 骑乘禁用态保护）。
  3. `src/main.js`（**【P0 必改 2 处回调断链】**）：
     - `main.js:682`：`openMap(options = {})` 改为 `fullMap.open({ focusSearch: Boolean(options.focusSearch), query: options.query })`（修复原写死 `focusSearch: false`）；
     - `main.js:3443`：`FullMapModal` 的 `onEnterIndoor` 回调改为 **3 参**：`(key, floorOrOpts = null, opts = {}) => enterBuilding(key, floorOrOpts, { source: 'ui', ...(opts ?? {}) })`（修复原硬编码第 2 参 `null` 导致无法直达档口/楼层）；
     - 将 `/`（`Slash`）、`Ctrl+K` / `Cmd+K` 及原 `openSearch()` 统一路由至 `openMap({ focusSearch: true })`，并清理 `anyModalOpen()` / `closeOtherModals()` / `handleEscape()` 中的 `directory` 残留引用。
  4. **单测同步**：若在 `src/styles/main.css` 清理 `.directory-detail`（`L1252`），同步在大地图移动端 `.map-sidebar`/`.map-search-results` 保留响应式 `max-height: 220px` 约束或同步更新 `tests/unit/round3_controls.test.js:196`。
- **验收**：右上角无独立搜索键；按 `M`、`/` 或 `Ctrl+K` 均在大地图内完成全品类搜索、定位、传送与进楼。

---

### T14 · 还原初次通过引导页后的顶部毛玻璃鼠标指针提示条
- **改动文件**：`index.html`、`src/styles/main.css`、`src/ui/hud.js`、`src/main.js`、`tests/unit/round3_controls.test.js`。
- **精确执行步骤（终审避让浏览器原生 Pointer Lock 顶条 + 8 秒自动渐隐）**：
  1. `index.html`：在 `#hud` 内添加顶部居中提示条 `#cursor-hint-banner`（`class="cursor-hint-banner glass-strong"`, `hidden`），内容为：`<kbd data-cursor-key>Alt</kbd> 显隐鼠标指针 · 点击画面恢复自由视角` + 轻量 `×` 关闭按钮（**文案明确不含 `Esc` 控制指针语义**）。
  2. `src/styles/main.css`：为 `.cursor-hint-banner` 编写顶部居中毛玻璃悬浮胶囊样式，**垂直位置下移至 `top: 68px; left: 50%; transform: translateX(-50%)`**（完美避开 Chrome/Edge/Safari 浏览器在 `top: 0–48px` 自动弹出的原生 Pointer Lock 黑条！），亮/暗主题双适配，不与左右上角 HUD 遮挡。
  3. `src/main.js` & `src/ui/hud.js`（**【P1 防拍照穿透 + 8s 自动渐隐 + 完整 `handleEscape()` 优先级链】**）：
     - 点击引导页「开始漫游」执行 `closeWelcomeModal()` 时，若为桌面端（`!isTouchPrimaryDevice()`），立即展示该提示条并依据 `getCursorToggleKeyLabel()` 自适应写入 `Alt`（Win/Linux）或 `Option`（macOS），启动 **`8.0` 秒定时器自动渐隐关闭**（期间按 `Esc` 或点 `×` 亦可提前关闭）；
     - 严格固定 `handleEscape()` 完整优先级：`welcome-modal` → `feedback 预览层 / feedback-modal` → `录屏停止/取消` → `snakeModal` → `elevator` → `settings` → `fullMap` → `activeDialogNpc` → **`cursorHintBanner`（必须附加 `!app.photoHidden` 条件，严防拍照模式按 `Esc` 误关隐藏提示条而不退出拍照！）** → `resting` → `seated` → `indoor-roam` → `photoHidden`；
     - 进入拍照模式（`H`）或开始 `T16` 录屏时自动隐藏 `#cursor-hint-banner`，避免顶部浮条重叠。
  4. **单测同步**：将 `tests/unit/round3_controls.test.js:186` 的 `expect(html).not.toContain('id="cursor-hint-banner"')` 更新为正向断言 `toContain('id="cursor-hint-banner"')`。
- **验收**：首次通过引导页后画面正上方 `top: 68px` 处（清晰避开浏览器原生黑条）出现毛玻璃提示条，Win 显示 `Alt`、Mac 显示 `Option`；8 秒自动渐隐或按 `Esc`/点 `×` 提前关闭，且不误触发指针显隐冲突；移动端自动隐藏。

---

### T15 · 精简凝练版本更新记录（v2.0.0）
- **对应配图**：![图06-需求09-v2.0版本更新记录精简对照](./微调修复与优化/图06-需求09-v2.0版本更新记录精简对照.png)
- **改动文件**：`src/ui/changelogData.js`。
- **精确执行步骤**：
  1. 保持 `CHANGELOG_ENTRIES[0].version = '2.0.0'`、`tag: '大版本升级'`、`defaultOpen: true`、`CHANGELOG_ENTRIES[1].version = '1.0.0'`、`defaultOpen: false` 兼容 `round1_foundation.test.js:134-140` 与 `round7.test.js:238-242` 全部单测；
  2. 将 `CHANGELOG_ENTRIES[0].date` 由 `'即将定版'` 明确改为 **`'正式版'`**；
  3. 将 `新增功能` 重写为**极简凝练短句**（条数不限制，每条 15–35 字左右，一眼看懂，纳入本轮新增的物理坡道飞跃、1951 瑞幸咖啡、75 周年校庆地标、汽车 1P 视角、搜索进大地图与反馈功能）；
  4. `问题修复` 保留彩蛋原句：**`'修复了一堆屎山bug。'`**。
- **验收**：设置页版本记录一眼清爽可读，标签显示 `2.0版`，彩蛋句保留，单测全绿。

---

### T16 · 右上角新增「反馈」按钮（Canvas 拍照/录屏 + 一键复制 Bug 内容/附件 + 飞书多维表格收集表单，线上与离线单文件统一体验）
- **改动文件**：`index.html`、`src/styles/main.css`、`src/world/constants.js`、`src/ui/feedbackModal.js`（新建，全部图标用内联 SVG，严禁外链资源保离线单文件兼容）、`src/main.js`、`src/ui/hud.js`、`tests/unit/ui_smoke.test.js`。
- **架构定调（已驳回海外邮箱/FormSubmit 方案）**：
  - 彻底弃用任何海外中转服务与 `mailto:` 邮箱主流程，全面采用**国内飞书多维表格收集表单**作为唯一主收纳看板（访客**无需注册/无需登录飞书、匿名填写、支持上传高清大图与大视频**，100% 国内校园网直连秒开），且 **GitHub Pages 在线版与双击直开的离线单文件 `CHU-World.html` 采用完全一致的交互流程**；
  - 在 `src/world/constants.js` 集中定义配置常量：
    ```js
    export const FEEDBACK_CONFIG = Object.freeze({
      platformName: '飞书反馈表单',
      formUrl: '', // 作者创建飞书多维表格收集表（设“任何人可填写 + 匿名填写”）后填入 URL 即可即刻生效
      githubIssuesUrl: '', // 可选：如需附带 GitHub Issue 副入口时填入
    });
    ```
- **精确执行方案**：
  1. **入口按钮与完整弹窗守卫**：
     - 在 `#quick-nav` 增加 `data-action="feedback"` 的 **`反馈`** 按钮（最终右上角整齐四键：`大地图 M` | `拍照 H` | `反馈` | `设置`，同步更新 `tests/unit/ui_smoke.test.js:7-11`）；
     - `openFeedback()` 复用完整弹窗守卫链路：`exitCanvasPointerLock()`、`closeNpcDialog()`、`closeOtherModals(feedbackModal)`、`if (app.photoHidden) exitPhotoMode()`、`clearInputState()`、`syncCursorUi()`；关窗调 `handleModalClosed()`；`anyModalOpen()` 纳入 `feedbackModal.isOpen || feedbackModal.isPreviewOpen`（彻底拦截输入框/预览态的 `Ctrl+K`、WASD、自由鼠标环视）。
  2. **内置高清采集交互（【P0 根治黑屏 + 隐藏指针锁死 + Safari 兼容】）**：
     - **【P0 DOM 层级红线】** 录屏控制条与拍照/录屏预览层**必须置于 `#hud` 外（与 `#toast-stack` / `#photo-exit` 平级）**，彻底避开 `main.css:718-721` `body.is-cursor-hidden .hud * { pointer-events: none !important }` 导致录屏期间点不到「完成录制 / 重录 / 取消」按钮的死锁！
     - 弹窗顶部提供 **`拍照`**、**`录屏`** 两个采集按钮：
       - **拍照（高清 PNG + 防 WebGL 黑屏）**：因 `campusRenderer.js:324` 为 `preserveDrawingBuffer: false` 且主渲染入口为 `renderer.present(camera, ...)`，点拍照后收起反馈弹窗并在 `main.js` `tick()` 中置一次性标志 `pendingFeedbackCapture`，于 `renderer.present(...)` 结束后的**同帧同步**执行 `canvas.toDataURL('image/png')` → 转高清 PNG `Blob`（原生契合剪贴板 `ClipboardItem('image/png')`，彻底告别黑屏！）→ 打开预览层（纳入 `anyModalOpen()` 自动显示指针），点 `重拍` 再截、点 `完成` 自动放入附件区并回到反馈弹窗。
       - **录屏（Safari 兼容 + 高清 30 秒录制）**：点录屏后收起反馈弹窗、自动隐藏 `#cursor-hint-banner` 并退出拍照模式，在 `#hud` 外顶部正中展示毛玻璃录制条（红点 + 计时 `00:00 / 00:30` + `完成录制` / `重录` / `取消`，同时支持 `Esc` 停止并进入预览，**单次上限 `30s`**）；因飞书多维表格支持大附件上传，`MediaRecorder` 设为清晰流畅的 **`videoBitsPerSecond: 1_800_000`**，按 `video/webm;codecs=vp9` → `video/webm;codecs=vp8` → `video/webm` → `video/mp4` → 默认逐级 `isTypeSupported` 动态探测，停止后弹出 `<video controls>` 预览层选 **`完成`** / **`重录`**（不支持 `MediaRecorder` 时优雅提示用 `+` 上传本地视频）。
  3. **反馈表单排布与「一键复制 Bug 内容 / 一键复制附件」闭环**：
     - **上方文字框**：`<textarea>` 提示「请详细描述你遇到的 bug、所在校园位置以及当时的情形…」；下方附一行轻量自动附带环境摘要预览（版本号、坐标 `(x,y,z)`、所在区域/模式、画质、浏览器与分辨率）；
     - **下方附件区**：展示已拍/已录/已选的图片与视频缩略图卡片，每张卡片带文件名、体积、**单张操作键（图片显示「复制」/「保存」，视频显示「保存」）**与删除 `×`，末尾紧跟 **`＋` 追加附件框**（调起 `<input type="file" accept="image/*,video/*" multiple>` 支持继续追加本地图片/视频）；
     - **底部操作栏（线上版与离线 `CHU-World.html` 完全一致！）**：
       1. **`一键复制 Bug 内容`** 按钮：将「玩家描述 + 自动环境快照（版本、坐标、区域、模式、画质、分辨率）+ 附件文件名清单」拼装为清晰结构化文本写入剪贴板（优先 `navigator.clipboard.writeText`，离线 `file://` 或受限环境自动降级 `textarea + execCommand('copy')` 确保 100% 复制成功），提示 `已复制 Bug 完整内容，到飞书表单直接粘贴即可`；
       2. **`一键复制附件`** 按钮（有附件时高亮可用）：
          - 若当前选中/含图片附件：通过 **`navigator.clipboard.write([new ClipboardItem({ 'image/png': pngBlob })])`** 直接将高清 PNG 图片写入系统剪贴板（非 PNG 本地图片按需离屏 Canvas 转 PNG），提示 `已复制截图到剪贴板，在飞书表单按 Ctrl+V / Cmd+V 即可直接粘贴！`；
          - 若处于 `file://` 非安全上下文浏览器拒绝写图、或附件含视频（浏览器剪贴板规范不支持直接复制视频文件）/多份附件时：自动无缝切换为**一键打包/逐个触发本地保存附件文件**，并清晰提示 `已为你保存附件到本地，直接拖入飞书表单附件栏即可`（绝不报错、绝不静默失败！）；
       3. **主行动按钮 `复制内容并前往飞书反馈表单`**：
          - 自动先将完整 Bug 文本写入剪贴板，随后以 `window.open(FEEDBACK_CONFIG.formUrl, '_blank', 'noopener,noreferrer')` 打开飞书多维表格收集表单（线上版与离线单文件 `CHU-World.html` 均统一跳往同一飞书表单！）；
          - 若 `FEEDBACK_CONFIG.formUrl` 暂为空（作者尚未填入链接），自动提示 `已复制 Bug 内容（飞书表单链接待配置）` 并仍支持完整拍照/录屏/复制/保存流程。
- **验收**：拍照高清非黑屏、录屏 30s 可回放、「完成/重拍(重录)」闭环顺畅、`+` 追加本地图/视频正常；「一键复制 Bug 内容」在 `https:` 与 `file://` 均 100% 成功；「一键复制附件」对图片可直接在飞书表单 `Ctrl+V` 粘贴（不支持剪贴板写图或视频附件时自动平滑下载保存）；点击主按钮在新标签页打开飞书多维表格表单且全程零海外请求。

---

### T17 & T18 · 全量专项单元测试、离线单文件重打与项目文档同步
- **精确执行步骤**：
  1. **同步更新全部 5 处既有单测契约（防止必红回归）**：
     - `tests/unit/round4_experience.test.js:201-202`（`BUS_COUNT === 5`、`mgr.buses.length === 5`）；
     - `tests/unit/round6_life_and_hijack.test.js:304, 324`（`SHUTTLE_SCHEDULE.BUS_COUNT` 模拟小白与绘制断言）；
     - `tests/unit/round9_fix_r1.test.js:235-248`（更新为校验汽车撞步行 NPC 产生 `hitActors` 与轻度减速、建筑仍刚性拦截）；
     - `tests/unit/round3_controls.test.js:168-174, 186, 196`（`L170` 改正向校验 `requestPointerLock` 与降级保护且不用 `edgeTurnRate`、`L186` `#cursor-hint-banner` 改正向断言 `toContain`，若删 `.directory-detail` 同步保响应式高度约束）；
     - `tests/unit/ui_smoke.test.js:7-11`（校验 `#quick-nav` 4 键含 `feedback` 且无独立 `search`/`#directory-modal`）。
     - 核对首屏回归的骑行人数与猫咪数量，Stage 1 基准为 120 名骑行师生、56 只校园猫咪。
  2. **补充 `main.js` `getPublicState()` 埋点与新增专项单测**（如 `tests/unit/round10_polish.test.js`）：
     - 在 `getPublicState()` 补充暴露 `airborne`、`stuntInvincible`、`vehicleStuck`、`feedbackOpen` 便于自动化断言；
     - 专项单测完整覆盖：
       - `T00` 原生 Pointer Lock 无限自由视角（含 `unadjustedMovement` 降级、首 2 帧毛刺滤波、弹窗/Alt 释放与未锁定边缘软兜底）；
       - `T01` 小白车 `BUS_COUNT === 5`；
       - `T02` & `T02b` 跨 24 个 spec 的马路孤立单车过滤（不误删车棚混停单车）、15s/15m 归位（含召唤 7MA 与抢车弃车回归），以及全校相邻静态/增补单车与电动车 `|dot(rowDir, bikeFwd)| < 0.35` 严格并排断言（0 首尾相接）；
       - `T03` / `T03b` / `T03c` 200+ NPC 样本年级/学院/人设零错配 + 无「电子与控制工程学院」与 `B1` 台词残留；步行 NPC 人行道权重与路肩偏移验证（稳守 `max 60m cell <= 18`、`occupied >= 80`、`inWater === 0 && inBuilding === 0`）；双体育场跑道椭圆精确落于鸿翔/朝晖体育场且 0 跑步 NPC 落入公路学院/朝晖 12 号公寓；
       - `T04`/`T05`/`T05b` 23 号楼 `D23A`/`D23B` 均有 `1F`（不被 `extraStops` 覆盖）、东门进 1F、门厅跨座无闪退、门厅屋顶 `z=5m` 不进楼且允许越边走落、开放建筑 OSM ID 匹配不误瞬移、`LIB` 2F/`WX2`/`GYM` 挑空不被误判为露天屋顶、`buildings.length >= 115`；**全校空气墙巡检单测**（修远湖景观桥 `[586]` 全段 25 点双向 0 阻挡、修远湖亲水台阶 `[595]` 0 阻挡、明远湖折廊 0 阻挡、三大湖开阔湖心 `dryDeckZ === null` 防“水上漂”、桥头不误触发游泳）；
       - `T06`/`T07`/`T08`/`T08b` 鸿渐园入口 12 棵阻路树清理（保留灯柱/长凳/单车）、修远/树蕙园地板与色差修复（保留 `.name` 与 BVH 楼板）、`[511]` 7-11 楼梯 2 根灯管清零且店内 2 根 `48 tris` 完整保留、`[66] WH1` 北门洞黑背板（`rgb(81,79,80)`/`rgb(71,83,98)`）非退化面数为 `0`；
       - `T09`/`T10`/`T10b` 1951 瑞幸咖啡 BVH 墙体隔离 + `sites.length === 130` 守恒、4 处 75 周年校庆地标坐标 0 撞树 0 占路且含图书馆门口、全校全部浇水锚点 100% 落于真实绿植/花坛附近（`dist <= 1.0m` 且无空石板假点）；
       - `T11`/`T12`/`T12b`/`T12c`/`T12d` 汽车试验场物理坡道平滑高程、`[579]` `wallOut` 为 0、4 类载具（含小白与 `X` 键无敌车）爬坡抛物线与普通 vs Shift 距离/高度断言、3 正交无敌标志互不串扰、多圆出障保护、第三人称特写 vs 第一人称座舱 `pitch` 同步、卡死 3s（排除静止打方向与乘客观光）触发提示与 `R` 键智能复位（含 `allowOutsideBoundary: true`）、汽车/小白 1P 双指针/Pointer Lock 统一接管与拖拽回正、开车/无敌车/小白撞步行 NPC 动作与小白豁免候车同学、电动车松开 Shift 同帧取消 `boosting`、以及全校 8 大构型品牌车 3D 阶梯物理模型（支持跳跃踩引擎盖/风挡斜坡/车顶、飞行平稳落车顶、车顶自由走下、车辆互撞仍全高拦截）；
       - `T13`–`T16` 大地图整合搜索（含 `focusSearch` 与 3 参 `onEnterIndoor` 进档口）、顶部毛玻璃提示条与 `!photoHidden` Esc 优先级、`v2.0.0` 日志精简结构（`date: '2.0版'`）、反馈模块飞书多维表格表单配置、一键复制 Bug 文本、剪贴板复制图片/降级保存附件与录屏条 `#hud` 外层级。
  3. **最终构建与验收** 按第 0.1 节重新打包、运行全量单测和 `npm run test:e2e`，验证三个本地入口。
  4. **四阶段全部完成后统一整理文档**
     - **`README.md`** 面向玩家，简述项目、[在线入口](https://codevoyager-docx.github.io/CHU-World/)、离线 HTML、Windows 和 macOS 启动步骤、常用按键及必要环境。用短段落和一张按键表说明最终玩法，避免逐项罗列开发过程。
     - **`项目开发介绍与规范.md`** 面向二次开发者，说明目录与模块职责、启动和渲染流程、输入与弹窗状态、坐标和物理约定、只读资产、碰撞与楼层、NPC 和资源释放、测试命令及打包发布流程。标注核心源码与测试路径，更新实际测试数量。
     - 常见 Bug 按「现象 → 复现步骤 → 原因 → 修复要点 → 回归用例」记录。至少覆盖指针锁丢失、23 号楼跨座与屋顶瞬移、桥面误判入水、网格裁剪与 BVH 不一致、坡道穿模和视角、反馈附件兼容、启动器打开旧构建等实际问题。保留场景修复中的关键参数和验证方法。
     - 开发规范另需补充原生 Pointer Lock 与并发竞态防护、23 号楼粗糙多边形拆解与屋顶防瞬移经验、汽车试验场坡道与无敌不穿坡道规范、7-11 灯管与鸿远一区黑墙裁剪公式、树蕙园暗灰补洞防留洞经验、1951 瑞幸/肯德基隔离规范、鸿渐园入口清障、全校真实绿植浇水网格抽样与飞书反馈模块架构，并更新最新单测文件/用例数。
  5. **最终发布 GitHub Pages**
     - 从 `CodeVoyager-docx/CHU-World` 已合入四阶段成果的最终版本发布。确认 `origin` 指向该仓库，获取最新 `gh-pages`，确认 `package.json` 包含 `deploy` 后运行 `npm run deploy`，仅将生产站点发布到 `gh-pages`。
     - 等待 Pages 构建完成，访问 <https://codevoyager-docx.github.io/CHU-World/>，核对首页引用的 JS/CSS 与最终构建、资源加载及四阶段代表功能。记录发布提交与验证结果。仅生成离线 HTML 不会更新网站。

---

## 三、每阶段执行完毕汇报格式（AI 遵循）

每个 Stage 完成后简明汇报：
1. 本阶段完成任务列表（`Txx`）与改动文件；
2. 汇报构建、单测及回归结果，列出本阶段生成的 `CHU-World.html`、Windows 和 macOS 启动验证结果，注明未实测项。
3. Stage 4 另报两份文档和 Pages 发布结果。若飞书匿名表单地址仍缺失，注明待配置项。填写 `FEEDBACK_CONFIG.formUrl` 后重新执行本地交付与线上发布流程。
