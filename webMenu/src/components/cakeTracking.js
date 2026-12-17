// Track each detection against its original RGB patch to avoid accumulating drift.
export const SIZE = 64;

function patchError(source, current, x, y, dx, dy, radius) {
  let sum = 0;
  let count = 0;
  for (let row = y - radius; row <= y + radius; row += 2) {
    if (row < 0 || row >= SIZE || row + dy < 0 || row + dy >= SIZE) continue;
    for (let col = x - radius; col <= x + radius; col += 2) {
      if (col < 0 || col >= SIZE || col + dx < 0 || col + dx >= SIZE) continue;
      const a = (row * SIZE + col) * 4;
      const b = a + (dy * SIZE + dx) * 4;
      for (let c = 0; c < 3; c++) sum += Math.abs(source[a+c] - current[b+c]);
      count++;
    }
  }
  return count >= (radius + 1) ** 2 / 2 ? sum / (3 * count) : Infinity;
}

export function trackCake(source, current, cake, previous = [0, 0], range = 4) {
  const [x, y] = cake.center.map(value => Math.floor(value * SIZE));
  const points = cake.outlines.flat();
  const radius = Math.max(4, Math.min(10, Math.round(Math.sqrt(points.reduce(
    (max, [u, v]) => Math.max(max, (u * SIZE - x) ** 2 + (v * SIZE - y) ** 2), 0
  )) * 0.75)));
  const [px, py] = previous;
  let best = Infinity;
  let offset;
  for (let dy = py - range; dy <= py + range; dy++) {
    if (y + dy < 0 || y + dy >= SIZE) continue;
    for (let dx = px - range; dx <= px + range; dx++) {
      if (x + dx < 0 || x + dx >= SIZE) continue;
      const score = patchError(source, current, x, y, dx, dy, radius)
        + 0.6 * (Math.abs(dx - px) + Math.abs(dy - py));
      if (score < best) {
        best = score;
        offset = [dx, dy];
      }
    }
  }
  return best < 32 ? { offset, error: best } : null;
}
