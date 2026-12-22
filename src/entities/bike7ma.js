/**
 * 7MA 小蓝车：程序化蓝白涂装、车筐、辐条轮、链盘脚踏、车把铃铛、7MA 尾牌、
 * 夜间前 LED / 尾灯、停放车撑，以及 14 处实体停放点管理、F 上下车、B 召唤与 WebAudio。
 */
import * as THREE from 'three';
import { BIKE_STATIONS } from '../world/constants.js';

function facingPlane(width, height, material, normal = [0, 1, 0]) {
  const obj = new THREE.Mesh(new THREE.PlaneGeometry(width, height), material);
  const n = new THREE.Vector3(...normal).normalize();
  const up = new THREE.Vector3(0, 0, 1);
  const right = new THREE.Vector3().crossVectors(up, n).normalize();
  obj.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(right, up, n));
  return obj;
}

function standard(color, opts = {}) {
  return new THREE.MeshStandardMaterial({
    color,
    roughness: opts.roughness ?? 0.62,
    metalness: opts.metalness ?? 0.05,
    emissive: opts.emissive ?? 0x000000,
    emissiveIntensity: opts.emissiveIntensity ?? 0,
    transparent: opts.transparent ?? false,
    opacity: opts.opacity ?? 1,
    side: opts.side ?? THREE.FrontSide,
  });
}

function mesh(geometry, material, x = 0, y = 0, z = 0) {
  const obj = new THREE.Mesh(geometry, material);
  obj.position.set(x, y, z);
  return obj;
}

function box(w, h, d, material, x = 0, y = 0, z = 0) {
  return mesh(new THREE.BoxGeometry(w, h, d), material, x, y, z);
}

function tubeBetween(a, b, radius, material) {
  const va = new THREE.Vector3(...a);
  const vb = new THREE.Vector3(...b);
  const dir = vb.clone().sub(va);
  const len = dir.length();
  const obj = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, len, 9), material);
  obj.position.copy(va).add(vb).multiplyScalar(0.5);
  obj.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  return obj;
}

function makeGlowTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  const g = ctx.createRadialGradient(64, 64, 2, 64, 64, 62);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.2, 'rgba(255,246,210,0.88)');
  g.addColorStop(0.52, 'rgba(255,224,142,0.34)');
  g.addColorStop(1, 'rgba(255,210,120,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makePlateTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  const grd = ctx.createLinearGradient(0, 0, 256, 128);
  grd.addColorStop(0, '#167cff');
  grd.addColorStop(1, '#0b58d9');
  ctx.fillStyle = grd;
  ctx.fillRect(0, 0, 256, 128);
  ctx.strokeStyle = 'rgba(255,255,255,.8)';
  ctx.lineWidth = 6;
  ctx.strokeRect(7, 7, 242, 114);
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 62px Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('7MA', 128, 52);
  ctx.font = '700 22px "PingFang SC","Microsoft YaHei",sans-serif';
  ctx.fillText('渭水校园 · 扫码骑行', 128, 99);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function makeSignTexture(station) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 192;
  const ctx = canvas.getContext('2d');
  const grd = ctx.createLinearGradient(0, 0, 512, 192);
  grd.addColorStop(0, '#168eff');
  grd.addColorStop(0.58, '#0874f5');
  grd.addColorStop(1, '#504dff');
  ctx.fillStyle = grd;
  ctx.fillRect(0, 0, 512, 192);
  ctx.strokeStyle = 'rgba(255,255,255,.86)';
  ctx.lineWidth = 8;
  ctx.strokeRect(8, 8, 496, 176);
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 66px Arial, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('7MA', 32, 68);
  ctx.font = '800 30px "PingFang SC","Microsoft YaHei",sans-serif';
  ctx.fillText('共享单车 · 校园站', 238, 67);
  ctx.font = '700 29px "PingFang SC","Microsoft YaHei",sans-serif';
  ctx.fillStyle = 'rgba(255,255,255,.94)';
  ctx.fillText(station.short || station.name, 32, 132);
  ctx.font = '600 22px "PingFang SC","Microsoft YaHei",sans-serif';
  ctx.fillStyle = 'rgba(228,242,255,.9)';
  const label = station.name.length > 10 ? station.name.slice(0, 10) + '…' : station.name;
  ctx.fillText(label, 166, 133);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/** 生成一辆程序化 7MA 小蓝车。局部坐标：+Y 车头、+Z 向上。 */
export function createBikeModel() {
  const mats = {
    blue: standard(0x168dff, { roughness: 0.36, metalness: 0.28 }),
    deepBlue: standard(0x0f61d5, { roughness: 0.38, metalness: 0.3 }),
    white: standard(0xf5f9ff, { roughness: 0.46, metalness: 0.14 }),
    tire: standard(0x151a20, { roughness: 0.94 }),
    dark: standard(0x17212b, { roughness: 0.78 }),
    metal: standard(0xc3ced9, { roughness: 0.31, metalness: 0.78 }),
    seat: standard(0x121820, { roughness: 0.82 }),
    head: standard(0xfff5cf, { roughness: 0.24, emissive: 0xffe6a0, emissiveIntensity: 0.15 }),
    tail: standard(0xff3f35, { roughness: 0.28, emissive: 0xff1b12, emissiveIntensity: 0.12 }),
    basketBottom: standard(0xaecaf0, { roughness: 0.55, metalness: 0.25, transparent: true, opacity: 0.3, side: THREE.DoubleSide }),
  };

  const root = new THREE.Group();
  root.name = '7MA 共享单车';
  const leanGroup = new THREE.Group();
  root.add(leanGroup);

  // 车架管件
  const rearHub = [0, -0.56, 0.36];
  const bottomBracket = [0, -0.08, 0.39];
  const seatTop = [0, -0.25, 0.98];
  const headBottom = [0, 0.43, 0.73];
  const headTop = [0, 0.45, 0.94];
  const frameTubes = [
    tubeBetween(headTop, seatTop, 0.032, mats.blue),
    tubeBetween(headBottom, bottomBracket, 0.036, mats.blue),
    tubeBetween(bottomBracket, seatTop, 0.034, mats.blue),
    tubeBetween(headBottom, headTop, 0.041, mats.white),
    tubeBetween([-0.055, -0.56, 0.36], [-0.045, -0.08, 0.39], 0.019, mats.blue),
    tubeBetween([0.055, -0.56, 0.36], [0.045, -0.08, 0.39], 0.019, mats.blue),
    tubeBetween([-0.052, -0.56, 0.36], [-0.04, -0.25, 0.98], 0.017, mats.white),
    tubeBetween([0.052, -0.56, 0.36], [0.04, -0.25, 0.98], 0.017, mats.white),
    tubeBetween([0, -0.25, 0.98], [0, -0.28, 1.075], 0.022, mats.metal),
  ];
  for (const tube of frameTubes) leanGroup.add(tube);

  // 简洁白色腰线，呼应小蓝车涂装。
  leanGroup.add(tubeBetween([0, 0.10, 0.80], [0, 0.37, 0.91], 0.012, mats.white));

  // 车轮
  const tireGeo = new THREE.TorusGeometry(0.305, 0.036, 8, 24);
  const rimGeo = new THREE.TorusGeometry(0.272, 0.012, 6, 24);
  const spokeGeo = new THREE.BoxGeometry(0.011, 0.52, 0.011);
  const hubGeo = new THREE.CylinderGeometry(0.045, 0.045, 0.115, 12);
  function makeWheel() {
    const wheel = new THREE.Group();
    const tire = new THREE.Mesh(tireGeo, mats.tire);
    tire.rotation.y = Math.PI / 2;
    const rim = new THREE.Mesh(rimGeo, mats.metal);
    rim.rotation.y = Math.PI / 2;
    wheel.add(tire, rim);
    for (let i = 0; i < 10; i++) {
      const spoke = new THREE.Mesh(spokeGeo, mats.metal);
      spoke.rotation.x = i * (Math.PI / 10);
      wheel.add(spoke);
    }
    const hub = new THREE.Mesh(hubGeo, mats.dark);
    hub.rotation.z = Math.PI / 2;
    wheel.add(hub);
    // 白色挡泥板，置于轮胎上方。
    const fender = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.017, 6, 20, Math.PI * 1.08), mats.white);
    fender.rotation.y = Math.PI / 2;
    fender.rotation.x = -0.32;
    wheel.add(fender);
    return wheel;
  }
  const rearWheel = makeWheel();
  rearWheel.position.set(0, -0.56, 0.36);
  leanGroup.add(rearWheel);

  // 前叉 / 车把 / 前轮 / 车筐 / 前灯（整体随转向绕 Z 轴旋转）
  const frontSteer = new THREE.Group();
  frontSteer.position.set(0, 0.45, 0.94);
  leanGroup.add(frontSteer);
  const frontWheel = makeWheel();
  frontWheel.position.set(0, 0.12, -0.58);
  frontSteer.add(frontWheel);
  frontSteer.add(tubeBetween([-0.07, 0, 0], [-0.07, 0.12, -0.58], 0.023, mats.white));
  frontSteer.add(tubeBetween([0.07, 0, 0], [0.07, 0.12, -0.58], 0.023, mats.white));
  frontSteer.add(tubeBetween([-0.07, 0.12, -0.58], [0.07, 0.12, -0.58], 0.018, mats.white));
  frontSteer.add(tubeBetween([0, 0, 0], [0, 0, 0.18], 0.028, mats.metal));
  frontSteer.add(tubeBetween([-0.31, 0, 0.18], [0.31, 0, 0.18], 0.023, mats.dark));
  frontSteer.add(tubeBetween([-0.31, 0, 0.18], [-0.39, 0, 0.18], 0.032, mats.seat));
  frontSteer.add(tubeBetween([0.31, 0, 0.18], [0.39, 0, 0.18], 0.032, mats.seat));

  // 车铃
  const bell = mesh(new THREE.SphereGeometry(0.052, 12, 8), mats.metal, 0.22, -0.01, 0.235);
  frontSteer.add(bell);
  frontSteer.add(box(0.05, 0.05, 0.025, mats.dark, 0.22, -0.01, 0.195));

  // 前置网状车筐：线段笼架 + 轻透底板，一个 draw call 呈现金属网。
  const basketCenter = new THREE.Vector3(0, 0.32, 0.03);
  const basketPts = [];
  const addSeg = (a, b) => basketPts.push(a[0], a[1], a[2], b[0], b[1], b[2]);
  const bx = 0.215, by0 = 0.18, by1 = 0.46, bz0 = -0.14, bz1 = 0.15;
  for (const x of [-bx, -bx * 0.62, -bx * 0.25, bx * 0.25, bx * 0.62, bx]) {
    addSeg([x, by1, bz0], [x, by1, bz1]);
    addSeg([x, by0, bz0], [x, by0, bz1]);
    addSeg([x, by0, bz0], [x, by1, bz0]);
    addSeg([x, by0, bz1], [x, by1, bz1]);
  }
  for (const y of [by0, by0 + 0.07, by0 + 0.14, by0 + 0.21, by1]) {
    addSeg([-bx, y, bz0], [bx, y, bz0]);
    addSeg([-bx, y, bz1], [bx, y, bz1]);
    addSeg([-bx, y, bz0], [-bx, y, bz1]);
    addSeg([bx, y, bz0], [bx, y, bz1]);
  }
  for (const z of [bz0, -0.06, 0.02, 0.09, bz1]) {
    addSeg([-bx, by0, z], [bx, by0, z]);
    addSeg([-bx, by1, z], [bx, by1, z]);
    addSeg([-bx, by0, z], [-bx, by1, z]);
    addSeg([bx, by0, z], [bx, by1, z]);
  }
  const basketGeo = new THREE.BufferGeometry();
  basketGeo.setAttribute('position', new THREE.Float32BufferAttribute(basketPts, 3));
  const basketWire = new THREE.LineSegments(basketGeo, new THREE.LineBasicMaterial({
    color: 0xc8e0ff, transparent: true, opacity: 0.92,
  }));
  frontSteer.add(basketWire);
  const basketBottom = box(0.42, 0.27, 0.018, mats.basketBottom, 0, 0.32, -0.145);
  frontSteer.add(basketBottom);
  frontSteer.add(box(0.42, 0.018, 0.22, mats.basketBottom, 0, 0.32, -0.06));

  // 前 LED 车灯 + 光晕
  const headLamp = mesh(new THREE.CylinderGeometry(0.056, 0.07, 0.085, 12), mats.metal, 0, 0.39, -0.155);
  headLamp.rotation.x = Math.PI / 2;
  frontSteer.add(headLamp);
  const headLens = mesh(new THREE.CylinderGeometry(0.052, 0.052, 0.025, 12), mats.head, 0, 0.438, -0.155);
  headLens.rotation.x = Math.PI / 2;
  frontSteer.add(headLens);
  const glowTexture = makeGlowTexture();
  const headGlow = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTexture, color: 0xfff1bf, transparent: true, opacity: 0,
    blending: THREE.AdditiveBlending, depthWrite: false, depthTest: true,
  }));
  headGlow.position.set(0, 0.50, -0.155);
  headGlow.scale.set(0.85, 0.85, 1);
  frontSteer.add(headGlow);

  // 车座
  const seat = box(0.25, 0.45, 0.085, mats.seat, 0, -0.31, 1.09);
  leanGroup.add(seat);
  leanGroup.add(box(0.11, 0.13, 0.055, mats.seat, 0, -0.31, 1.145));

  // 链盘、曲柄与脚踏
  const crankGroup = new THREE.Group();
  crankGroup.position.set(0, -0.08, 0.39);
  const chainring = mesh(new THREE.CylinderGeometry(0.135, 0.135, 0.024, 18), mats.white, 0.065, 0, 0);
  chainring.rotation.z = Math.PI / 2;
  crankGroup.add(chainring);
  for (const side of [-1, 1]) {
    const arm = box(0.035, 0.042, 0.19, mats.metal, side * 0.085, 0, side * 0.09);
    const pedal = box(0.16, 0.095, 0.032, mats.dark, side * 0.17, 0, side * 0.185);
    crankGroup.add(arm, pedal);
  }
  leanGroup.add(crankGroup);
  leanGroup.add(box(0.055, 0.46, 0.085, mats.blue, 0.09, -0.31, 0.56));

  // 7MA 尾牌与尾灯
  const plateTexture = makePlateTexture();
  const plate = facingPlane(0.28, 0.14, new THREE.MeshBasicMaterial({
    map: plateTexture, side: THREE.DoubleSide, transparent: false,
  }), [0, -1, 0]);
  plate.position.set(0, -0.675, 0.70);
  leanGroup.add(plate);
  leanGroup.add(box(0.32, 0.018, 0.17, mats.deepBlue, 0, -0.66, 0.70));
  const tailLamp = box(0.11, 0.045, 0.062, mats.tail, 0, -0.662, 0.82);
  leanGroup.add(tailLamp);
  const tailGlow = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTexture, color: 0xff4b32, transparent: true, opacity: 0,
    blending: THREE.AdditiveBlending, depthWrite: false, depthTest: true,
  }));
  tailGlow.position.set(0, -0.71, 0.82);
  tailGlow.scale.set(0.52, 0.52, 1);
  leanGroup.add(tailGlow);

  // 车撑（停放时伸出支撑，骑行时收起）
  const kickstand = new THREE.Group();
  kickstand.position.set(-0.06, -0.12, 0.36);
  kickstand.add(tubeBetween([0, 0, 0], [-0.24, -0.12, -0.31], 0.017, mats.metal));
  kickstand.add(box(0.09, 0.14, 0.025, mats.dark, -0.25, -0.125, -0.32));
  leanGroup.add(kickstand);

  // 共享单车后反光片与车把反光细节
  leanGroup.add(box(0.06, 0.025, 0.045, mats.tail, 0.17, -0.52, 0.59));

  root.userData.parts = {
    mats, leanGroup, rearWheel, frontWheel, frontSteer, crankGroup,
    headGlow, headLens, tailGlow, tailLamp, kickstand, bell, basketWire,
  };
  return root;
}

