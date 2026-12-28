/**
 * hibuaa 风格竖直青金光柱 + 地面扩散光环（约 1.2s 淡出），
 * 以及二段跳 / 起跳使用的轻量粒子反馈。
 * - 常驻单盏池化 PointLight（intensity=0 休眠），消除增删光源引发的全场景 shader 重编译（P3-01）
 * - 共享几何与光柱对象池复用，零频繁 GPU buffer 分配/销毁
 */
import * as THREE from 'three';

const beamVertex = `
  varying vec2 vUv;
  void main(){
    vUv=uv;
    gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
  }
`;

const beamFragment = `
  precision highp float;
  varying vec2 vUv;
  uniform float uTime,uOpacity,uHue;
  void main(){
    float up=fract(vUv.y);
    float band=.42+.58*pow(.5+.5*sin(up*74.-uTime*8.5),4.);
    float streak=.5+.5*sin(vUv.x*18.84+uTime*2.1+up*7.);
    float edge=pow(max(0.,1.-abs(vUv.x-.5)*2.),1.6);
    float edgeGlow=pow(max(0.,1.-abs(vUv.x-.5)*2.),5.);
    vec3 cyan=vec3(.16,.94,1.);
    vec3 gold=vec3(1.,.84,.37);
    vec3 col=mix(cyan,gold,clamp(.23+.5*sin(up*10.+uHue*6.28-uTime*1.6),0.,1.));
    float vertical=smoothstep(0.,.06,up)*(1.-smoothstep(.76,1.,up));
    float alpha=uOpacity*vertical*(.08+.18*streak+.24*band*edge+.54*edgeGlow);
    if(alpha<.006)discard;
    gl_FragColor=vec4(col*(1.15+.65*band)+gold*edgeGlow*.45,alpha);
  }
`;

const ringFragment = `
  precision highp float;
  varying vec2 vUv;
  uniform vec3 uColor;
  uniform float uOpacity;
  void main(){
    vec2 p=vUv*2.-1.;
    float r=length(p);
    float edge=smoothstep(.68,.82,r)*(1.-smoothstep(.88,1.,r));
    float fill=(1.-smoothstep(0.,.92,r))*.14;
    float a=(edge+fill)*uOpacity;
    if(a<.006)discard;
    gl_FragColor=vec4(uColor*(1.35+edge*.8),a);
  }
`;

function additiveMaterial(params = {}) {
  return new THREE.MeshBasicMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    ...params,
  });
}

const SPARK_COUNT = 54;

export class TeleportEffectManager {
  constructor(scene) {
    this.scene = scene;
    this.effects = [];
    this._beamPool = [];
    this._impactPool = [];

    // 共享几何体（实例销毁时释放，光柱生命周期内复用）
    this._outerGeo = new THREE.CylinderGeometry(0.68, 0.82, 12, 24, 1, true);
    this._innerGeo = new THREE.CylinderGeometry(0.22, 0.30, 12, 18, 1, true);
    this._outerRingGeo = new THREE.PlaneGeometry(3.4, 3.4);
    this._innerRingGeo = new THREE.PlaneGeometry(1.5, 1.5);
    this._burstRingGeo = new THREE.RingGeometry(0.28, 0.4, 32);

    // 常驻 1 盏池化点光源，不增删场景灯光数量，彻底杜绝 shader 重编译
    this.flashLight = new THREE.PointLight(0x59efff, 0, 32, 1.6);
    this.flashLight.name = 'CHU-World 传送池化光源';
    this.flashLight.visible = true;
    this.scene?.add?.(this.flashLight);
  }

