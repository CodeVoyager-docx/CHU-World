/**
 * CHU-World v4 程序化校园补强（100% 不修改原始只读 HTML 资产）：
 * 1) 图三：明远湖折廊东西两侧栏杆无损内存开洞 + 6 级浅灰花岗岩踏步台阶与暖木扶手
 * 2) 图四：明远教学楼 A 栋临湖首层「明远创客咖啡」室外店面（招牌/雨棚/外摆桌椅/黑板立牌）与可进入室内咖啡馆
 * 3) 在教学楼/食堂/宿舍/1951/操场/明远湖边增补 160+ 辆高精度共享单车与电动单车（复用原版模板）
 */
import * as THREE from 'three';

export const MAKER_CAFE_META = Object.freeze({
  id: 'MAKER_CAFE',
  name: '明远创客咖啡',
  group: '商业街',
  category: 'commercial',
  x: -121.5,
  y: -71.8,
  z: 0,
  floors: 1,
  outside: [-121.5, -76.5, 0],
  note: '明远教学楼 A 栋临湖首层创客咖啡空间 · 桂花拿铁、创客路演与湖景外摆座椅。',
  polygon: [[[-128.5, -74.6], [-114.5, -74.6], [-114.5, -68.5], [-128.5, -68.5]]],
});

/**
 * 纯内存剔除明远湖折廊（MESH[585]）东西两侧新台阶开口处的护栏三角面。
 * 经 3D 顶点毫米级实测：
 * - 廊面 X ∈ [-135.35, -131.57]
 * - 西护栏 X ≈ -135.00，东护栏 X ≈ -131.75
 * - 护栏高度 Z ∈ [1.24, 1.68]（保留 Z > 2.15 屋檐和立柱上部）
 */
export function carveCorridorStairOpenings(spec, xyz, ind) {
  if (!spec?.name?.includes('折廊')) return ind;
  const c = spec.c ?? [0, 0, 0];
  const t0 = spec.t?.[0] ?? [0, 0, 0, 0, 1, 1, 1];
  const ang = Number(t0[3]) || 0;
  const cs = Math.cos(ang), sn = Math.sin(ang);
  const sx = t0[4] ?? 1, sy = t0[5] ?? 1, sz = t0[6] ?? 1;
  const px = (t0[0] ?? 0) + c[0] * sx * cs - c[1] * sy * sn;
  const py = (t0[1] ?? 0) + c[0] * sx * sn + c[1] * sy * cs;
  const pz = (t0[2] ?? 0) + c[2] * sz;

  const isInOpening = (i0, i1, i2) => {
    const ax = sx * cs * xyz[i0] - sy * sn * xyz[i0 + 1] + px;
    const ay = sx * sn * xyz[i0] + sy * cs * xyz[i0 + 1] + py;
    const az = sz * xyz[i0 + 2] + pz;
    const bx = sx * cs * xyz[i1] - sy * sn * xyz[i1 + 1] + px;
    const by = sx * sn * xyz[i1] + sy * cs * xyz[i1 + 1] + py;
    const bz = sz * xyz[i1 + 2] + pz;
    const cx = sx * cs * xyz[i2] - sy * sn * xyz[i2 + 1] + px;
    const cy = sx * sn * xyz[i2] + sy * cs * xyz[i2 + 1] + py;
    const cz = sz * xyz[i2 + 2] + pz;
    const minX = Math.min(ax, bx, cx), maxX = Math.max(ax, bx, cx);
    const minY = Math.min(ay, by, cy), maxY = Math.max(ay, by, cy);
    const minZ = Math.min(az, bz, cz), maxZ = Math.max(az, bz, cz);
    // 仅裁剪栏杆高度段 (0.95..2.15)，保留屋檐/立柱上部；用 AABB 相交确保跨台阶的长横栏也被彻底切开！
    if (minZ < 0.95 || maxZ > 2.15) return false;
    if (maxY < -79.45 || minY > -76.35) return false;
    if (maxY - minY > 8.0) return false; // 保护超大屋面结构
    const hitWest = maxX >= -135.55 && minX <= -134.55;
    const hitEast = maxX >= -132.45 && minX <= -131.40;
    return hitWest || hitEast;
  };

  // 将开口栏杆三角面索引退化为同点 (0,0,0) 安全隐藏，不破坏 spec.cuts 边界
  const out = ind.slice();
  for (let i = 0; i + 2 < out.length; i += 3) {
    if (isInOpening(out[i] * 3, out[i + 1] * 3, out[i + 2] * 3)) {
      out[i + 1] = out[i];
      out[i + 2] = out[i];
    }
  }
  return out;
}

