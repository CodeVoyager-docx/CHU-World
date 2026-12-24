/**
 * CHU-World v5 可爱像素校园猫咪系统（28 只随处可见的长大渭水小猫）。
 * - 5 种毛色：橘猫（大橘）、三花猫、奶牛猫、狸花猫、布偶白猫
 * - 共享单位 BoxGeometry，每只仅 ~11 个 Mesh，极低性能开销
 * - 三态动画：悠闲散步 / 端坐摇尾 / 晒太阳打盹
 * - 靠近 < 2.6m 可按 [F] 撸猫：播放 WebAudio 萌系「喵~」叫声 + 开心跳跃 + 冒泡反馈
 */
import * as THREE from 'three';

const SHARED_CAT_BOX = new THREE.BoxGeometry(1, 1, 1);
const SHARED_NOSE_MAT = new THREE.MeshBasicMaterial({ color: 0xea8ca2 });
const breedMatCache = new Map();

const CAT_BREEDS = [
  { name: '大橘', body: 0xe69546, patch: 0xf7e6cf, ear: 0xd1762c, eye: 0x241d17 },
  { name: '三花', body: 0xf8f3eb, patch: 0xd9833d, ear: 0x38322f, eye: 0x22201e },
  { name: '奶牛', body: 0xf5f5f5, patch: 0x28292d, ear: 0x28292d, eye: 0x252320 },
  { name: '狸花', body: 0x8f7d69, patch: 0x4f4338, ear: 0x4f4338, eye: 0x384d2c },
  { name: '小白', body: 0xfcfaf6, patch: 0xeadfce, ear: 0xecc8c4, eye: 0x3b78b8 },
];

function getBreedMaterials(breed) {
  let entry = breedMatCache.get(breed.name);
  if (!entry) {
    entry = {
      body: new THREE.MeshStandardMaterial({ color: breed.body, roughness: 0.85, emissive: breed.body, emissiveIntensity: 0.14 }),
      patch: new THREE.MeshStandardMaterial({ color: breed.patch, roughness: 0.85 }),
      ear: new THREE.MeshStandardMaterial({ color: breed.ear, roughness: 0.85 }),
      eye: new THREE.MeshBasicMaterial({ color: breed.eye }),
    };
    breedMatCache.set(breed.name, entry);
  }
  return entry;
}

const CAT_SPOTS = [
  ['图书馆大橘', -7.2, 32.0], ['台阶花花', 4.5, 65.5], ['南广场奶牛', 14.5, 24.0],
  ['创客咖啡橘', -118.2, -77.6], ['明远湖三花', -138.0, -83.5], ['折廊小白', -135.5, -108.0],
  ['八角亭狸花', -168.0, -116.5], ['采芹苑橘胖', -886.0, 91.5], ['采芹苑奶牛', -908.0, 94.0],
  ['树蕙园大橘', 485.0, 38.0], ['树蕙园三花', 524.0, 40.5], ['滋兰苑狸花', -488.0, 52.0],
  ['滋兰苑小白', -516.0, 48.0], ['天行健大橘', 376.0, 384.0], ['1951 奶牛', 426.0, 312.0],
  ['1951 三花', 418.0, 352.0], ['21A 橘猫', -1168.0, 108.5], ['21B 小白', -1178.0, 118.0],
  ['生活荟狸花', -1152.0, 106.0], ['修远中庭橘', -226.0, 74.0], ['修远三区花', -210.0, 22.0],
  ['明远 A 奶牛', -170.0, -28.0], ['明远 C 狸花', -182.0, -162.0], ['鸿远一区橘', -494.0, -70.0],
  ['鸿远二区白', -506.0, -152.0], ['北辰楼三花', 18.0, -158.0], ['东门大橘', 782.0, -40.0],
  ['体育馆狸花', -1032.0, -98.0],
];

const MEOW_LINES = [
  '喵呜～呼噜呼噜好舒服呀！',
  '喵～ 祝你这学期高数满绩不挂科！',
  '蹭蹭你的裤脚，今天有没有带猫粮？',
  '喵！晒太阳打盹最惬意啦～',
  '咕噜咕噜… 再摸一下下巴嘛！',
  '喵呜！快去明远湖边吹吹风吧～',
];

