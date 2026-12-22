/**
 * hibuaa 同款低多边形方块人主角。
 * 层次：根 → 双腿（髋/膝） + 上半身（躯干/双臂/肘/头/发/帽/流苏）。
 * 支持待机呼吸、行走摆臂、奔跑前倾、跳跃/二段跳收腿、骑行握把蹬踏与 3 套长大主题穿搭。
 */
import * as THREE from 'three';
import { OUTFIT_PRESETS } from '../world/constants.js';

const OUTFITS = {
  'changda-blue': {
    jacket: 0x2463ff, jacketAccent: 0xf4f8ff, pants: 0x1a2846, shoes: 0xf0f4fb,
    skin: 0xf2c4a2, hair: 0x1d222a, cap: 0x1d56d8, trim: 0xf5d66b, tassel: 0xf1c84b,
    backpack: 0x143eaa, gown: false, capVisible: false, decal: true, hoodVisible: true,
    bodyScale: [1, 1, 1],
  },
  casual: {
    jacket: 0xe7e1d5, jacketAccent: 0xf07b46, pants: 0x3a4254, shoes: 0xc8423d,
    skin: 0xf0be9e, hair: 0x3b2a22, cap: 0x6d4a35, trim: 0xf07b46, tassel: 0xf2c94c,
    backpack: 0x54627a, gown: false, capVisible: false, decal: false, hoodVisible: false,
    bodyScale: [1, 1, 1],
  },
  graduate: {
    jacket: 0x171b24, jacketAccent: 0x2d70e8, pants: 0x12151c, shoes: 0x0d1015,
    skin: 0xf0be9e, hair: 0x1d2027, cap: 0x11141b, trim: 0x3a8cff, tassel: 0xf3cd52,
    backpack: 0x11141b, gown: true, capVisible: true, decal: false, hoodVisible: false,
    bodyScale: [1.08, 1.06, 1.08],
  },
};

function makeMat(color, options = {}) {
  return new THREE.MeshStandardMaterial({
    color,
    roughness: options.roughness ?? 0.78,
    metalness: options.metalness ?? 0.02,
    emissive: options.emissive ?? 0x000000,
    emissiveIntensity: options.emissiveIntensity ?? 0,
  });
}

function box(w, h, d, material, x = 0, y = 0, z = 0) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  mesh.position.set(x, y, z);
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  return mesh;
}

function damp(current, target, lambda, dt) {
  return current + (target - current) * (1 - Math.exp(-lambda * dt));
}

function facingPlane(width, height, material, normal = [0, 1, 0]) {
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, height), material);
  const n = new THREE.Vector3(...normal).normalize();
  const up = new THREE.Vector3(0, 0, 1);
  const right = new THREE.Vector3().crossVectors(up, n).normalize();
  mesh.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(right, up, n));
  return mesh;
}

