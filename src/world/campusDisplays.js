import * as THREE from 'three';
import { ANNIVERSARIES, LUCKIN, luckinPoint } from './constants.js';

const shopFloor = 0.31;
// 门槛坐标系下的中心 x/y、宽、深、高。视图、室内胶囊与室外车辆共用。
const fixtures = [
  [-0.22, 5.62, 7.95, 0.16, 4.32], // 肯德基一侧保留原有桌椅
  [-4.14, 2.82, 0.14, 5.6, 4.32],
  [-0.42, 3.68, 5.12, 0.78, 1.04],
  [-2.56, 0.04, 3.36, 0.09, 3.25],
  [2.56, 0.04, 3.36, 0.09, 3.25],
  [2.93, 0.56, 1.65, 0.48, 1.02],
];

export function buildLuckinBvhTriangles() {
  const triangles = [];
  for (const [x, y, w, d, h] of fixtures) {
    const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) =>
      luckinPoint(x + i * w / 2, y + j * d / 2, shopFloor));
    for (let i = 0; i < 4; i++) {
      const a = corners[i], b = corners[(i + 1) % 4];
      const c = [b[0], b[1], b[2] + h], e = [a[0], a[1], a[2] + h];
      triangles.push(...a, ...b, ...c, ...a, ...c, ...e);
    }
  }
  return new Float32Array(triangles);
}

function put(group, geo, mat, x, y, z) {
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(x, y, z);
  group.add(mesh);
  return mesh;
}

function box(group, mat, x, y, z, w, d, h) {
  return put(group, new THREE.BoxGeometry(w, d, h), mat, x, y, z);
}

function finish(color, metalness = 0.12) {
  return new THREE.MeshStandardMaterial({ color, metalness, roughness: 0.54 });
}

function lettering(ctx, text, x, y, font, width) {
  ctx.font = font + ' "Microsoft YaHei", "PingFang SC", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x, y, width);
}

function lightbox(width, height, draw) {
  if (typeof document === 'undefined') return finish(0xffffff);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  draw(ctx);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  return new THREE.MeshStandardMaterial({
    map, emissiveMap: map, emissive: 0xffffff, emissiveIntensity: 0.48, roughness: 0.82,
  });
}

function face(group, mat, x, y, z, w, h) {
  const plane = put(group, new THREE.PlaneGeometry(w, h), mat, x, y, z);
  plane.rotation.x = Math.PI / 2;
  return plane;
}

function drawLuckin(ctx) {
  ctx.fillStyle = '#0022ab';
  ctx.fillRect(0, 0, 2048, 256);
  ctx.fillStyle = ctx.strokeStyle = '#fff';
  ctx.lineWidth = 7;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.arc(302, 128, 101, 0, 2 * Math.PI);
  ctx.stroke();
  ctx.fill(new Path2D('M241 209 Q290 178 280 131 L250 112 Q265 103 287 114 L310 108 L327 126 L365 145 Q364 162 339 158 L314 152 Q307 177 343 217 Q292 241 241 209Z'));
  ctx.stroke(new Path2D('M301 120 Q258 87 279 48 M273 81 L251 65 M283 95 L301 70 M306 114 Q332 87 325 54 M325 86 L350 67'));
  ctx.fillStyle = '#0022ab';
  ctx.fillRect(312, 128, 9, 5);
  ctx.fillStyle = '#fff';
  lettering(ctx, 'luckin coffee', 866, 126, 'bold 162px', 846);
  lettering(ctx, '瑞幸咖啡', 1586, 133, 'bold 118px', 492);
}

function drawMenu(ctx) {
  ctx.fillStyle = '#f4f7ff';
  ctx.fillRect(0, 0, 1536, 384);
  ['生椰拿铁', '橙 C 美式', '酱香拿铁'].forEach((drink, i) => {
    const x = i * 512;
    ctx.fillStyle = ['#c1dbf3', '#ffe1ac', '#f8d8cd'][i];
    ctx.fillRect(x + 10, 10, 492, 364);
    ctx.fillStyle = '#082e84';
    lettering(ctx, drink, x + 256, 74, 'bold 58px', 400);
    ctx.fillStyle = '#fff';
    ctx.fillRect(x + 186, 139, 140, 14);
    ctx.fill(new Path2D('M' + (x + 192) + ' 160 h128 l-17 176 h-94Z'));
    ctx.fillStyle = ['#a9704f', '#f29827', '#943630'][i];
    ctx.fillRect(x + 198, 167, 116, 35);
    ctx.fillStyle = '#0022ab';
    lettering(ctx, 'luckin', x + 256, 257, 'bold 30px', 94);
  });
}