function makeSignTexture(title, subtitle, opts = {}) {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = opts.width ?? 1024;
  c.height = opts.height ?? 256;
  const ctx = c.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = opts.bg ?? '#241c18';
  ctx.fillRect(0, 0, c.width, c.height);

  // 精致暖金边框
  ctx.strokeStyle = opts.accent ?? '#d7a86b';
  ctx.lineWidth = 10;
  ctx.strokeRect(14, 14, c.width - 28, c.height - 28);

  // 咖啡杯简化图标
  const ix = 112;
  ctx.fillStyle = opts.accent ?? '#e6bb80';
  ctx.fillRect(ix - 28, 92, 56, 56);
  ctx.fillRect(ix + 28, 102, 16, 30);
  ctx.fillStyle = opts.bg ?? '#241c18';
  ctx.fillRect(ix + 28, 110, 8, 14);
  ctx.fillStyle = '#f8e6c8';
  ctx.fillRect(ix - 34, 152, 68, 8);
  // 热气
  ctx.fillRect(ix - 14, 62, 6, 22);
  ctx.fillRect(ix + 6, 56, 6, 28);

  ctx.fillStyle = '#fff8ee';
  ctx.font = '800 88px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(title, 188, 104);

  ctx.fillStyle = opts.accent ?? '#e6bb80';
  ctx.font = '700 32px -apple-system, "PingFang SC", Arial, sans-serif';
  ctx.fillText(subtitle, 192, 178);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeMenuBoardTexture() {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 384; c.height = 512;
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  ctx.fillStyle = '#1d2226';
  ctx.fillRect(0, 0, 384, 512);
  ctx.strokeStyle = '#c89b62';
  ctx.lineWidth = 14;
  ctx.strokeRect(12, 12, 360, 488);
  ctx.fillStyle = '#f6d598';
  ctx.font = '800 38px "PingFang SC", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('今日特调', 192, 78);
  ctx.fillStyle = '#ffffff';
  ctx.font = '600 28px "PingFang SC", sans-serif';
  const rows = [
    '渭水桂花拿铁  ¥18',
    '明远手冲美式  ¥15',
    '创客海盐焦糖  ¥20',
    '抹茶星冰乐    ¥22',
    '彩虹桥冷萃    ¥19',
    '手工曲奇/可颂 ¥12',
  ];
  rows.forEach((line, i) => ctx.fillText(line, 192, 152 + i * 54));
  ctx.fillStyle = '#a8c6c0';
  ctx.font = '600 22px "PingFang SC", sans-serif';
  ctx.fillText('欢迎进店自习 · 路演 · 聊天', 192, 462);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** 创建图三明远湖折廊东西两侧实心接地 6 级浅灰花岗岩踏步台阶与暖木扶手（毫米级咬合廊面，零悬空零缝隙）。 */
function buildMingyuanCorridorStairs(group) {
  const stoneMat = new THREE.MeshStandardMaterial({ color: 0xc9c6be, roughness: 0.78, metalness: 0.04 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0xded9cf, roughness: 0.72, metalness: 0.04 });
  const railMat = new THREE.MeshStandardMaterial({ color: 0x6f513b, roughness: 0.65, metalness: 0.08 });
  const postMat = new THREE.MeshStandardMaterial({ color: 0xbcb7ad, roughness: 0.74 });

  const buildStairSide = (startX, dirX, label) => {
    const stairGrp = new THREE.Group();
    stairGrp.name = label;
    const steps = 6;
    const totalRun = 2.45;
    const totalRise = 0.96;
    const stepRun = totalRun / steps;
    const stepRise = totalRise / steps;
    const width = 3.0;
    const centerY = -77.9;
    const baseDepth = 0.25; // 向下扎入地面 0.25m，彻底根治任何坡地/草缘悬空

    for (let i = 0; i < steps; i++) {
      const topZ = (i + 1) * stepRise;
      const boxH = topZ + baseDepth;
      const sx = startX + dirX * (i * stepRun + stepRun * 0.5);
      const step = new THREE.Mesh(new THREE.BoxGeometry(stepRun + 0.08, width, boxH), stoneMat);
      step.position.set(sx, centerY, topZ - boxH * 0.5);
      stairGrp.add(step);

      // 踏步前沿亮边方便识别
      const lip = new THREE.Mesh(new THREE.BoxGeometry(0.06, width, 0.024), trimMat);
      lip.position.set(sx - dirX * (stepRun * 0.45), centerY, topZ + 0.004);
      stairGrp.add(lip);

      // 两侧实心阶梯状挡墙（完全接地至 -0.25m，彻底删除旧版斜歪 curb）
      for (const side of [-1, 1]) {
        const ry = centerY + side * (width * 0.5 + 0.09);
        const curbH = topZ + 0.14 + baseDepth;
        const curb = new THREE.Mesh(new THREE.BoxGeometry(stepRun + 0.08, 0.18, curbH), trimMat);
        curb.position.set(sx, ry, topZ + 0.14 - curbH * 0.5);
        stairGrp.add(curb);
      }
    }

    // 两侧垂直立柱与精准倾斜对齐的暖木扶手
    for (const side of [-1, 1]) {
      const ry = centerY + side * (width * 0.5 + 0.09);
      for (const frac of [0.06, 0.94]) {
        const px = startX + dirX * (totalRun * frac);
        const pzTop = totalRise * frac + 0.92;
        const postH = pzTop + baseDepth;
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.11, postH), postMat);
        post.position.set(px, ry, pzTop - postH * 0.5);
        stairGrp.add(post);
      }

      const slopeLen = Math.hypot(totalRun, totalRise);
      const handrail = new THREE.Mesh(new THREE.BoxGeometry(slopeLen + 0.14, 0.08, 0.065), railMat);
      handrail.position.set(startX + dirX * (totalRun * 0.5), ry, totalRise * 0.5 + 0.92);
      handrail.rotation.y = dirX > 0 ? -Math.atan2(totalRise, totalRun) : Math.atan2(totalRise, totalRun);
      stairGrp.add(handrail);
    }

    group.add(stairGrp);
  };

  // 西侧台阶：x = -137.70 -> -135.25（与 -135.30 折廊西缘无缝咬合）
  buildStairSide(-137.70, 1, '明远湖折廊西侧花岗岩台阶');
  // 东侧台阶：x = -129.20 -> -131.65（与 -131.60 折廊东缘无缝咬合）
  buildStairSide(-129.20, -1, '明远湖折廊东侧花岗岩台阶');

  // 接续西侧石板小路至西台阶脚
  const patch = new THREE.Mesh(new THREE.BoxGeometry(2.6, 3.0, 0.22), trimMat);
  patch.position.set(-138.9, -77.9, -0.09);
  group.add(patch);
}