function makeStationSign(station) {
  const group = new THREE.Group();
  group.name = `7MA 停放点 · ${station.name}`;
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x5b6a7b, roughness: 0.42, metalness: 0.68 });
  const pole = mesh(new THREE.CylinderGeometry(0.035, 0.045, 1.75, 10), poleMat, 0, 0, 0.875);
  group.add(pole);
  const back = box(1.28, 0.062, 0.52, standard(0x0b4bb0), 0, 0.01, 1.55);
  group.add(back);
  const board = facingPlane(1.2, 0.46, new THREE.MeshBasicMaterial({
    map: makeSignTexture(station), side: THREE.DoubleSide,
  }), [0, 1, 0]);
  board.position.set(0, 0.047, 1.55);
  group.add(board);
  return group;
}

export class Bike7maManager {
  constructor(scene, collision, elevation) {
    this.scene = scene;
    this.collision = collision;
    this.elevation = elevation;
    this.bikes = [];
    this.stations = [];
    this.signs = [];
    this.ridingBike = null;
    this.selected = null;
    this.night = false;
    this.summonCount = 0;
    this.audioContext = null;
    this.masterGain = null;
    this._clock = 0;

    this._initStations();
    this._initSelectionRing();
  }

  _initStations() {
    for (const raw of BIKE_STATIONS) {
      const safe = this.collision.findNearestSafeGround(raw.x, raw.y, 1.5) ?? { x: raw.x, y: raw.y };
      const z = this.elevation?.sample(safe.x, safe.y) ?? 0;
      const station = {
        ...raw,
        safeX: safe.x,
        safeY: safe.y,
        z,
        heading: -0.32 + ((this.stations.length * 1.37) % 1.5),
      };
      this.stations.push(station);

      const signPos = this.collision.findNearestSafeGround(safe.x + 2.5, safe.y - 2.2, 0.45) ?? { x: safe.x, y: safe.y };
      const sign = makeStationSign(station);
      sign.position.set(signPos.x, signPos.y, this.elevation?.sample(signPos.x, signPos.y) ?? 0);
      sign.rotation.z = station.heading;
      this.scene.add(sign);
      this.signs.push({ group: sign, station, x: signPos.x, y: signPos.y });
      const stationRing = mesh(new THREE.RingGeometry(1.5, 1.74, 40), new THREE.MeshBasicMaterial({
        color: 0x2f9bff, transparent: true, opacity: 0.44, side: THREE.DoubleSide, depthWrite: false,
      }), safe.x, safe.y, z + 0.035);
      stationRing.renderOrder = 2;
      this.scene.add(stationRing);
      this.signs[this.signs.length - 1].ring = stationRing;

      for (let i = 0; i < (raw.bikes ?? 2); i++) {
        const lateral = (i - ((raw.bikes ?? 2) - 1) / 2) * 1.12;
        const rx = Math.cos(station.heading) * lateral;
        const ry = -Math.sin(station.heading) * lateral;
        const p = this.collision.findNearestSafeGround(safe.x + rx, safe.y + ry, 0.95) ?? { x: safe.x, y: safe.y };
        this._createBike({
          id: `${raw.id}-b${i + 1}`,
          stationId: raw.id,
          x: p.x, y: p.y, z: this.elevation?.sample(p.x, p.y) ?? 0,
          heading: station.heading + (i - 1) * 0.09,
          state: 'parked',
          summon: false,
        });
      }
    }
  }