function buildLuckinCoffee(root, collision) {
  const shop = new THREE.Group();
  shop.name = '1951 · 瑞幸咖啡';
  shop.position.set(LUCKIN.x, LUCKIN.y, shopFloor);
  shop.rotation.z = LUCKIN.angle;
  root.add(shop);
  const plaster = finish(0xe6e5df), blue = finish(0x0022ab), white = finish(0xffffff);
  const steel = finish(0xb9c1c7, 0.58), black = finish(0x202534), oak = finish(0xc08c57);
  const sign = lightbox(2048, 256, drawLuckin);
  const menu = lightbox(1536, 384, drawMenu);
  const strip = new THREE.MeshBasicMaterial({ color: 0xffefca });
  fixtures.forEach(([x, y, w, d, h], i) => {
    const [wx, wy] = luckinPoint(x, y);
    collision?.setObbObstacle?.('luckin-' + i, wx, wy, w / 2, d / 2, -LUCKIN.angle, true, 'prop', 0, {
      min: shopFloor, max: shopFloor + h,
    });
    if (i === 3 || i === 4) return; // 原始玻璃保留
    box(shop, i === 5 ? oak : plaster, x, y, h / 2, w, d, h);
  });
  box(shop, blue, 0, -0.31, 3.93, 8.22, 0.46, 1.03);
  face(shop, sign, 0, -0.545, 3.93, 8.21, 1.02);
  face(shop, menu, -0.3, 5.51, 2.75, 5.04, 1.26);
  box(shop, blue, -0.42, 3.28, 0.55, 5.13, 0.04, 0.78);
  face(shop, sign, -0.42, 3.252, 0.55, 4.2, 0.52);
  box(shop, strip, -0.42, 3.25, 0.97, 5.12, 0.04, 0.035);
  box(shop, white, -0.42, 3.68, 1.055, 5.22, 0.88, 0.075);
  box(shop, oak, -0.2, 5.46, 1.23, 7.58, 0.14, 0.11);
  for (const x of [-2.6, 0, 2.6]) box(shop, strip, x, 2.7, 4.14, 2.36, 0.11, 0.06);

  // 双头咖啡机、杯架与打包袋
  box(shop, black, -2.36, 3.68, 1.15, 0.96, 0.5, 0.11);
  box(shop, steel, -2.36, 3.87, 1.39, 0.92, 0.13, 0.47);
  box(shop, steel, -2.36, 3.68, 1.59, 1, 0.52, 0.21);
  for (const x of [-2.58, -2.14]) {
    box(shop, black, x, 3.53, 1.44, 0.16, 0.19, 0.11);
    box(shop, black, x, 3.41, 1.59, 0.21, 0.04, 0.08);
  }
  for (let i = 0; i < 6; i++) {
    const cup = put(shop, new THREE.CylinderGeometry(0.062, 0.044, 0.15, 14),
      i % 2 ? white : blue, -0.61 + i * 0.16, 3.48, 1.17);
    cup.rotation.x = Math.PI / 2;
  }
  for (const x of [1.39, 1.78]) {
    box(shop, white, x, 3.59, 1.28, 0.31, 0.18, 0.37);
    box(shop, blue, x, 3.49, 1.27, 0.31, 0.025, 0.14);
    put(shop, new THREE.TorusGeometry(0.076, 0.012, 6, 18, Math.PI), blue, x, 3.59, 1.46).rotation.x = Math.PI / 2;
  }
  for (const x of [2.5, 3.35]) {
    box(shop, steel, x, 1.18, 0.36, 0.08, 0.08, 0.72);
    box(shop, black, x, 1.18, 0.035, 0.39, 0.39, 0.07);
    box(shop, blue, x, 1.18, 0.75, 0.44, 0.4, 0.09);
  }
  return [menu, sign];
}