/** 创建图四「明远创客咖啡」室外店面与可进入室内咖啡馆。 */
function buildMakerCafe(group, collision) {
  const cafe = new THREE.Group();
  cafe.name = '明远创客咖啡';

  const cx = -121.5;
  const frontY = -74.55;
  const backY = -68.6;
  const width = 13.8;
  const height = 4.2;

  const woodMat = new THREE.MeshStandardMaterial({ color: 0x7c5336, roughness: 0.68, metalness: 0.04 });
  const darkWoodMat = new THREE.MeshStandardMaterial({ color: 0x432b1c, roughness: 0.72 });
  const frameMat = new THREE.MeshStandardMaterial({ color: 0x26292e, roughness: 0.45, metalness: 0.35 });
  const creamMat = new THREE.MeshStandardMaterial({ color: 0xf4eadc, roughness: 0.78 });
  const floorMat = new THREE.MeshStandardMaterial({ color: 0xd9c2a6, roughness: 0.74 });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0xaed4e8, transparent: true, opacity: 0.32, roughness: 0.12, metalness: 0.25,
    side: THREE.DoubleSide,
  });

  // 室外木平台基座
  const deck = new THREE.Mesh(new THREE.BoxGeometry(width + 1.2, 8.6, 0.12), new THREE.MeshStandardMaterial({ color: 0x9b7a5a, roughness: 0.8 }));
  deck.position.set(cx, -73.0, 0.06);
  cafe.add(deck);

  // 室内温暖木地板
  const indoorFloor = new THREE.Mesh(new THREE.BoxGeometry(width, 5.95, 0.06), floorMat);
  indoorFloor.position.set(cx, (frontY + backY) * 0.5, 0.09);
  cafe.add(indoorFloor);

  // 背墙与两侧墙（包围咖啡馆室内）
  const backWall = new THREE.Mesh(new THREE.BoxGeometry(width, 0.28, height), creamMat);
  backWall.position.set(cx, backY, height * 0.5);
  const leftWall = new THREE.Mesh(new THREE.BoxGeometry(0.28, 6.0, height), creamMat);
  leftWall.position.set(cx - width * 0.5, (frontY + backY) * 0.5, height * 0.5);
  const rightWall = leftWall.clone();
  rightWall.position.x = cx + width * 0.5;
  cafe.add(backWall, leftWall, rightWall);

  // 正面落地黑框玻璃（留中央 2.6m 双开玻璃门洞）
  const glassW = 5.4;
  for (const side of [-1, 1]) {
    const gx = cx + side * (1.3 + glassW * 0.5);
    const pane = new THREE.Mesh(new THREE.BoxGeometry(glassW, 0.08, 3.1), glassMat);
    pane.position.set(gx, frontY, 1.65);
    cafe.add(pane);
    const mullion = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.14, 3.2), frameMat);
    mullion.position.set(gx, frontY, 1.65);
    cafe.add(mullion);
    const topBar = new THREE.Mesh(new THREE.BoxGeometry(glassW, 0.16, 0.14), frameMat);
    topBar.position.set(gx, frontY, 3.18);
    cafe.add(topBar);
  }
  // 门头横梁
  const doorHeader = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.18, 0.65), frameMat);
  doorHeader.position.set(cx, frontY, 2.95);
  cafe.add(doorHeader);
  // 双开玻璃门把手
  for (const dx of [-0.14, 0.14]) {
    const handle = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.18, 0.52), new THREE.MeshStandardMaterial({ color: 0xe3b874, metalness: 0.6, roughness: 0.3 }));
    handle.position.set(cx + dx, frontY - 0.12, 1.15);
    cafe.add(handle);
  }

  // 暖木格栅挑檐雨棚
  const canopy = new THREE.Mesh(new THREE.BoxGeometry(width + 0.8, 2.2, 0.24), darkWoodMat);
  canopy.position.set(cx, frontY - 0.95, 3.55);
  cafe.add(canopy);
  for (let x = -6.4; x <= 6.4; x += 0.8) {
    const slat = new THREE.Mesh(new THREE.BoxGeometry(0.12, 2.1, 0.08), woodMat);
    slat.position.set(cx + x, frontY - 0.95, 3.4);
    cafe.add(slat);
  }

  // 昼夜发光高清门头招牌「明远创客咖啡」
  const signTex = makeSignTexture('明远创客咖啡', 'MINGYUAN MAKER COFFEE · 咖啡 · 创客 · 自习', { bg: '#221a16', accent: '#ebb870' });
  const signMat = signTex
    ? new THREE.MeshStandardMaterial({ map: signTex, emissiveMap: signTex, emissive: 0xffe4b8, emissiveIntensity: 0.55, roughness: 0.4 })
    : new THREE.MeshStandardMaterial({ color: 0x221a16, emissive: 0xd7a86b, emissiveIntensity: 0.35 });
  const signBoard = new THREE.Mesh(new THREE.BoxGeometry(6.8, 0.2, 1.35), [
    darkWoodMat, darkWoodMat, darkWoodMat, darkWoodMat, darkWoodMat, signMat,
  ]);
  signBoard.position.set(cx, frontY - 1.92, 4.18);
  cafe.add(signBoard);

  // 门口特调黑板立牌
  const menuTex = makeMenuBoardTexture();
  const menuMat = menuTex
    ? new THREE.MeshStandardMaterial({ map: menuTex, emissiveMap: menuTex, emissive: 0xfff0d0, emissiveIntensity: 0.18, roughness: 0.7 })
    : new THREE.MeshStandardMaterial({ color: 0x1d2226 });
  const menuStand = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.08, 1.05), [
    darkWoodMat, darkWoodMat, darkWoodMat, darkWoodMat, darkWoodMat, menuMat,
  ]);
  menuStand.position.set(cx + 2.45, frontY - 1.25, 0.62);
  menuStand.rotation.x = -0.16;
  menuStand.rotation.z = -0.18;
  cafe.add(menuStand);

  // 3 组临湖遮阳伞外摆咖啡桌椅 + 碰撞注册
  const umbrellaMat = new THREE.MeshStandardMaterial({ color: 0xf4ead8, roughness: 0.85, side: THREE.DoubleSide });
  const tableTopMat = new THREE.MeshStandardMaterial({ color: 0xa47148, roughness: 0.65 });
  const outdoorPositions = [cx - 4.8, cx - 1.8, cx + 4.8];
  outdoorPositions.forEach((tx, idx) => {
    const ty = frontY - 2.35;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.045, 2.35, 10), frameMat);
    pole.rotation.x = Math.PI / 2;
    pole.position.set(tx, ty, 1.18);
    const tableTop = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.62, 0.06, 16), tableTopMat);
    tableTop.rotation.x = Math.PI / 2;
    tableTop.position.set(tx, ty, 0.76);
    const umb = new THREE.Mesh(new THREE.ConeGeometry(1.38, 0.42, 8), umbrellaMat);
    umb.rotation.x = Math.PI / 2;
    umb.position.set(tx, ty, 2.35);
    cafe.add(pole, tableTop, umb);

    // 两把原木椅子
    for (const side of [-1, 1]) {
      const chair = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.42, 0.46), woodMat);
      chair.position.set(tx + side * 0.88, ty, 0.25);
      cafe.add(chair);
    }
    collision?.setObstacle?.(`cafe-table-${idx}`, tx, ty, 0.95, true, 'prop');
  });

  // 室内吧台、咖啡机、创客书墙与讨论桌
  const counter = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.95, 1.05), darkWoodMat);
  counter.position.set(cx + 2.8, backY + 1.35, 0.56);
  const counterTop = new THREE.Mesh(new THREE.BoxGeometry(5.75, 1.08, 0.08), creamMat);
  counterTop.position.set(cx + 2.8, backY + 1.35, 1.1);
  const espresso = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.52, 0.48), new THREE.MeshStandardMaterial({ color: 0xc0c6ce, metalness: 0.75, roughness: 0.25 }));
  espresso.position.set(cx + 2.1, backY + 1.3, 1.38);
  const pastry = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.58, 0.58), glassMat);
  pastry.position.set(cx + 4.1, backY + 1.32, 1.4);
  cafe.add(counter, counterTop, espresso, pastry);

  // 室内暖光氛围点光源（夜间与室内清晰柔和）
  const warmLights = [];
  for (const lx of [cx - 3.6, cx + 3.0]) {
    const pt = new THREE.PointLight(0xffd79e, 14, 18, 1.8);
    pt.position.set(lx, -71.8, 3.0);
    cafe.add(pt);
    warmLights.push(pt);
  }
  // 门口壁灯发光球
  const bulbMat = new THREE.MeshStandardMaterial({ color: 0xffe4ad, emissive: 0xffc966, emissiveIntensity: 0.8 });
  for (const bx of [cx - 5.2, cx, cx + 5.2]) {
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 10), bulbMat);
    bulb.position.set(bx, frontY - 1.5, 3.25);
    cafe.add(bulb);
  }

  // 创客白板与书架
  const board = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.1, 1.4), new THREE.MeshStandardMaterial({ color: 0xf7fafc, roughness: 0.35 }));
  board.position.set(cx - 3.2, backY + 0.22, 1.85);
  const shelf = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.42, 2.35), woodMat);
  shelf.position.set(cx - 6.3, backY + 0.38, 1.2);
  shelf.rotation.z = 0;
  cafe.add(board, shelf);

  // 室内 4 组木质卡座/电脑桌
  for (const [tx, ty] of [[cx - 4.4, -72.0], [cx - 4.4, -70.0], [cx - 1.2, -71.8], [cx + 4.4, -72.2]]) {
    const t = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.78, 0.74), tableTopMat);
    t.position.set(tx, ty, 0.42);
    cafe.add(t);
  }

  group.add(cafe);
  return {
    cafe,
    signMat,
    bulbMat,
    warmLights,
    setNight(night) {
      signMat.emissiveIntensity = night ? 1.15 : 0.48;
      bulbMat.emissiveIntensity = night ? 2.2 : 0.5;
      for (const l of warmLights) l.intensity = night ? 28 : 10;
    },
  };
}