  _createBike(data) {
    const model = createBikeModel();
    model.position.set(data.x, data.y, data.z ?? 0);
    model.rotation.z = -data.heading;
    this.scene.add(model);
    const bike = {
      ...data,
      z: data.z ?? 0,
      lean: -0.09,
      steer: 0,
      crankAngle: 0,
      wheelAngle: 0,
      speed: 0,
      model,
    };
    this.bikes.push(bike);
    return bike;
  }

  _initSelectionRing() {
    this.selectionRing = new THREE.Mesh(
      new THREE.RingGeometry(0.9, 1.16, 48),
      new THREE.MeshBasicMaterial({
        color: 0x39ddff, transparent: true, opacity: 0.7,
        side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending,
      }),
    );
    this.selectionRing.name = '7MA 选中光环';
    this.selectionRing.visible = false;
    this.selectionRing.renderOrder = 6;
    this.scene.add(this.selectionRing);
  }

  setNight(isNight) {
    this.night = Boolean(isNight);
    this._applyLights();
  }

  _applyLights() {
    const night = this.night;
    for (const bike of this.bikes) {
      const parts = bike.model.userData.parts;
      parts.mats.head.emissiveIntensity = night ? 3.2 : 0.16;
      parts.mats.tail.emissiveIntensity = night ? 2.9 : 0.12;
      parts.headGlow.visible = night;
      parts.tailGlow.visible = night;
      parts.headGlow.material.opacity = night ? 0.92 : 0;
      parts.tailGlow.material.opacity = night ? 0.84 : 0;
    }
  }