  _acquireBeamRig() {
    if (this._beamPool.length > 0) {
      const rig = this._beamPool.pop();
      rig.group.visible = true;
      return rig;
    }
    const group = new THREE.Group();
    group.name = 'CHU-World 光柱传送';

    const outerU = { uTime: { value: 0 }, uOpacity: { value: 0 }, uHue: { value: 0.15 } };
    const innerU = { uTime: { value: 0 }, uOpacity: { value: 0 }, uHue: { value: 0.72 } };
    const outer = new THREE.Mesh(
      this._outerGeo,
      new THREE.ShaderMaterial({
        uniforms: outerU, vertexShader: beamVertex, fragmentShader: beamFragment,
        transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      }),
    );
    outer.rotation.x = Math.PI / 2;
    outer.position.z = 6;
    outer.renderOrder = 40;
    const inner = new THREE.Mesh(
      this._innerGeo,
      new THREE.ShaderMaterial({
        uniforms: innerU, vertexShader: beamVertex, fragmentShader: beamFragment,
        transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      }),
    );
    inner.rotation.x = Math.PI / 2;
    inner.position.z = 6;
    inner.renderOrder = 41;
    group.add(outer, inner);

    const outerRingMat = new THREE.ShaderMaterial({
      uniforms: { uColor: { value: new THREE.Color(0x45efff) }, uOpacity: { value: 0 } },
      vertexShader: beamVertex, fragmentShader: ringFragment,
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    });
    const outerRing = new THREE.Mesh(this._outerRingGeo, outerRingMat);
    outerRing.position.z = 0.06;
    outerRing.renderOrder = 42;
    const innerRingMat = new THREE.ShaderMaterial({
      uniforms: { uColor: { value: new THREE.Color(0xffd267) }, uOpacity: { value: 0 } },
      vertexShader: beamVertex, fragmentShader: ringFragment,
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    });
    const innerRing = new THREE.Mesh(this._innerRingGeo, innerRingMat);
    innerRing.position.z = 0.075;
    innerRing.renderOrder = 43;
    group.add(outerRing, innerRing);

    const pos = new Float32Array(SPARK_COUNT * 3);
    const seed = new Float32Array(SPARK_COUNT);
    const sparkGeo = new THREE.BufferGeometry();
    sparkGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const sparkMat = new THREE.PointsMaterial({
      color: 0x7cf8ff, size: 0.16, sizeAttenuation: true, transparent: true,
      opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending,
    });
    const sparks = new THREE.Points(sparkGeo, sparkMat);
    sparks.renderOrder = 44;
    group.add(sparks);
    this.scene?.add?.(group);

    return {
      group, outerU, innerU, outerRingMat, innerRingMat,
      sparks, sparkMat, sparkGeo, seed, outer, inner, outerRing, innerRing,
    };
  }

  _disposeBeamRig(rig) {
    this.scene?.remove?.(rig.group);
    rig.outer.material.dispose();
    rig.inner.material.dispose();
    rig.outerRingMat.dispose();
    rig.innerRingMat.dispose();
    rig.sparkGeo.dispose();
    rig.sparkMat.dispose();
  }

  spawnBeam(x, y, z = 0, duration = 1.2) {
    const rig = this._acquireBeamRig();
    const start = performance.now() * 0.001;
    rig.group.position.set(x, y, z);

    const pos = rig.sparkGeo.attributes.position.array;
    for (let i = 0; i < SPARK_COUNT; i++) {
      const angle = Math.random() * Math.PI * 2;
      const radius = 0.25 + Math.random() * 0.68;
      pos[i * 3] = Math.cos(angle) * radius;
      pos[i * 3 + 1] = Math.sin(angle) * radius;
      pos[i * 3 + 2] = Math.random() * 10.5;
      rig.seed[i] = Math.random();
    }
    rig.sparkGeo.attributes.position.needsUpdate = true;

    const effect = {
      kind: 'beam',
      ...rig,
      start,
      duration,
      elapsed: 0,
      x,
      y,
      z,
    };
    this.effects.push(effect);
    return effect;
  }

  spawnJumpBurst(x, y, z = 0, color = 0x80f3ff, strong = false) {
    const group = new THREE.Group();
    group.name = '二段跳粒子';
    group.position.set(x, y, z + 0.08);
    const count = strong ? 26 : 14;
    const positions = new Float32Array(count * 3);
    const velocities = [];
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + Math.random() * 0.5;
      const r = 0.1 + Math.random() * 0.22;
      positions[i * 3] = Math.cos(a) * r;
      positions[i * 3 + 1] = Math.sin(a) * r;
      positions[i * 3 + 2] = Math.random() * 0.15;
      const speed = (strong ? 1.8 : 1.15) * (0.55 + Math.random() * 0.8);
      velocities.push([Math.cos(a) * speed, Math.sin(a) * speed, 0.8 + Math.random() * 1.3]);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.PointsMaterial({
      color, size: strong ? 0.17 : 0.12, sizeAttenuation: true, transparent: true,
      opacity: 0.92, depthWrite: false, blending: THREE.AdditiveBlending,
    });
    const points = new THREE.Points(geo, mat);
    points.renderOrder = 45;
    group.add(points);
    const ringMat = additiveMaterial({ color, opacity: 0.75 });
    const ring = new THREE.Mesh(this._burstRingGeo, ringMat);
    ring.position.z = 0.01;
    ring.renderOrder = 46;
    group.add(ring);
    this.scene?.add?.(group);
    const effect = {
      kind: 'burst', group, elapsed: 0, duration: strong ? 0.56 : 0.38,
      positions, velocities, geo, mat, ring, ringMat, strong,
    };
    this.effects.push(effect);
    return effect;
  }

  spawnKnockImpact(x, y, z) {
    const e = this._impactPool.pop();
    if (!e) {
      if (this.effects.filter(fx => fx.impact).length >= 6) return;
      const burst = this.spawnJumpBurst(x, y, z, 0xffc76d, true);
      burst.impact = true;
      burst.initial = burst.positions.slice();
      return;
    }
    e.positions.set(e.initial);
    for (const v of e.velocities) v[2] = 0.8 + Math.random() * 1.3;
    e.group.position.set(x, y, z + 0.08);
    e.group.visible = true;
    e.elapsed = 0;
    this.effects.push(e);
  }