// 仅在真正开阔的广场边缘停放增补单车 & 电动单车（彻底移除滋兰苑门口与 1951 商业街马路边的重合横堵点位！）
const EXTRA_VEHICLE_CLUSTERS = [
  { x: -162, y: -20, count: 10, dir: 0, kind: 'mixed' },    // 明远 A 北开阔广场
  { x: -215, y: 12, count: 10, dir: 0, kind: 'ebike' },     // 修远三区南
  { x: -188, y: 108, count: 10, dir: Math.PI / 2, kind: 'mixed' }, // 修远二区东
  { x: -492, y: -62, count: 12, dir: 0, kind: 'ebike' },    // 鸿远教学楼前
  { x: 468, y: 26, count: 10, dir: 0, kind: 'mixed' },      // 树蕙园南远端广场
  { x: -910, y: 66, count: 10, dir: 0, kind: 'ebike' },     // 采芹苑南西侧广场
  { x: -1028, y: -96, count: 12, dir: 0, kind: 'mixed' },   // 乾健体育馆广场
  { x: -78, y: -90, count: 8, dir: Math.PI / 2, kind: 'mixed' }, // 明远湖东路
  { x: 34, y: 50, count: 10, dir: 0, kind: 'ebike' },       // 图书馆东远侧
  { x: 24, y: -210, count: 10, dir: 0, kind: 'mixed' },     // 南门内广场东
];