  updateModel(bike, { riding = false, lean = null, steer = 0, crankAngle = 0, wheelAngle = 0 } = {}) {
    const model = bike.model;
    const p = model.userData.parts;
    model.position.set(bike.x, bike.y, bike.z);
    model.rotation.z = -bike.heading;
    p.leanGroup.rotation.y = riding ? (lean ?? bike.lean ?? 0) : -0.095;
    p.frontSteer.rotation.z = -steer * 0.42;
    p.rearWheel.rotation.x = -wheelAngle;
    p.frontWheel.rotation.x = -wheelAngle;
    p.crankGroup.rotation.x = -crankAngle;
    p.kickstand.visible = !riding;
  }

  syncRiding(state) {
    const bike = this.ridingBike;
    if (!bike) return;
    bike.x = state.x;
    bike.y = state.y;
    bike.z = state.z;
    bike.heading = state.heading;
    bike.lean = state.lean;
    bike.steer = state.steer;
    bike.crankAngle = state.crankAngle;
    bike.wheelAngle = state.wheelAngle;
    bike.speed = state.speed;
    this.updateModel(bike, {
      riding: true, lean: state.lean, steer: state.steer,
      crankAngle: state.crankAngle, wheelAngle: state.wheelAngle,
    });
  }

  findNearestParked(x, y, maxDistance = 3.8) {
    let best = null, bestDist = Infinity;
    for (const bike of this.bikes) {
      if (bike.state !== 'parked' || bike === this.ridingBike) continue;
      const d = Math.hypot(bike.x - x, bike.y - y);
      if (d < bestDist && d <= maxDistance) { best = bike; bestDist = d; }
    }
    return best ? { bike: best, distance: bestDist } : null;
  }

