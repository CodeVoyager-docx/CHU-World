const cx = -1167, cy = 106;
const c = Math.cos(0.029), s = Math.sin(0.029);

export function worldToSunkenUv(x, y) {
  const dx = x - cx, dy = y - cy;
  return [c * dx - s * dy, s * dx + c * dy];
}

export function sunkenUvToWorld(u, v) {
  return [cx + c * u + s * v, cy - s * u + c * v];
}

export function isInSunkenPitWorld(x, y) {
  const [u, v] = worldToSunkenUv(x, y);
  return (u >= -43 && u <= -29.5 && v >= -10 && v <= 16.5)
    || (u >= -31.5 && u <= -15.5 && v >= 7 && v <= 16.5);
}