function addExtraParkedFleet(renderer, collision, elevation = null) {
  const templates = [...(renderer?.vehicleRegistry?.bikeTemplates?.values?.() ?? [])];
  if (!templates.length) return 0;
  const bikeTpls = templates.filter(t => !t.isEbike);
  const ebikeTpls = templates.filter(t => t.isEbike);
  const blueBike = bikeTpls.find(t => t.key?.includes('blue')) ?? bikeTpls[0] ?? templates[0];
  const ePool = ebikeTpls.length ? ebikeTpls : [blueBike];
  const bPool = [blueBike]; // 全部共享单车统一为小蓝 7MA 共享单车

  const existingBikes = renderer.vehicleRegistry.bikes ?? [];
  const placed = existingBikes.map(b => [b.x, b.y]);
  const isTooClose = (x, y, minDist = 1.6) => {
    const md2 = minDist * minDist;
    for (let k = 0; k < placed.length; k++) {
      const dx = x - placed[k][0];
      const dy = y - placed[k][1];
      if (dx * dx + dy * dy < md2) return true;
    }
    return false;
  };

  // 按模板分组批量 InstancedMesh（零 DrawCall 膨胀）
  const batches = new Map();
  let added = 0;

  for (const cl of EXTRA_VEHICLE_CLUSTERS) {
    for (let i = 0; i < cl.count; i++) {
      const offset = (i - (cl.count - 1) * 0.5) * 1.38;
      const rx = cl.x + Math.cos(cl.dir) * offset;
      const ry = cl.y + Math.sin(cl.dir) * offset;
      const safe = collision?.findNearestSafeGround?.(rx, ry, 2.2);
      if (!safe) continue;
      // 严防与既有车队重合叠放、严防进草丛、严防贴建筑门洞过近
      if (collision?.isInGrass?.(safe.x, safe.y, 0.8)) continue;
      if (!collision?.isSafe?.(safe.x, safe.y, 3.6, { ignoreObstacles: true })) continue;
      if (isTooClose(safe.x, safe.y, 1.55)) continue;
      const heading = cl.dir + Math.PI * 0.5;
      const gz = elevation?.sample?.(safe.x, safe.y, 0) ?? 0;
      const pickEbike = cl.kind === 'ebike' ? (i % 3 !== 0) : (i % 2 === 1);
      const tpl = pickEbike ? ePool[i % ePool.length] : bPool[i % bPool.length];
      if (!batches.has(tpl.key)) batches.set(tpl.key, { tpl, entries: [] });
      batches.get(tpl.key).entries.push({ x: safe.x, y: safe.y, z: gz, heading, isEbike: Boolean(tpl.isEbike) });
      placed.push([safe.x, safe.y]);
      added++;
    }
  }

  const tmp = new THREE.Matrix4();
  const qRot = new THREE.Quaternion();
  const euler = new THREE.Euler();
  const posVec = new THREE.Vector3();
  const scaleVec = new THREE.Vector3(1, 1, 1);
  const rotatedOffset = new THREE.Vector3();

  for (const { tpl, entries } of batches.values()) {
    const n = entries.length;
    if (!n) continue;
    const mesh = new THREE.InstancedMesh(tpl.geometry, tpl.material, n);
    mesh.name = `增补 · ${tpl.name}`;
    mesh.frustumCulled = false;
    mesh.matrixAutoUpdate = false;
    mesh.matrixWorldAutoUpdate = false;
    const attr = new THREE.InstancedBufferAttribute(new Float32Array(n * 16), 16);
    attr.setUsage(THREE.DynamicDrawUsage);
    mesh.instanceMatrix = attr;
    mesh.count = n;
    const c = tpl.center ?? [0, 0, 0];
    const localOffset = new THREE.Vector3(c[0], c[1], c[2]);

    for (let i = 0; i < n; i++) {
      const e = entries[i];
      euler.set(0, 0, -e.heading, 'ZXY');
      qRot.setFromEuler(euler);
      rotatedOffset.copy(localOffset).applyQuaternion(qRot);
      posVec.set(e.x + rotatedOffset.x, e.y + rotatedOffset.y, e.z + rotatedOffset.z);
      tmp.compose(posVec, qRot, scaleVec);
      attr.array.set(tmp.elements, i * 16);

      const id = `extra-${renderer.vehicleRegistry.originalBikeCount++}`;
      renderer.vehicleRegistry.bikes.push({
        id,
        kind: 'bike',
        isEbike: e.isEbike,
        name: e.isEbike ? '校园电动单车' : '7MA 共享单车',
        isBlue: !e.isEbike,
        isAssist: tpl.isAssistBike,
        templateKey: tpl.key,
        x: e.x,
        y: e.y,
        z: e.z,
        heading: e.heading,
        scale: 1,
        mesh,
        slotIndex: i,
        homeMatrix: new Float32Array(tmp.elements),
        occupied: false,
      });
    }
    attr.needsUpdate = true;
    renderer.scene.add(mesh);
  }
  return added;
}