  setSelected(bike) {
    if (this.selected === bike) return;
    this.selected = bike ?? null;
    this.selectionRing.visible = Boolean(bike) && !this.ridingBike;
  }

  mountBike(bike, { sound = true } = {}) {
    if (!bike || this.ridingBike) return null;
    bike.state = 'ridden';
    this.ridingBike = bike;
    this.selected = null;
    this.selectionRing.visible = false;
    if (sound) this.playUnlock();
    return bike;
  }

  dismount({ sound = true } = {}) {
    const bike = this.ridingBike;
    if (!bike) return null;
    this.ridingBike = null;
    bike.state = 'parked';
    bike.lean = -0.09;
    bike.speed = 0;
    this.updateModel(bike, { riding: false });
    if (sound) this.playLock();
    return bike;
  }

  summonNear(x, y, heading, radius = 1.95) {
    if (this.ridingBike) return this.dismount();
    const rightX = Math.cos(heading), rightY = -Math.sin(heading);
    const targetX = x + rightX * radius;
    const targetY = y + rightY * radius;
    const safe = this.collision.findNearestSafeGround(targetX, targetY, 1.1) ?? this.collision.findNearestSafeGround(x, y, 1.1);
    if (!safe) return null;
    const z = this.elevation?.sample(safe.x, safe.y) ?? 0;
    const bike = this._createBike({
      id: `summon-${++this.summonCount}`,
      stationId: 'summon',
      x: safe.x, y: safe.y, z,
      heading,
      state: 'parked',
      summon: true,
    });
    this._applyLights();
    this.mountBike(bike, { sound: true });
    return bike;
  }