// 由同心环、公路与桥塔线条构成校徽，印刷与镂空数字共用同一图案。
function seal(ctx, x, y, radius) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(radius / 100, radius / 100);
  ctx.strokeStyle = ctx.fillStyle = '#fff4dd';
  for (const r of [96, 78]) {
    ctx.lineWidth = r === 96 ? 5 : 2;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.lineWidth = 7;
  ctx.lineCap = 'round';
  ctx.stroke(new Path2D('M0 -68V42 M-46 31Q0 -102 46 31 M-28 11L0 -15L28 11 M-22 29L0 7L22 29 M-14 -54H14 M-12 -42H12'));
  lettering(ctx, '1951', 0, 55, 'bold 23px', 76);
  ctx.restore();
}

function drawAnniversary(ctx, rear = false) {
  const colors = ctx.createLinearGradient(0, 0, 1850, 1024);
  colors.addColorStop(0, '#741321');
  colors.addColorStop(0.53, '#bf1d27');
  colors.addColorStop(1, '#731322');
  ctx.fillStyle = colors;
  ctx.fillRect(0, 0, 2048, 1024);
  ctx.fillStyle = '#761421';
  ctx.fill(new Path2D('M0 805L1840 476L2048 720L1800 1024H0Z'));
  ctx.strokeStyle = '#e26453';
  ctx.lineWidth = 4;
  ctx.stroke(new Path2D('M0 805L1840 476L2048 720L1800 1024'));
  ctx.fillStyle = '#fffaf1';
  if (rear) {
    seal(ctx, 1280, 480, 154);
    lettering(ctx, "长安大学  ·  75 周年", 1280, 730, 'bold 100px', 1024);
    lettering(ctx, '1951    —    2026', 1280, 880, 'bold 58px', 990);
    return;
  }
  seal(ctx, 490, 224, 78);
  lettering(ctx, '长 安 大 学', 730, 201, 'bold 65px', 270);
  lettering(ctx, "CHANG’AN UNIVERSITY", 730, 266, 'bold 23px', 272);
  ctx.shadowColor = '#440208';
  ctx.shadowOffsetY = 8;
  ctx.shadowBlur = 7;
  lettering(ctx, '七十五载大道同行', 1015, 463, 'bold 124px', 1160);
  lettering(ctx, '奋进新程再攀高峰', 1130, 813, 'bold 128px', 1190);
}

function solid(group, shape, y, depth, mat) {
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth, bevelThickness: 0.012, bevelSize: 0.012, bevelSegments: 2, curveSegments: 24,
  });
  put(group, geo, mat, 0, y, 0).rotation.x = Math.PI / 2;
}

// 按斜切轮廓生成正反面 UV，背面单独排字。
function printPanel(group, shape, y, mat, back = false) {
  const geo = new THREE.ShapeGeometry(shape);
  const { uv, position } = geo.attributes;
  for (let i = 0; i < position.count; i++) {
    const u = (position.getX(i) + 2.08) / 5.28;
    uv.setXY(i, back ? 1 - u : u, (position.getY(i) - 0.25) / 2.56);
  }
  if (back) mat.side = THREE.BackSide;
  put(group, geo, mat, 0, y, 0).rotation.x = Math.PI / 2;
}