  update(dt) {
    let maxLightIntensity = 0;
    let lightX = 0;
    let lightY = 0;
    let lightZ = 2.8;

    for (let i = this.effects.length - 1; i >= 0; i--) {
      const e = this.effects[i];
      e.elapsed += dt;
      const t = Math.min(1, e.elapsed / e.duration);
      if (e.kind === 'beam') {
        const fadeIn = Math.min(1, e.elapsed / 0.1);
        const fadeOut = Math.max(0, 1 - Math.max(0, t - 0.42) / 0.58);
        const opacity = fadeIn * fadeOut;
        const time = e.start + e.elapsed;
        e.outerU.uTime.value = time;
        e.innerU.uTime.value = time;
        e.outerU.uOpacity.value = opacity;
        e.innerU.uOpacity.value = opacity * 1.25;
        e.outer.material.opacity = opacity;
        e.outerRingMat.uniforms.uOpacity.value = opacity * 1.35;
        e.innerRingMat.uniforms.uOpacity.value = opacity * 1.15;
        const grow = 0.45 + 1.25 * Math.min(1, t * 1.45);
        e.outerRing.scale.setScalar(grow);
        e.innerRing.scale.setScalar(0.55 + t * 2.1);
        e.innerRing.rotation.z = t * 0.6;
        e.outer.scale.x = e.outer.scale.y = 0.82 + Math.min(1, t * 1.7) * 0.31;
        e.inner.scale.x = e.inner.scale.y = 0.65 + Math.min(1, t * 1.7) * 0.25;
        const p = e.sparkGeo.attributes.position.array;
        for (let k = 0; k < SPARK_COUNT; k++) {
          p[k * 3 + 2] += dt * (1.35 + e.seed[k] * 2.05);
          if (p[k * 3 + 2] > 11.5) p[k * 3 + 2] -= 11.2;
        }
        e.sparkGeo.attributes.position.needsUpdate = true;
        e.sparkMat.opacity = opacity * 0.88;

        const intensity = 130 * opacity * Math.sin(Math.min(1, t * 2.4) * Math.PI * 0.5);
        if (intensity > maxLightIntensity) {
          maxLightIntensity = intensity;
          lightX = e.x;
          lightY = e.y;
          lightZ = e.z + 2.8;
        }
      } else {
        const pos = e.geo.attributes.position.array;
        for (let k = 0; k < e.velocities.length; k++) {
          const v = e.velocities[k];
          pos[k * 3] += v[0] * dt;
          pos[k * 3 + 1] += v[1] * dt;
          pos[k * 3 + 2] += v[2] * dt;
          v[2] -= 4.2 * dt;
        }
        e.geo.attributes.position.needsUpdate = true;
        e.mat.opacity = (1 - t) * 0.9;
        e.ring.scale.setScalar(0.65 + t * (e.strong ? 3.0 : 2.1));
        e.ringMat.opacity = (1 - t) * 0.72;
      }
      if (t >= 1) {
        if (e.kind === 'beam') {
          e.group.visible = false;
          if (this._beamPool.length < 4) {
            this._beamPool.push(e);
          } else {
            this._disposeBeamRig(e);
          }
        } else if (e.impact && this._impactPool.length < 6) {
          e.group.visible = false;
          this._impactPool.push(e);
        } else {
          this.scene?.remove?.(e.group);
          e.geo.dispose();
          e.mat.dispose();
          e.ringMat.dispose();
        }
        this.effects.splice(i, 1);
      }
    }

    if (this.flashLight) {
      this.flashLight.intensity = maxLightIntensity;
      if (maxLightIntensity > 0) {
        this.flashLight.position.set(lightX, lightY, lightZ);
      }
    }
  }

  get activeCount() {
    return this.effects.length;
  }

  dispose() {
    this.effects.push(...this._impactPool);
    this._impactPool.length = 0;
    for (const e of this.effects) {
      if (e.kind === 'beam') this._disposeBeamRig(e);
      else {
        this.scene?.remove?.(e.group);
        e.geo.dispose();
        e.mat.dispose();
        e.ringMat.dispose();
      }
    }
    this.effects.length = 0;
    for (const rig of this._beamPool) this._disposeBeamRig(rig);
    this._beamPool.length = 0;
    if (this.flashLight) {
      this.scene?.remove?.(this.flashLight);
      this.flashLight = null;
    }
    this._outerGeo.dispose();
    this._innerGeo.dispose();
    this._outerRingGeo.dispose();
    this._innerRingGeo.dispose();
    this._burstRingGeo.dispose();
  }
}