  update(dt, camera = null) {
    this._clock += dt;
    const riding = this.ridingBike;
    for (const bike of this.bikes) {
      if (bike !== riding) this.updateModel(bike, { riding: false });
    }
    if (riding) this.updateModel(riding, { riding: true, lean: riding.lean, steer: riding.steer, crankAngle: riding.crankAngle, wheelAngle: riding.wheelAngle });

    if (camera) {
      const eye = camera.position;
      for (const bike of this.bikes) {
        const d = Math.hypot(eye.x - bike.x, eye.y - bike.y, eye.z - bike.z);
        bike.model.visible = bike === riding || d < 280;
      }
      for (const sign of this.signs) {
        const d = Math.hypot(eye.x - sign.x, eye.y - sign.y);
        sign.group.visible = d < 620;
        if (sign.ring) sign.ring.visible = Math.hypot(eye.x - sign.station.safeX, eye.y - sign.station.safeY) < 360;
      }
    }

    if (this.selected && !this.ridingBike) {
      const b = this.selected;
      const pulse = 1 + Math.sin(this._clock * 5.2) * 0.07;
      this.selectionRing.position.set(b.x, b.y, b.z + 0.045);
      this.selectionRing.scale.set(pulse, pulse, 1);
      this.selectionRing.material.opacity = 0.61 + Math.sin(this._clock * 5.2) * 0.15;
      this.selectionRing.visible = true;
    } else {
      this.selectionRing.visible = false;
    }
  }

  getStations() {
    return this.stations.map(s => ({ ...s }));
  }

  _audio() {
    if (typeof window === 'undefined') return null;
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    if (!this.audioContext) {
      this.audioContext = new Ctx();
      this.masterGain = this.audioContext.createGain();
      this.masterGain.gain.value = 0.55;
      this.masterGain.connect(this.audioContext.destination);
    }
    if (this.audioContext.state === 'suspended') this.audioContext.resume().catch(() => {});
    return this.audioContext;
  }

  _tone(freq, start, duration, type = 'sine', level = 0.08, endFreq = null) {
    const ctx = this._audio();
    if (!ctx) return;
    try {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, start);
      if (endFreq != null) osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), start + duration);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(level, start + Math.min(0.018, duration * 0.25));
      gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
      osc.connect(gain).connect(this.masterGain);
      osc.start(start);
      osc.stop(start + duration + 0.03);
    } catch { /* 忽略音频设备不可用 */ }
  }

  playUnlock() {
    const ctx = this._audio();
    if (!ctx) return;
    const t = ctx.currentTime + 0.01;
    this._tone(860, t, 0.09, 'sine', 0.085, 1290);
    this._tone(1180, t + 0.075, 0.11, 'triangle', 0.09, 1760);
    this._tone(1960, t + 0.185, 0.10, 'sine', 0.065, 2250);
  }

  playBell() {
    const ctx = this._audio();
    if (!ctx) return;
    const base = ctx.currentTime + 0.01;
    for (let i = 0; i < 3; i++) {
      const t = base + i * 0.105;
      const fade = 1 - i * 0.12;
      this._tone(1760, t, 0.32, 'sine', 0.095 * fade);
      this._tone(2410, t, 0.25, 'triangle', 0.055 * fade);
      this._tone(3160, t, 0.18, 'sine', 0.034 * fade);
    }
  }

  playLock() {
    const ctx = this._audio();
    if (!ctx) return;
    const t = ctx.currentTime + 0.01;
    this._tone(150, t, 0.10, 'square', 0.045, 86);
    this._tone(720, t + 0.08, 0.055, 'sine', 0.04, 660);
  }
}