function anniversaryModel() {
  const group = new THREE.Group();
  const scarlet = finish(0xc81e1e), crimson = finish(0xa31922), gold = finish(0xffeac3, 0.32);
  gold.emissive.setHex(0xffe3b0);
  crimson.emissive.setHex(0xb91c1c);
  box(group, scarlet, 0, 0, 0.13, 8.8, 1.05, 0.3);
  box(group, new THREE.MeshBasicMaterial({ color: 0xffde9e }), 0, -0.497, 0.285, 8.51, 0.032, 0.012);

  const arch = new THREE.TorusGeometry(1.51, 0.24, 16, 72, Math.PI);
  put(group, arch, crimson, 1.61, 0.26, 1.43).rotation.x = Math.PI / 2;
  for (const x of [0.1, 3.12]) box(group, crimson, x, 0.26, 0.84, 0.48, 0.47, 1.18);
  const panel = new THREE.Shape();
  panel.moveTo(-2.08, 0.26).lineTo(-1.65, 2.8).lineTo(3.17, 1.53).lineTo(3.17, 0.26).closePath();
  solid(group, panel, 0.086, 0.22, crimson);
  const front = lightbox(2048, 1024, drawAnniversary);
  const rear = lightbox(2048, 1024, ctx => drawAnniversary(ctx, true));
  printPanel(group, panel, -0.15, front);
  printPanel(group, panel, 0.102, rear, true);

  const arrow = new THREE.Shape();
  arrow.moveTo(2.57, 0.27).lineTo(2.94, 0.86).lineTo(2.55, 1.51)
    .lineTo(3.84, 1.51).lineTo(4.23, 0.88).lineTo(3.87, 0.27).closePath();
  solid(group, arrow, 0.09, 0.36, scarlet);
  const motto = lightbox(640, 512, ctx => {
    ctx.fillStyle = '#c81e1e';
    ctx.fillRect(0, 0, 640, 512);
    ctx.fillStyle = '#fffafa';
    lettering(ctx, '弦歌不辍', 312, 143, 'italic bold 130px', 570);
    lettering(ctx, '逐梦前行', 326, 368, 'italic bold 130px', 570);
  });
  face(group, motto, 3.45, -0.292, 0.88, 1.06, 0.85);

  const seven = new THREE.Shape();
  seven.moveTo(-3.82, 0.27).bezierCurveTo(-3.74, 1.67, -3.19, 2.73, -2.5, 3.21)
    .bezierCurveTo(-2.91, 2.47, -3.05, 0.95, -3.05, 0.27).closePath();
  solid(group, seven, -0.18, 0.26, gold);
  const ribbon = new THREE.Shape();
  ribbon.moveTo(-4.25, 3.19).quadraticCurveTo(-3.61, 2.66, -3.05, 2.91)
    .quadraticCurveTo(-3.79, 2.92, -3.96, 3.57).bezierCurveTo(-3.24, 2.77, -3.3, 3.76, -2.42, 3.19)
    .bezierCurveTo(-3.31, 3.06, -3.39, 2.28, -4.25, 3.19).closePath();
  solid(group, ribbon, -0.18, 0.26, gold);
  const five = new THREE.Shape();
  five.moveTo(-2.4, 3.17).quadraticCurveTo(-1.84, 3.02, -1.2, 3.23)
    .quadraticCurveTo(-1.18, 2.61, -1.52, 2.61).lineTo(-2.11, 2.61).lineTo(-2.18, 2.27)
    .bezierCurveTo(-0.75, 2.34, -0.82, 0.52, -1.91, 0.5)
    .quadraticCurveTo(-2.58, 0.44, -2.88, 1.11).lineTo(-2.57, 1.11)
    .bezierCurveTo(-1.89, 0.18, -0.86, 1.57, -1.89, 1.97)
    .quadraticCurveTo(-2.4, 2.13, -2.6, 1.62).lineTo(-2.83, 1.62).closePath();
  solid(group, five, -0.18, 0.26, gold);
  box(group, gold, -1.98, -0.29, 0.39, 0.065, 0.09, 0.3);
  const badge = lightbox(512, 512, ctx => seal(ctx, 256, 256, 250));
  badge.alphaTest = 0.35;
  badge.side = THREE.DoubleSide;
  face(group, badge, -1.98, -0.454, 1.37, 1.12, 1.12);
  const dates = lightbox(768, 112, ctx => {
    ctx.fillStyle = '#fff1d5';
    ctx.fillRect(0, 0, 768, 112);
    ctx.fillStyle = '#86201c';
    lettering(ctx, '1 9 5 1   —   2 0 2 6', 384, 58, 'bold 78px', 712);
  });
  face(group, dates, -1.98, -0.463, 0.371, 1.03, 0.15);
  return { group, gold, crimson, prints: [front, rear, badge, dates, motto] };
}

export function buildCampusDisplays(root, collision) {
  const shopSigns = buildLuckinCoffee(root, collision);
  const { group, prints, gold, crimson } = anniversaryModel();
  ANNIVERSARIES.forEach(({ x, y, z, angle, name }, i) => {
    const sculpture = group.clone();
    sculpture.name = '75周年校庆 · ' + name;
    sculpture.position.set(x, y, z);
    sculpture.rotation.z = angle;
    root.add(sculpture);
    collision?.setObbObstacle?.('anniversary-' + i, x, y, 4.45, 0.62, -angle, true, 'prop');
  });
  return night => {
    for (const m of [...shopSigns, ...prints]) m.emissiveIntensity = night ? 0.96 : 0.42;
    gold.emissiveIntensity = night ? 0.68 : 0.28;
    crimson.emissiveIntensity = night ? 0.42 : 0.13;
  };
}