/** 精建教学楼明亮铝合金双开玻璃大门（替代原资产中黑漆漆无细节的大门占位板）。 */
function buildTeachingGlassEntrances(group) {
  const frameMat = new THREE.MeshStandardMaterial({ color: 0xbac4cf, metalness: 0.62, roughness: 0.28 });
  const darkTrim = new THREE.MeshStandardMaterial({ color: 0x3b4858, metalness: 0.45, roughness: 0.4 });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0xb7dcf2, transparent: true, opacity: 0.36, roughness: 0.1, metalness: 0.22,
    emissive: 0x8cc2e8, emissiveIntensity: 0.22, side: THREE.DoubleSide,
  });
  const handleMat = new THREE.MeshStandardMaterial({ color: 0xe6edf5, metalness: 0.85, roughness: 0.18 });
  const canopyMat = new THREE.MeshStandardMaterial({ color: 0xeef3f8, roughness: 0.55 });
  const lightMat = new THREE.MeshBasicMaterial({ color: 0xfff6dc });

  const entrances = [
    // WH1 鸿远教学楼一区 北主门（长安都柏林国际交通学院，实测中心 x=-504.3, y=-75.5）与南主门
    { x: -504.3, y: -75.5, yaw: Math.PI, width: 5.2, name: '鸿远一区·明亮玻璃大门(北)' },
    { x: -506.0, y: -127.0, yaw: 0, width: 4.8, name: '鸿远一区·明亮玻璃大门(南)' },
    // WH2 鸿远教学楼二区 主门
    { x: -506.0, y: -162.5, yaw: 0, width: 4.6, name: '鸿远二区·明亮玻璃大门' },
  ];

  for (const e of entrances) {
    const g = new THREE.Group();
    g.name = e.name;
    g.position.set(e.x, e.y, 0.2);
    g.rotation.z = e.yaw;

    const hw = e.width * 0.5;
    // 门厅亮白雨棚与底部暖白吸顶灯
    const canopy = new THREE.Mesh(new THREE.BoxGeometry(e.width + 1.4, 1.85, 0.18), canopyMat);
    canopy.position.set(0, -0.9, 3.65);
    const lightBar = new THREE.Mesh(new THREE.BoxGeometry(e.width * 0.65, 0.45, 0.05), lightMat);
    lightBar.position.set(0, -0.9, 3.54);
    g.add(canopy, lightBar);

    // 铝合金外框与顶部采光亮窗
    const postL = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.22, 3.55), frameMat);
    postL.position.set(-hw, 0, 1.78);
    const postR = postL.clone(); postR.position.x = hw;
    const midBar = new THREE.Mesh(new THREE.BoxGeometry(e.width + 0.16, 0.2, 0.12), frameMat);
    midBar.position.set(0, 0, 2.55);
    const topBar = midBar.clone(); topBar.position.z = 3.5;
    const transom = new THREE.Mesh(new THREE.BoxGeometry(e.width - 0.12, 0.06, 0.88), glassMat);
    transom.position.set(0, 0, 3.02);
    g.add(postL, postR, midBar, topBar, transom);

    // 双开通透玻璃门扇与不锈钢拉手
    for (const side of [-1, 1]) {
      const leafW = e.width * 0.46;
      const lx = side * (leafW * 0.5 + 0.03);
      const pane = new THREE.Mesh(new THREE.BoxGeometry(leafW, 0.06, 2.46), glassMat);
      pane.position.set(lx, 0, 1.24);
      const railBot = new THREE.Mesh(new THREE.BoxGeometry(leafW, 0.1, 0.18), darkTrim);
      railBot.position.set(lx, 0, 0.09);
      const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.68, 8), handleMat);
      handle.rotation.x = Math.PI / 2;
      handle.position.set(side * 0.22, -0.1, 1.12);
      g.add(pane, railBot, handle);
    }

    group.add(g);
  }
}

