/**
 * The arithmetic of the bridge's baked ambient shadowing (aovolume.ts), shared with the worker that does it
 * (aovolume.worker.ts): from each cell of the room, short rays sent out all round to see how many are stopped nearby.
 */

/** How far the rays reach, in cells. */
export const REACH = 6;

/** Directions spread evenly all round. */
export function allRound(n: number): [number, number, number][] {
  const out: [number, number, number][] = [];
  for (let i = 0; i < n; i++) {
    const y = 1 - (2 * (i + 0.5)) / n, r = Math.sqrt(1 - y * y), a = i * Math.PI * (3 - Math.sqrt(5));
    out.push([r * Math.cos(a), y, r * Math.sin(a)]);
  }
  return out;
}

/**
 * How open a cell is, 0 to 1: of the rays sent out from it, the share not stopped within REACH cells, a ray stopped
 * close by counting for more than one stopped at the end of its reach.
 */
export function openness(filled: (x: number, y: number, z: number) => boolean, x: number, y: number, z: number, rays: [number, number, number][]): number {
  let shut = 0;
  for (const [dx, dy, dz] of rays) {
    for (let s = 1; s <= REACH; s++) {
      if (!filled(Math.round(x + dx * s), Math.round(y + dy * s), Math.round(z + dz * s))) continue;
      shut += 1 - (s - 1) / REACH;
      break;
    }
  }
  return 1 - shut / rays.length;
}

/** Every cell's openness, 0 to 255, for a room of `w` by `h` by `d` cells, each 1 where a surface passes through it. */
export function openCells(cells: Uint8Array, w: number, h: number, d: number): Uint8Array<ArrayBuffer> {
  const rays = allRound(26);
  const filled = (x: number, y: number, z: number) => x >= 0 && x < w && y >= 0 && y < h && z >= 0 && z < d && cells[x + w * (y + h * z)] === 1;
  const open = new Uint8Array(new ArrayBuffer(w * h * d));
  for (let z = 0; z < d; z++) for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) open[x + w * (y + h * z)] = Math.round(255 * openness(filled, x, y, z, rays));
  return open;
}

/** What an open floor reads, a cell or two above it: the measure everything else is set against. */
export function openFloor(): number {
  const rays = allRound(26), floor = (_x: number, y: number) => y === 0;
  return (openness(floor, 0, 1, 0, rays) + openness(floor, 0, 2, 0, rays)) / 2;
}