function makeCatMesh(breed) {
  const root = new THREE.Group();
  const mats = getBreedMaterials(breed);
  const bodyMat = mats.body;
  const patchMat = mats.patch;
  const earMat = mats.ear;
  const eyeMat = mats.eye;

  const box = (w, d, h, m) => {
    const mesh = new THREE.Mesh(SHARED_CAT_BOX, m);
    mesh.scale.set(w, d, h);
    return mesh;
  };

  const visual = new THREE.Group();
  root.add(visual);

  // 躯干（长 0.44m，宽 0.22m，高 0.20m，脚底严格 z=0）
  const torso = box(0.22, 0.44, 0.20, bodyMat);
  torso.position.set(0, 0, 0.22);
  const patch = box(0.23, 0.18, 0.14, patchMat);
  patch.position.set(0, -0.05, 0.25);
  visual.add(torso, patch);

  // 头部与尖耳朵 + 小眼睛
  const head = new THREE.Group();
  head.position.set(0, 0.24, 0.30);
  const skull = box(0.24, 0.22, 0.20, bodyMat);
  const earL = box(0.06, 0.06, 0.08, earMat); earL.position.set(-0.08, 0.02, 0.13);
  const earR = box(0.06, 0.06, 0.08, earMat); earR.position.set(0.08, 0.02, 0.13);
  const eyeL = box(0.04, 0.02, 0.04, eyeMat); eyeL.position.set(-0.055, 0.112, 0.02);
  const eyeR = box(0.04, 0.02, 0.04, eyeMat); eyeR.position.set(0.055, 0.112, 0.02);
  const nose = box(0.04, 0.02, 0.025, SHARED_NOSE_MAT); nose.position.set(0, 0.112, -0.02);
  head.add(skull, earL, earR, eyeL, eyeR, nose);
  visual.add(head);

  // 四条小短腿
  const legs = [];
  for (const [lx, ly] of [[-0.07, 0.14], [0.07, 0.14], [-0.07, -0.14], [0.07, -0.14]]) {
    const leg = box(0.065, 0.065, 0.13, bodyMat);
    leg.position.set(lx, ly, 0.065);
    visual.add(leg);
    legs.push(leg);
  }

  // 摇摆尾巴
  const tail = new THREE.Group();
  tail.position.set(0, -0.22, 0.26);
  const tailStick = box(0.05, 0.05, 0.28, patchMat);
  tailStick.position.set(0, -0.06, 0.13);
  tailStick.rotation.x = -0.35;
  tail.add(tailStick);
  visual.add(tail);

  return { root, visual, head, legs, tail };
}

export class CampusCatManager {
  constructor(scene, collision, elevation) {
    this.scene = scene;
    this.collision = collision;
    this.elevation = elevation;
    this.cats = [];
    this._audioCtx = null;
    this._projVec = new THREE.Vector3();
    this._bubbles = [];
    this._time = 0;
    this._spawnAll();
  }

  _spawnAll() {
    CAT_SPOTS.forEach(([label, x, y], i) => {
      const breed = CAT_BREEDS[i % CAT_BREEDS.length];
      const safe = this.collision?.findNearestSafeGround?.(x, y, 0.5) ?? { x, y };
      const z = this.elevation?.sample?.(safe.x, safe.y, 0) ?? 0;
      const mesh = makeCatMesh(breed);
      const heading = (i * 1.37) % (Math.PI * 2);
      mesh.root.name = `校园猫咪 · ${label}`;
      mesh.root.position.set(safe.x, safe.y, z);
      mesh.root.rotation.z = -heading;
      this.scene?.add?.(mesh.root);

      this.cats.push({
        id: `cat-${i + 1}`,
        name: label,
        breed: breed.name,
        x: safe.x,
        y: safe.y,
        z,
        homeX: safe.x,
        homeY: safe.y,
        heading,
        mesh,
        mode: i % 3 === 0 ? 'nap' : (i % 3 === 1 ? 'sit' : 'wander'),
        targetAngle: heading,
        hopTimer: 0,
        bubbleTimer: 0,
        bubbleText: '',
        wanderTimer: (i % 5) * 0.8 + 1.5,
      });
    });
  }

