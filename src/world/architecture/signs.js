import * as THREE from 'three';

// 全部立面标牌共用一张本地生成的图集，一次绘制。字面与承托墙体分开，不加入行走碰撞。
export function makeSignMesh(signs) {
  if (!signs.length) return null;
  const side = 128;
  const columns = Math.ceil(Math.sqrt(signs.length));
  const rows = Math.ceil(signs.length / columns);
  const canvas = document.createElement('canvas');
  canvas.width = side * columns;
  canvas.height = side * rows;
  const ctx = canvas.getContext('2d');
  const vertices = [], uv = [], indices = [];
  signs.forEach(({ quad, text, round = false, color }, i) => {
    const x = (i % columns) * side, y = Math.floor(i / columns) * side;
    const cx = x + side / 2, cy = y + side / 2;
    if (round) {
      ctx.beginPath();
      ctx.arc(cx, cy, 59, 0, 2 * Math.PI);
      ctx.fillStyle = '#ab1923';
      ctx.fill();
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = '#ce9f53';
      ctx.stroke();
    }
    ctx.fillStyle = color ?? (round ? '#ffda68' : '#fff5ea');
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 101px "STSong", "SimSun", "Songti SC", serif';
    ctx.fillText(text, cx, cy + 5, 116);
    for (const v of quad) vertices.push(...v);
    const l = (x + 2) / canvas.width, r = (x + side - 2) / canvas.width;
    const t = 1 - (y + 2) / canvas.height, b = 1 - (y + side - 2) / canvas.height;
    uv.push(l, b, r, b, r, t, l, t);
    for (const k of [0, 1, 2, 0, 2, 3]) indices.push(4 * i + k);
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  const material = new THREE.MeshLambertMaterial({
    map, alphaTest: 0.38, emissiveMap: map, emissive: 0xffffff, emissiveIntensity: 0.55,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = '校园立面标牌';
  return mesh;
}
