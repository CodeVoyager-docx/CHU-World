// 旧道路、台阶接坡和白线各是一张跨校区大网格。按半平面切三角形，
// 保留边界外的部分和六级 LOD 索引，防止只按重心删面在路缘撕开长缝。
import { districts } from './streetLayout.js';

const windows = districts.flatMap(({ masks, asphalt }) => masks.map(ring => {
  const xs = ring.map(p => p[0]), ys = ring.map(p => p[1]);
  return {
    asphalt, left: Math.min(...xs), right: Math.max(...xs), bottom: Math.min(...ys), top: Math.max(...ys),
    edges: ring.map(([x, y], i) => {
      const [u, v] = ring[(i + 1) % ring.length];
      return ([a, b]) => (u - x) * (b - y) - (v - y) * (a - x);
    }),
  };
}));

// 依次留下每条边外侧的一片，仅把剩下的内片交给下一条边。
function subtract(face, { edges }) {
  const parts = [];
  for (const distance of edges) {
    const inside = [], outside = [];
    let prev = face.at(-1), a = distance(prev);
    for (const p of face) {
      const b = distance(p);
      if ((a < 0) !== (b < 0)) {
        const t = a / (a - b);
        const q = [0, 1, 2].map(k => prev[k] + (p[k] - prev[k]) * t);
        inside.push(q);
        outside.push(q);
      }
      (b < 0 ? outside : inside).push(p);
      prev = p;
      a = b;
    }
    if (outside.length >= 3) parts.push(outside);
    if (inside.length < 3) break;
    face = inside;
  }
  return parts;
}

// 裁切点写回 Float32 后可能与端点重合。按最终三维坐标判面积，保留竖直路缘。
function hasArea(a, b, c, cx, cy) {
  const x = Math.fround(a[0] - cx), y = Math.fround(a[1] - cy), z = Math.fround(a[2]);
  const u = Math.fround(b[0] - cx) - x, v = Math.fround(b[1] - cy) - y, w = Math.fround(b[2]) - z;
  const r = Math.fround(c[0] - cx) - x, s = Math.fround(c[1] - cy) - y, t = Math.fround(c[2]) - z;
  return Math.hypot(v * t - w * s, w * r - u * t, u * s - v * r) > 2e-7;
}

const roads = '渭水校区 · 道路与路缘石';
const paint = '校园道路 · 导向箭头与人行道';
const ramps = '各楼步行入口 · 路缘与接坡铺面';

export function trimOldStreets(spec, xyz, colors, ind) {
  if (spec.name !== roads && spec.name !== paint && spec.name !== ramps) return null;
  const [cx, cy] = spec.c;
  const indices = [], cuts = [], extra = [], rgba = [];
  const vertex = i => [xyz[3 * i] + cx, xyz[3 * i + 1] + cy, xyz[3 * i + 2], i];
  let cursor = 0;
  for (const end of spec.cuts) {
    for (; cursor < end; cursor += 3) {
      const a = ind[cursor], b = ind[cursor + 1], c = ind[cursor + 2];
      const x1 = xyz[a * 3], x2 = xyz[b * 3], x3 = xyz[c * 3];
      const y1 = xyz[a * 3 + 1], y2 = xyz[b * 3 + 1], y3 = xyz[c * 3 + 1];
      const l = cx + Math.min(x1, x2, x3), r = cx + Math.max(x1, x2, x3);
      const bottom = cy + Math.min(y1, y2, y3), top = cy + Math.max(y1, y2, y3);
      const pavement = spec.name === ramps || (spec.name === roads && colors[a * 4 + 3] === 12);
      let faces;
      for (const box of windows) {
        if ((!pavement && !box.asphalt) || l > box.right || r < box.left || top < box.bottom || bottom > box.top) continue;
        faces ??= [[vertex(a), vertex(b), vertex(c)]];
        faces = faces.flatMap(face => subtract(face, box));
        if (!faces.length) break;
      }
      if (!faces) {
        indices.push(a, b, c);
        continue;
      }
      for (const piece of faces) {
        const ids = piece.map(p => {
          if (p.length === 3) {
            p.push(spec.n + extra.length / 3);
            extra.push(p[0] - cx, p[1] - cy, p[2]);
            rgba.push(...colors.subarray(a * 4, a * 4 + 4));
          }
          return p[3];
        });
        for (let i = 2; i < ids.length; i++) {
          if (hasArea(piece[0], piece[i - 1], piece[i], cx, cy)) indices.push(ids[0], ids[i - 1], ids[i]);
        }
      }
    }
    cuts.push(indices.length);
  }
  const n = spec.n + extra.length / 3;
  const pos = new Float32Array(n * 3), attrs = new Uint8Array(n * 4);
  pos.set(xyz);
  pos.set(extra, xyz.length);
  attrs.set(colors);
  attrs.set(rgba, colors.length);
  const Index = n < 65535 ? Uint16Array : Uint32Array;
  return [{ ...spec, n, cuts }, pos, attrs, new Index(indices)];
}
