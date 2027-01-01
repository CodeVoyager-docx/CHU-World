// Clipper 使用整数。毫米只用于避免相邻折线舍入裂缝，不代表影像的定位精度。
import ClipperLib from 'clipper-lib';
import { ShapeUtils, Vector2 } from 'three';
import { BuildingMesh } from './geometry.js';
import { districts } from './streetLayout.js';

const { Clipper, ClipperOffset, PolyTree, ClipType, PolyType, JoinType, EndType, PolyFillType } = ClipperLib;
const scale = 1000;
const points = line => line.map(([x, y]) => ({ X: Math.round(x * scale), Y: Math.round(y * scale) }));
function ring(outline) {
  const p = points(outline);
  return Clipper.Orientation(p) ? p : p.reverse();
}

function combine(subject, clip, operation) {
  const tree = new PolyTree();
  if (!subject.length) return tree;
  const c = new Clipper();
  c.AddPaths(subject, PolyType.ptSubject, true);
  c.AddPaths(clip, PolyType.ptClip, true);
  c.Execute(operation, tree, PolyFillType.pftNonZero, PolyFillType.pftNonZero);
  return tree;
}

// 闭合的花坛环路须留内孔。对接楼门和路缘的端点用平口，不让端帽伸进室内。
function strip({ points: line, width }, roundEnds = false) {
  const p = points(line);
  const closed = p[0].X === p.at(-1).X && p[0].Y === p.at(-1).Y;
  if (closed) p.pop();
  const offset = new ClipperOffset(2, 0.03 * scale);
  offset.AddPath(p, JoinType.jtRound, closed ? EndType.etClosedLine : roundEnds ? EndType.etOpenRound : EndType.etOpenButt);
  const paths = [];
  offset.Execute(paths, width * scale / 2);
  return paths;
}

// 旧草坪轮廓按整块绿地采集，甚至包住了楼间路。先扣掉铺装，步行检测仍按原有草地规则执行。
// 仅在受影响的地块上做布尔差。分裂的绿地各自保留内环，圆形树池仍属于草地。
export function trimGrass(data) {
  if (!data.features?.some(f => f.id === 255698431)) return;
  const zones = districts.map(({ paths, pads, flares = [] }) => {
    // 寻路会在端点以人物半径检查草地，路口中心也必须扣掉对应的通行空间。
    const cover = [...paths.flatMap(p => strip(p, true)), ...pads.map(ring), ...flares.map(ring)];
    const bounds = Clipper.GetBounds(cover);
    return { cover, bounds };
  });
  let nextId = -10000;
  data.features = data.features.flatMap(f => {
    const p = f.properties;
    if (f.geometry?.type !== 'Polygon' || (p?.landuse !== 'grass' && p?.leisure !== 'garden')) return f;
    const lawn = f.geometry.coordinates.map((loop, i) => i ? ring(loop).reverse() : ring(loop));
    const b = Clipper.GetBounds(lawn);
    const cut = zones.filter(({ bounds: a }) => a.left < b.right && a.right > b.left &&
      a.top < b.bottom && a.bottom > b.top).flatMap(area => area.cover);
    if (!cut.length) return f;
    const result = combine(lawn, cut, ClipType.ctDifference);
    const pieces = [];
    function visit(node) {
      if (node.Contour().length && !node.IsHole()) {
        const coordinates = [node, ...node.Childs()].map(part => {
          const pts = part.Contour().map(v => [v.X / scale, v.Y / scale]);
          return [...pts, [...pts[0]]];
        });
        pieces.push({ ...f, id: pieces.length ? nextId-- : f.id, geometry: { type: 'Polygon', coordinates } });
      }
      node.Childs().forEach(visit);
    }
    visit(result);
    return pieces;
  });
}

function lay(mesh, node, z, rgb, material) {
  if (node.Contour().length && !node.IsHole()) {
    const convert = n => n.Contour().map(({ X, Y }) => new Vector2(X / scale, Y / scale));
    const outer = convert(node), holes = node.Childs().map(convert);
    const faces = ShapeUtils.triangulateShape(outer, holes);
    const start = mesh.xyz.length / 3;
    for (const loop of [outer, ...holes]) {
      for (const { x, y } of loop) {
        mesh.xyz.push(x, y, z);
        mesh.colors.push(rgb >> 16, (rgb >> 8) & 255, rgb & 255, material);
      }
    }
    for (const [a, b, c] of faces) mesh.layers[0].push(start + a, start + b, start + c);
  }
  for (const child of node.Childs()) lay(mesh, child, z, rgb, material);
}

// 只给合并后的外缘和花池内壁封边。地砖与压边之间不再生成两张重叠的侧面。
function sides(mesh, outlines, z) {
  for (const loop of outlines) {
    let a = loop.at(-1);
    for (const b of loop) {
      const x = a.X / scale, y = a.Y / scale, u = b.X / scale, v = b.Y / scale;
      mesh.add([[x, y, .018], [u, v, .018], [u, v, z], [x, y, z]], [0x85837e, 16], 1);
      a = b;
    }
  }
}

export function buildStreets(add) {
  for (const { name, masks, paths, pads, brick, flares = [], roadZ = .089, roadColor = 0x696c6d } of districts) {
    const m = new BuildingMesh(name + ' · 路面与收边', 'land');
    const paved = [...pads.map(ring), ...paths.filter(p => p.surface === 'pave').flatMap(p => strip(p))];
    const asphalt = [...flares.map(ring), ...paths.filter(p => p.surface === 'asphalt').flatMap(p => strip(p))];
    const trim = pieces => combine(pieces, masks.map(ring), ClipType.ctIntersection);
    const roads = trim(asphalt);
    const pavement = trim(asphalt.length ? Clipper.PolyTreeToPaths(combine(paved, asphalt, ClipType.ctDifference)) : paved);
    lay(m, roads, roadZ, roadColor, 13);
    sides(m, Clipper.PolyTreeToPaths(roads), roadZ);
    const outlines = Clipper.PolyTreeToPaths(pavement);
    if (outlines.length) {
      sides(m, outlines, .124);
      // 先合并全部支路，再沿整体外缘做 16 cm 的收边。交叉口内部没有路缘或共面闪烁。
      const offset = new ClipperOffset(2, 14);
      offset.AddPaths(outlines, JoinType.jtRound, EndType.etClosedPolygon);
      const core = [];
      offset.Execute(core, -160);
      lay(m, combine(outlines, core, ClipType.ctDifference), .124, 0x9f988b, 16);
      // 红砖与普通铺装从同一个内环分切，交界不抬高，不重复铺面。
      const tint = brick ? [ring(brick)] : [];
      if (brick) lay(m, combine(core, tint, ClipType.ctIntersection), .124, 0xb6806c, 12);
      lay(m, combine(core, tint, ClipType.ctDifference), .124, 0xc3b7a7, 12);
    }
    m.submit(add);
  }
}