function createChestTexture(text, bg, fg) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 160;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, 256, 160);
  ctx.fillStyle = '#' + bg.toString(16).padStart(6, '0');
  ctx.beginPath();
  ctx.roundRect(14, 14, 228, 132, 28);
  ctx.fill();
  ctx.fillStyle = '#' + fg.toString(16).padStart(6, '0');
  ctx.font = '900 82px Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 128, 85);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function createSoftShadowTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  const gradient = ctx.createRadialGradient(64, 64, 5, 64, 64, 62);
  gradient.addColorStop(0, 'rgba(0,0,0,0.58)');
  gradient.addColorStop(0.45, 'rgba(0,0,0,0.31)');
  gradient.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 128, 128);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export class BlockAvatar {
  constructor(scene) {
    this.scene = scene;
    this.time = 0;
    this.phase = 0;
    this.outfitId = 'changda-blue';
    this.firstPersonHidden = false;
    this.riding = false;
    this.shadowHeight = 0;

    this.materials = {
      jacket: makeMat(0x2463ff),
      accent: makeMat(0xf4f8ff),
      pants: makeMat(0x1a2846),
      shoes: makeMat(0xf0f4fb),
      skin: makeMat(0xf2c4a2, { roughness: 0.88 }),
      hair: makeMat(0x1d222a, { roughness: 0.94 }),
      cap: makeMat(0x1d56d8),
      trim: makeMat(0xf5d66b),
      tassel: makeMat(0xf1c84b, { metalness: 0.12, roughness: 0.55 }),
      dark: makeMat(0x151922, { roughness: 0.92 }),
      eye: makeMat(0x151820, { roughness: 0.7 }),
    };

    this.root = new THREE.Group();
    this.root.name = 'HiCHD 方块人主角';
    this.visual = new THREE.Group();
    this.root.add(this.visual);
    scene.add(this.root);

    this._buildLegs();
    this._buildUpperBody();
    this._buildHead();
    this._buildOutfitParts();
    this._buildShadow();
    this.setOutfit(this.outfitId);
  }

  _buildLegs() {
    this.legL = new THREE.Group();
    this.legR = new THREE.Group();
    this.legL.position.set(-0.155, 0, 0.80);
    this.legR.position.set(0.155, 0, 0.80);
    this.visual.add(this.legL, this.legR);

    for (const [leg, side] of [[this.legL, -1], [this.legR, 1]]) {
      const thigh = box(0.18, 0.21, 0.36, this.materials.pants, 0, 0, -0.18);
      leg.add(thigh);
      const knee = new THREE.Group();
      knee.position.set(0, 0, -0.37);
      leg.add(knee);
      const shin = box(0.16, 0.19, 0.34, this.materials.pants, 0, 0, -0.17);
      knee.add(shin);
      const shoe = box(0.195, 0.29, 0.11, this.materials.shoes, 0, 0.045, -0.36);
      knee.add(shoe);
      if (side < 0) { this.kneeL = knee; this.shoeL = shoe; }
      else { this.kneeR = knee; this.shoeR = shoe; }
    }
  }

  _buildUpperBody() {
    this.upperBody = new THREE.Group();
    this.upperBody.position.set(0, 0, 0.80);
    this.upperBodyBaseZ = 0.80;
    this.visual.add(this.upperBody);

    this.torso = box(0.53, 0.30, 0.54, this.materials.jacket, 0, 0, 0.285);
    this.upperBody.add(this.torso);

    this.armL = new THREE.Group();
    this.armR = new THREE.Group();
    this.armL.position.set(-0.345, 0, 0.49);
    this.armR.position.set(0.345, 0, 0.49);
    this.upperBody.add(this.armL, this.armR);

    for (const [arm, side] of [[this.armL, -1], [this.armR, 1]]) {
      const shoulder = box(0.16, 0.19, 0.20, this.materials.jacket, 0, 0, 0.015);
      arm.add(shoulder);
      const upper = box(0.15, 0.18, 0.35, this.materials.jacket, 0, 0, -0.19);
      arm.add(upper);
      const elbow = new THREE.Group();
      elbow.position.set(0, 0, -0.37);
      arm.add(elbow);
      const forearm = box(0.14, 0.17, 0.33, this.materials.jacket, 0, 0, -0.165);
      elbow.add(forearm);
      const hand = box(0.145, 0.16, 0.145, this.materials.skin, 0, 0, -0.36);
      elbow.add(hand);
      if (side < 0) this.elbowL = elbow;
      else this.elbowR = elbow;
    }

    // 领口、前袋与胸前徽标。
    this.hood = box(0.37, 0.17, 0.14, this.materials.jacket, 0, -0.13, 0.50);
    this.upperBody.add(this.hood);
    this.pocket = box(0.29, 0.025, 0.13, this.materials.accent, 0, 0.158, 0.145);
    this.upperBody.add(this.pocket);
    this.decalTexture = createChestTexture('CHD', 0xf4f8ff, 0x1e55d9);
    this.decalMaterial = new THREE.MeshBasicMaterial({ map: this.decalTexture, transparent: true, depthWrite: false });
    this.decal = facingPlane(0.30, 0.19, this.decalMaterial, [0, 1, 0]);
    this.decal.position.set(0, 0.159, 0.33);
    this.upperBody.add(this.decal);

    this.backpack = box(0.39, 0.20, 0.40, this.materials.accent, 0, -0.225, 0.30);
    const backpackPocket = box(0.27, 0.06, 0.20, this.materials.jacket, 0, -0.335, 0.25);
    this.backpack.add(backpackPocket);
    this.upperBody.add(this.backpack);
  }

  _buildHead() {
    this.head = new THREE.Group();
    this.head.position.set(0, 0, 0.67);
    this.upperBody.add(this.head);

    const neck = box(0.15, 0.15, 0.12, this.materials.skin, 0, 0, -0.02);
    const skull = box(0.37, 0.34, 0.36, this.materials.skin, 0, 0, 0.18);
    const hairTop = box(0.385, 0.36, 0.11, this.materials.hair, 0, -0.008, 0.385);
    const hairBack = box(0.39, 0.11, 0.28, this.materials.hair, 0, -0.16, 0.24);
    const hairSideL = box(0.07, 0.31, 0.12, this.materials.hair, -0.196, -0.02, 0.34);
    const hairSideR = box(0.07, 0.31, 0.12, this.materials.hair, 0.196, -0.02, 0.34);
    this.head.add(neck, skull, hairTop, hairBack, hairSideL, hairSideR);

    this.eyeL = box(0.045, 0.018, 0.065, this.materials.eye, -0.085, 0.172, 0.235);
    this.eyeR = box(0.045, 0.018, 0.065, this.materials.eye, 0.085, 0.172, 0.235);
    this.mouth = box(0.095, 0.018, 0.022, this.materials.eye, 0, 0.174, 0.12);
    this.head.add(this.eyeL, this.eyeR, this.mouth);

    // 学士帽 / 流苏彩蛋。
    this.gradGroup = new THREE.Group();
    this.gradGroup.position.set(0, -0.02, 0.39);
    const board = box(0.58, 0.58, 0.065, this.materials.cap, 0, 0, 0.055);
    board.rotation.z = Math.PI / 4;
    const crown = box(0.32, 0.32, 0.15, this.materials.cap, 0, 0, -0.045);
    this.tasselPivot = new THREE.Group();
    this.tasselPivot.position.set(0.245, 0.10, 0.06);
    const tasselCord = box(0.022, 0.022, 0.30, this.materials.tassel, 0, 0, -0.14);
    const tasselTip = box(0.075, 0.075, 0.11, this.materials.tassel, 0, 0, -0.31);
    this.tasselPivot.add(tasselCord, tasselTip);
    this.gradGroup.add(board, crown, this.tasselPivot);
    this.head.add(this.gradGroup);
  }

  _buildOutfitParts() {
    this.gownSkirt = box(0.62, 0.36, 0.70, this.materials.jacket, 0, 0.005, -0.11);
    this.gownSkirt.visible = false;
    this.upperBody.add(this.gownSkirt);

    this.gownTrimL = box(0.045, 0.37, 0.71, this.materials.trim, -0.20, 0.005, -0.11);
    this.gownTrimR = box(0.045, 0.37, 0.71, this.materials.trim, 0.20, 0.005, -0.11);
    this.gownTrimL.visible = this.gownTrimR.visible = false;
    this.upperBody.add(this.gownTrimL, this.gownTrimR);
  }

  _buildShadow() {
    this.shadow = new THREE.Mesh(
      new THREE.PlaneGeometry(1.25, 1.25),
      new THREE.MeshBasicMaterial({
        map: createSoftShadowTexture(),
        transparent: true,
        opacity: 0.56,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
      }),
    );
    this.shadow.rotation.x = 0;
    this.shadow.renderOrder = 4;
    this.shadow.name = '主角柔和投影';
    this.scene.add(this.shadow);
  }

  setOutfit(id) {
    if (!OUTFITS[id]) id = 'changda-blue';
    this.outfitId = id;
    const p = OUTFITS[id];
    this.materials.jacket.color.setHex(p.jacket);
    this.materials.accent.color.setHex(p.jacketAccent);
    this.materials.pants.color.setHex(p.pants);
    this.materials.shoes.color.setHex(p.shoes);
    this.materials.skin.color.setHex(p.skin);
    this.materials.hair.color.setHex(p.hair);
    this.materials.cap.color.setHex(p.cap);
    this.materials.trim.color.setHex(p.trim);
    this.materials.tassel.color.setHex(p.tassel);
    this.materials.hair.emissive.setHex(0x000000);
    this.materials.accent.emissive.setHex(p.gown ? 0x000000 : 0x000000);
    this.gradGroup.visible = p.capVisible;
    this.gownSkirt.visible = p.gown;
    this.gownTrimL.visible = this.gownTrimR.visible = p.gown;
    this.decal.visible = p.decal;
    this.pocket.visible = !p.gown;
    this.hood.visible = p.hoodVisible;
    this.backpack.visible = !p.gown;
    this.materials.accent.color.setHex(p.backpack ?? p.jacketAccent);
    if (id === 'casual') this.materials.accent.color.setHex(0xf07b46);
    return id;
  }

  cycleOutfit() {
    const idx = OUTFIT_PRESETS.findIndex(o => o.id === this.outfitId);
    return this.setOutfit(OUTFIT_PRESETS[(idx + 1) % OUTFIT_PRESETS.length].id);
  }

  setFirstPerson(hidden) {
    this.firstPersonHidden = Boolean(hidden);
    this.root.visible = !this.firstPersonHidden;
    this.shadow.visible = !this.firstPersonHidden;
  }

  setTransform(x, y, z, heading, riding = false, lean = 0) {
    this.riding = riding;
    const h = heading ?? 0;
    const seatBack = riding ? -0.26 : 0;
    const seatLift = riding ? 0.14 : 0;
    this.root.position.set(
      x + Math.sin(h) * seatBack,
      y + Math.cos(h) * seatBack,
      z + seatLift,
    );
    this.root.rotation.z = -h;
    this.visual.rotation.y = riding ? (Number(lean) || 0) : 0;
  }

  setShadow(x, y, groundZ, height = 0) {
    if (this.firstPersonHidden) return;
    const s = Math.max(0.58, Math.min(1, 1 - height * 0.065));
    this.shadow.position.set(x, y, groundZ + 0.035);
    this.shadow.scale.set(s, s, 1);
    this.shadow.material.opacity = 0.56 * Math.max(0.32, 1 - height * 0.085);
  }

  update(dt, anim = {}) {
    this.time += dt;
    const speed = Math.max(0, Number(anim.speed) || 0);
    const moving = Boolean(anim.moving) && speed > 0.18;
    const running = Boolean(anim.running) && speed > 6.2;
    const riding = Boolean(anim.riding);
    const airborne = anim.onGround === false;
    const jumpCount = anim.jumpCount ?? 0;

    let legLTarget = 0, legRTarget = 0, kneeLTarget = 0, kneeRTarget = 0;
    let armLTarget = 0, armRTarget = 0, elbowLTarget = 0.08, elbowRTarget = 0.08;
    let armZTarget = 0.06, bodyLean = 0, bodyBob = 0;
    let torsoScale = 1;
    let stretch = 1;

    if (riding) {
      const crank = anim.crankAngle ?? 0;
      const pedal = 0.72;
      legLTarget = pedal + Math.sin(crank) * 0.34;
      legRTarget = pedal - Math.sin(crank) * 0.34;
      kneeLTarget = -(0.96 + 0.28 * Math.max(0, Math.sin(crank)));
      kneeRTarget = -(0.96 + 0.28 * Math.max(0, -Math.sin(crank)));
      armLTarget = armRTarget = 1.20;
      elbowLTarget = elbowRTarget = 0.22;
      armZTarget = 0.12;
      bodyLean = -0.17 - Math.min(0.09, speed * 0.006);
      bodyBob = Math.sin(this.time * 2.4) * 0.006;
    } else if (airborne) {
      const tuck = jumpCount >= 2 ? 0.72 : 0.54;
      legLTarget = tuck;
      legRTarget = tuck * 0.82;
      kneeLTarget = kneeRTarget = jumpCount >= 2 ? -1.26 : -1.02;
      armLTarget = armRTarget = -0.38;
      elbowLTarget = elbowRTarget = 0.42;
      armZTarget = 0.74;
      bodyLean = jumpCount >= 2 ? -0.12 : -0.04;
      stretch = 1 + Math.max(-0.035, Math.min(0.075, (anim.vz ?? 0) * 0.011));
    } else if (moving) {
      this.phase += dt * speed * (running ? 1.28 : 1.68);
      const motion = Math.min(1, speed / (running ? 8.8 : 5.2));
      const swing = (running ? 0.9 : 0.58) * motion;
      const s = Math.sin(this.phase);
      legLTarget = s * swing;
      legRTarget = -s * swing;
      kneeLTarget = -Math.max(0, -s) * (running ? 1.05 : 0.52) * motion;
      kneeRTarget = -Math.max(0, s) * (running ? 1.05 : 0.52) * motion;
      armLTarget = -s * swing * 0.78;
      armRTarget = s * swing * 0.78;
      elbowLTarget = elbowRTarget = running ? 0.82 : 0.26;
      armZTarget = 0.07;
      bodyLean = -(running ? 0.16 : 0.065) * motion;
      bodyBob = Math.abs(Math.sin(this.phase * 2)) * (running ? 0.045 : 0.024) - 0.015;
    } else {
      bodyBob = Math.sin(this.time * 2.05) * 0.012;
      torsoScale = 1 + Math.sin(this.time * 2.05 + 0.8) * 0.014;
      armLTarget = Math.sin(this.time * 1.55) * 0.035;
      armRTarget = -Math.sin(this.time * 1.55) * 0.035;
      armZTarget = 0.07;
    }

    const rate = riding ? 11 : airborne ? 13 : 15;
    this.legL.rotation.x = damp(this.legL.rotation.x, legLTarget, rate, dt);
    this.legR.rotation.x = damp(this.legR.rotation.x, legRTarget, rate, dt);
    this.kneeL.rotation.x = damp(this.kneeL.rotation.x, kneeLTarget, rate, dt);
    this.kneeR.rotation.x = damp(this.kneeR.rotation.x, kneeRTarget, rate, dt);
    this.armL.rotation.x = damp(this.armL.rotation.x, armLTarget, rate, dt);
    this.armR.rotation.x = damp(this.armR.rotation.x, armRTarget, rate, dt);
    this.armL.rotation.z = damp(this.armL.rotation.z, -armZTarget, rate * 0.8, dt);
    this.armR.rotation.z = damp(this.armR.rotation.z, armZTarget, rate * 0.8, dt);
    this.elbowL.rotation.x = damp(this.elbowL.rotation.x, elbowLTarget, rate, dt);
    this.elbowR.rotation.x = damp(this.elbowR.rotation.x, elbowRTarget, rate, dt);
    this.upperBody.rotation.x = damp(this.upperBody.rotation.x, bodyLean, 10, dt);
    this.upperBody.position.z = this.upperBodyBaseZ + bodyBob;
    this.torso.scale.z = damp(this.torso.scale.z, torsoScale, 12, dt);
    this.visual.scale.z = damp(this.visual.scale.z, stretch, 14, dt);
    const inv = 1 / Math.sqrt(this.visual.scale.z);
    this.visual.scale.x = damp(this.visual.scale.x, inv, 14, dt);
    this.visual.scale.y = damp(this.visual.scale.y, inv, 14, dt);

    if (this.gradGroup.visible) {
      this.tasselPivot.rotation.y = Math.sin(this.time * 3.3) * 0.11 + (moving ? Math.sin(this.phase) * 0.14 : 0);
      this.tasselPivot.rotation.x = Math.sin(this.time * 2.7) * 0.06;
    }
    this._animateMountBlend(anim.mountBlend ?? 1, dt);
  }

  _animateMountBlend(blend, dt) {
    const b = Math.max(0, Math.min(1, blend));
    this.upperBody.position.y = (1 - b) * -0.12;
  }

  dispose() {
    this.scene.remove(this.root, this.shadow);
    this.root.traverse(obj => {
      if (obj.geometry) obj.geometry.dispose();
      if (obj.material && !Object.values(this.materials).includes(obj.material)) obj.material.dispose?.();
    });
    this.shadow.geometry.dispose();
    this.shadow.material.map?.dispose();
    this.shadow.material.dispose();
  }
}