/** 为全校教学楼楼梯休息平台实测缺口补齐匹配的深灰金属三横杆护栏（图四：视觉与 BVH 碰撞严格对齐）。 */
function buildMissingStairGuardrails(group, guards = []) {
  if (!guards?.length) return;
  const railMat = new THREE.MeshStandardMaterial({ color: 0x3f4650, metalness: 0.45, roughness: 0.42 });
  const g = new THREE.Group();
  g.name = '教学楼楼梯平台补全护栏';
  for (const s of guards) {
    const dx = s.x1 - s.x0;
    const dy = s.y1 - s.y0;
    const len = Math.hypot(dx, dy);
    if (len < 0.35) continue;
    const mx = (s.x0 + s.x1) * 0.5;
    const my = (s.y0 + s.y1) * 0.5;
    const angle = Math.atan2(dy, dx);
    const holder = new THREE.Group();
    holder.position.set(mx, my, s.z);
    holder.rotation.z = angle;
    for (const rz of [0.28, 0.68, 1.08]) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(len, 0.055, 0.055), railMat);
      bar.position.set(0, 0, rz);
      holder.add(bar);
    }
    const postCount = Math.max(2, Math.round(len / 1.1) + 1);
    for (let i = 0; i < postCount; i++) {
      const px = -len * 0.5 + (len * i) / (postCount - 1);
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 1.12), railMat);
      post.position.set(px, 0, 0.56);
      holder.add(post);
    }
    g.add(holder);
  }
  group.add(g);
}

/** 修远教学楼三区（WX3）1F 开放式共享大厅（替代原堵路 lecture 教室，打通东门 → 大厅 → 南排教室与西侧楼梯）。 */
function buildWX3SharedLobby(group) {
  const g = new THREE.Group();
  g.name = '修远三区·1F共享大厅';

  // 明亮浅暖水磨石地坪（覆盖 x∈[-212.9, -203.2], y∈[25.6, 39.2]）
  const floorMat = new THREE.MeshStandardMaterial({ color: 0xebe6dc, roughness: 0.62 });
  const floor = new THREE.Mesh(new THREE.BoxGeometry(9.6, 13.4, 0.05), floorMat);
  floor.position.set(-208.1, 32.4, 0.33);
  g.add(floor);

  // 柔和顶部照明灯带
  const lightBarMat = new THREE.MeshBasicMaterial({ color: 0xfff8e6 });
  for (const ly of [28.8, 33.4, 37.6]) {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.32, 0.05), lightBarMat);
    bar.position.set(-208.1, ly, 3.68);
    g.add(bar);
  }
  const lobbyLight = new THREE.PointLight(0xfff6e3, 18, 18, 1.5);
  lobbyLight.position.set(-208.1, 33.2, 3.4);
  g.add(lobbyLight);

  // 简洁木质休息长椅（靠东侧与南侧布置，绝不阻挡中间通行与西向走廊）
  const woodMat = new THREE.MeshStandardMaterial({ color: 0xc29362, roughness: 0.64 });
  const legMat = new THREE.MeshStandardMaterial({ color: 0x3b424c, metalness: 0.55, roughness: 0.42 });
  const addBench = (bx, by, yaw) => {
    const b = new THREE.Group();
    b.position.set(bx, by, 0.35);
    b.rotation.z = yaw;
    const seat = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.52, 0.09), woodMat);
    seat.position.z = 0.44;
    const back = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.08, 0.44), woodMat);
    back.position.set(0, -0.22, 0.72);
    const legL = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.46, 0.42), legMat);
    legL.position.set(-0.85, 0, 0.21);
    const legR = legL.clone();
    legR.position.x = 0.85;
    b.add(seat, back, legL, legR);
    g.add(b);
  };
  addBench(-205.2, 27.6, Math.PI / 2);
  addBench(-205.2, 30.8, Math.PI / 2);

  // 共享大厅导览牌（朝北面向东门入内动线，清晰提示南排教室走廊与西侧楼梯）
  const signTex = makeSignTexture('修远三区 · 共享大厅', '← 西侧走廊：南排教室 / 西翼楼梯 2F–4F    ↑ 东侧入口', {
    width: 1024, height: 224, bg: '#1e3552', accent: '#7ec8ff',
  });
  const boardFrame = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.14, 1.3), legMat);
  boardFrame.position.set(-208.1, 26.2, 1.55);
  const standL = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.16, 1.0), legMat);
  standL.position.set(-209.3, 26.2, 0.82);
  const standR = standL.clone();
  standR.position.x = -206.9;
  g.add(boardFrame, standL, standR);
  if (signTex) {
    const face = new THREE.Mesh(
      new THREE.PlaneGeometry(3.0, 0.66),
      new THREE.MeshBasicMaterial({ map: signTex }),
    );
    face.rotation.x = Math.PI / 2;
    face.rotation.y = Math.PI;
    face.position.set(-208.1, 26.28, 1.62);
    g.add(face);
  }

  // 两盆简约大厅绿植（角落点缀）
  const potMat = new THREE.MeshStandardMaterial({ color: 0xe2dfd8, roughness: 0.72 });
  const leafMat = new THREE.MeshStandardMaterial({ color: 0x4c8c58, roughness: 0.78 });
  for (const [px, py] of [[-204.2, 26.1], [-211.9, 26.3]]) {
    const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.24, 0.56, 12), potMat);
    pot.rotation.x = Math.PI / 2;
    pot.position.set(px, py, 0.63);
    const bush = new THREE.Mesh(new THREE.DodecahedronGeometry(0.5, 0), leafMat);
    bush.position.set(px, py, 1.24);
    g.add(pot, bush);
  }

  group.add(g);
}