  playMeow() {
    const Ctx = typeof window !== 'undefined' ? (window.AudioContext || window.webkitAudioContext) : null;
    if (!Ctx) return;
    if (!this._audioCtx) {
      try { this._audioCtx = new Ctx(); } catch { return; }
    }
    const ctx = this._audioCtx;
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(580, now);
    osc.frequency.exponentialRampToValueAtTime(920, now + 0.14);
    osc.frequency.exponentialRampToValueAtTime(640, now + 0.34);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(0.09, now + 0.04);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.36);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.38);
  }

  findNearestPettable(px, py, maxDistance = 2.6) {
    let best = null;
    let bestDist = maxDistance;
    for (const c of this.cats) {
      const d = Math.hypot(c.x - px, c.y - py);
      if (d <= bestDist) {
        bestDist = d;
        best = { cat: c, distance: d };
      }
    }
    return best;
  }

  pet(cat) {
    if (!cat) return null;
    this.playMeow();
    cat.hopTimer = 0.5;
    cat.bubbleTimer = 2.8;
    cat.bubbleText = MEOW_LINES[Math.floor(Math.random() * MEOW_LINES.length)];
    return { name: cat.name, text: cat.bubbleText };
  }

  update(dt, playerPos, camera, viewportW = 1280, viewportH = 720, outdoor = true) {
    this._time += dt;
    this._bubbles.length = 0;

    for (let i = 0; i < this.cats.length; i++) {
      const c = this.cats[i];
      if (!outdoor || !playerPos) {
        c.mesh.root.visible = false;
        continue;
      }
      const dist = Math.hypot(playerPos.x - c.x, playerPos.y - c.y);
      const vis = dist < 72;
      c.mesh.root.visible = vis;
      if (!vis) continue;

      if (c.hopTimer > 0) c.hopTimer = Math.max(0, c.hopTimer - dt);
      if (c.bubbleTimer > 0) c.bubbleTimer = Math.max(0, c.bubbleTimer - dt);

      if (c.mode === 'wander' && dist > 2.0) {
        c.wanderTimer -= dt;
        if (c.wanderTimer <= 0) {
          c.wanderTimer = 2.2 + (i % 4) * 0.9;
          const dx = c.homeX - c.x;
          const dy = c.homeY - c.y;
          c.targetAngle = Math.hypot(dx, dy) > 4.5 ? Math.atan2(dx, dy) : Math.random() * Math.PI * 2;
        }
        const sp = 0.55;
        const nx = c.x + Math.sin(c.targetAngle) * sp * dt;
        const ny = c.y + Math.cos(c.targetAngle) * sp * dt;
        if (!this.collision || !this.collision.containsBuilding(nx, ny)) {
          c.x = nx; c.y = ny; c.heading = c.targetAngle;
        }
      }

      const gz = this.elevation?.sample?.(c.x, c.y, c.z) ?? 0;
      c.z = gz;
      const hopZ = c.hopTimer > 0 ? Math.sin((c.hopTimer / 0.5) * Math.PI) * 0.28 : 0;
      c.mesh.root.position.set(c.x, c.y, c.z + hopZ);
      c.mesh.root.rotation.z = -c.heading;
      c.mesh.tail.rotation.y = Math.sin(this._time * 4.5 + i) * 0.42;
      c.mesh.visual.scale.z = c.mode === 'nap' ? 0.68 : 1.0;

      if (c.bubbleTimer > 0 && camera) {
        this._projVec.set(c.x, c.y, c.z + 0.72 + hopZ).project(camera);
        if (this._projVec.z >= -1 && this._projVec.z <= 1) {
          const sx = (this._projVec.x * 0.5 + 0.5) * viewportW;
          const sy = (-this._projVec.y * 0.5 + 0.5) * viewportH;
          this._bubbles.push({ id: c.id, text: `${c.name}：${c.bubbleText}`, x: sx, y: sy });
        }
      }
    }
    return this._bubbles;
  }

  dispose() {
    for (const c of this.cats) this.scene?.remove?.(c.mesh.root);
    this.cats = [];
  }
}
