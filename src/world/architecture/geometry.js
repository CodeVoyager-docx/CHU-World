// 和离线模型一样使用米、Z 向上、RGBA 中的 A 表示材质编号。
// 每个建筑一次提交。第 0 级是实体和远景轮廓，后续级只加门窗、压条等细部。
export const STONE = [0xd9d6ca, 15];
export const WHITE = [0xecebe5, 15];
export const METAL = [0xbac2c6, 9];
export const DARK = [0x35444c, 9];
export const GLASS = [0x487591, 4];
export const PAVING = [0xb8b5aa, 12];
export const rad = degrees => degrees * Math.PI / 180;

const sides = [0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7,
  0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7];
const face = [0, 1, 2, 0, 2, 3];

export class BuildingMesh {
  constructor(name, group = 'wall') {
    this.name = name;
    this.group = group;
    this.xyz = [];
    this.colors = [];
    this.layers = Array.from({ length: 6 }, () => []);
  }

  add(points, [rgb, material], lod = 0) {
    const first = this.xyz.length / 3;
    for (const p of points) {
      this.xyz.push(...p);
      this.colors.push(rgb >> 16, (rgb >> 8) & 255, rgb & 255, material);
    }
    for (const j of points.length === 4 ? face : sides) this.layers[lod].push(first + j);
  }

  // 逆时针四边形沿 Z 轴拉伸，也可给出两端不同的高度制作坡道。
  prism(plan, bottom, top, paint, lod = 0) {
    const surface = h => plan.map(([x, y], i) => [x, y, Array.isArray(h) ? h[i] : h]);
    this.add([...surface(bottom), ...surface(top)], paint, lod);
  }

  box(x, y, z, width, depth, height, paint, lod = 0, yaw = 0) {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const dx = width * c / 2, dy = width * s / 2;
    const ex = depth * s / 2, ey = depth * c / 2;
    this.prism([[x - dx + ex, y - dy - ey], [x + dx + ex, y + dy - ey],
      [x + dx - ex, y + dy + ey], [x - dx - ex, y - dy + ey]],
    z - height / 2, z + height / 2, paint, lod);
  }

  wall(a, b, bottom, top, depth, paint, lod = 0) {
    const dx = b[0] - a[0], dy = b[1] - a[1];
    this.box((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (top + bottom) / 2,
      Math.hypot(dx, dy), depth, top - bottom, paint, lod, Math.atan2(dy, dx));
  }

  // 以建筑立面为局部坐标系。面对建筑时 u 向右，v 朝室外，Z 仍是校园标高。
  facade(x, y, yaw = 0) {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const at = (u, v, z) => [x + u * c + v * s, y + u * s - v * c, z];
    const box = (u, v, z, width, depth, height, paint, lod) =>
      this.box(...at(u, v, z), width, depth, height, paint, lod, yaw);
    const panel = (left, right, v, bottom, top, depth, paint, lod) =>
      box((left + right) / 2, v, (bottom + top) / 2, right - left, depth, top - bottom, paint, lod);
    const glyph = (text, u, v, z, size, options = {}) => {
      const h = size / 2;
      const quad = [at(u - h, v, z - h), at(u + h, v, z - h), at(u + h, v, z + h), at(u - h, v, z + h)];
      return { text, quad, ...options };
    };
    return { at, box, panel, glyph };
  }

  // 方管的截面始终垂直于轴线，支持空间索、檐口和斜撑。
  beam(a, b, width, height, paint, lod = 0) {
    const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
    const xy = Math.hypot(dx, dy), length = Math.hypot(xy, dz);
    const u = xy ? dx / xy : 1, v = xy ? dy / xy : 0;
    const end = ([x, y, z]) => {
      const corner = (w, h) => [x - v * w - u * h * dz / length,
        y + u * w - v * h * dz / length, z + xy * h / length];
      const w = width / 2, h = height / 2;
      return [corner(-w, -h), corner(w, -h), corner(w, h), corner(-w, h)];
    };
    this.add([...end(a), ...end(b)], paint, lod);
  }

  submit(add, transforms = [[]]) {
    const n = this.xyz.length / 3;
    if (!n) return;
    const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < this.xyz.length; i++) {
      const k = i % 3;
      min[k] = Math.min(min[k], this.xyz[i]);
      max[k] = Math.max(max[k], this.xyz[i]);
    }
    const c = min.map((v, k) => (v + max[k]) / 2);
    const r = Math.hypot(...max.map((v, k) => v - c[k]));
    const xyz = Float32Array.from(this.xyz, (v, i) => v - c[i % 3]);
    let count = 0;
    const cuts = this.layers.map(layer => count += layer.length);
    const Index = n < 65535 ? Uint16Array : Uint32Array;
    add({ name: this.name, g: this.group, c, r, n, cuts, t: transforms },
      xyz, new Uint8Array(this.colors), new Index(this.layers.flat()));
  }
}