/** 修远二（WX2）几何补丁：填平已删除灰楼梯井洞口 + 自带楼梯门槛过渡条 + 2F–5F 两侧中庭护栏重建（中间楼梯口 [83.22, 88.68] 彻底敞开）。 */
function buildWX2Patches(group) {
  const g = new THREE.Group();
  g.name = '修远二区·楼板补丁与中庭护栏';
  const slabMat = new THREE.MeshStandardMaterial({ color: 0xe6e4db, roughness: 0.78 });
  const parapetMat = new THREE.MeshStandardMaterial({ color: 0xd8d3c6, roughness: 0.76 });
  const railMat = new THREE.MeshStandardMaterial({ color: 0x687176, metalness: 0.45, roughness: 0.42 });

  // 1F–5F 填平图二删除的灰楼梯井洞口（x∈[-266.87, -263.13], y∈[83.88, 90.12]）+ 自带楼梯入口门槛过渡条
  for (const z of [0.31, 4.42, 8.53, 12.63, 16.74]) {
    const holePatch = new THREE.Mesh(new THREE.BoxGeometry(3.84, 6.32, 0.22), slabMat);
    holePatch.position.set(-265.00, 87.00, z - 0.11);
    g.add(holePatch);

    for (const tx of [-260.70, -212.40]) {
      const threshold = new THREE.Mesh(new THREE.BoxGeometry(0.42, 5.46, 0.12), slabMat);
      threshold.position.set(tx, 85.95, z - 0.06);
      g.add(threshold);
    }
  }

  // 2F–5F 在西翼 (x=-260.87) 与东翼 (x=-212.23) 重建两侧保留段矮墙与三横杆护栏，中间 [83.22, 88.68] 彻底敞开供上下楼
  const sideSpans = [
    [79.20, 83.22],
    [88.68, 92.70],
  ];
  for (const z of [4.42, 8.53, 12.63, 16.74]) {
    for (const x of [-260.87, -212.23]) {
      for (const [y0, y1] of sideSpans) {
        const len = y1 - y0;
        const my = (y0 + y1) * 0.5;
        const wall = new THREE.Mesh(new THREE.BoxGeometry(0.24, len, 0.96), parapetMat);
        wall.position.set(x, my, z + 0.28);
        g.add(wall);
        for (const rz of [0.86, 1.02, 1.18]) {
          const bar = new THREE.Mesh(new THREE.BoxGeometry(0.06, len, 0.06), railMat);
          bar.position.set(x, my, z + rz);
          g.add(bar);
        }
        for (const py of [y0 + 0.06, my, y1 - 0.06]) {
          const post = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 0.44), railMat);
          post.position.set(x, py, z + 0.98);
          g.add(post);
        }
      }
    }
  }

  group.add(g);
}

/** 统一装配场景补强模块（折廊台阶、明远创客咖啡、明亮教学楼玻璃大门、修远三区共享大厅、修远二区补丁、补全楼梯护栏、额外单车/电动车）。 */
export function buildCampusAdditions(renderer, collision, elevation = null) {
  const scene = renderer?.scene;
  if (!scene) return null;
  const root = new THREE.Group();
  root.name = 'CHU-World 校园补强场景';
  buildMingyuanCorridorStairs(root);
  buildTeachingGlassEntrances(root);
  buildWX3SharedLobby(root);
  buildWX2Patches(root);
  buildMissingStairGuardrails(root, renderer?.bvhCollider?.getAddedStairGuards?.() ?? []);
  const cafeHandle = buildMakerCafe(root, collision);
  const extraVehicleCount = addExtraParkedFleet(renderer, collision, elevation);
  scene.add(root);

  return {
    root,
    cafeHandle,
    extraVehicleCount,
    setNight(night) {
      cafeHandle?.setNight?.(night);
    },
    dispose() {
      scene.remove(root);
    },
  };
}
