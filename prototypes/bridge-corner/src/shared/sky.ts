/**
 * The sky from a system: which of the sector's other systems are near enough
 * to stand out, and where they lie.
 *
 * The sector map is two-dimensional: a slice of the galactic disc seen from
 * above. So the nearby systems lie along the plane of the galaxy, which in the
 * sky is the band of the Milky Way. Each system is given a small, fixed height
 * above or below that plane (from its hex) so that, seen from any one of
 * them, the others are spread a little either side of the band rather than in
 * a ruled line. Everything else in the sky is random stars, not on the map.
 */
import type { Universe, World } from "./universe";

export interface NearStar {
  name: string;
  /** Direction in the galactic frame: longitude round the plane and latitude off it, radians. */
  lon: number;
  lat: number;
  /** Colour of its primary, 0 to 1 per channel. */
  colour: [number, number, number];
  /** How bright it looks from here, 0 to 1. */
  bright: number;
  parsecs: number;
}

const SPECTRAL: Record<string, [number, number, number]> = {
  O: [0.62, 0.71, 1], B: [0.67, 0.75, 1], A: [0.79, 0.84, 1], F: [0.96, 0.95, 1],
  G: [1, 0.94, 0.78], K: [1, 0.82, 0.6], M: [1, 0.69, 0.47],
};

function unit(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (h >>> 0) / 4294967296;
}

/** A system's place in parsecs: the hex grid flattened to the plane, plus its small height off it. */
function place(w: World): [number, number, number] {
  const { col, row } = w.hex;
  return [(col - 1) * 0.866, (row - 1) + (col % 2 === 0 ? 0.5 : 0), (unit(`${w.at}:z`) - 0.5) * 1.2];
}

/** The systems within `reach` parsecs, as they look from `here`. */
export function nearStars(u: Universe, here: World, reach = 8): NearStar[] {
  const [hx, hy, hz] = place(here);
  const out: NearStar[] = [];
  for (const w of u.worlds) {
    if (w === here) continue;
    const [x, y, z] = place(w);
    const dx = x - hx, dy = y - hy, dz = z - hz;
    const flat = Math.hypot(dx, dy);
    if (flat > reach) continue;
    const d = Math.max(0.3, Math.hypot(flat, dz));
    // Flux from the primary's luminosity (Sun = 1) at that distance, on a log scale.
    const flux = w.stars.primary.luminosity / (d * d);
    const bright = Math.max(0.12, Math.min(1, (Math.log10(flux) + 2.2) / 2.6));
    out.push({
      name: w.name,
      lon: Math.atan2(dx, -dy), // coreward (up the map) is longitude 0
      lat: Math.atan2(dz, flat),
      colour: SPECTRAL[w.stars.primary.spectral] ?? [1, 1, 1],
      bright,
      parsecs: d,
    });
  }
  return out;
}

/** The seed the random part of a system's sky is drawn from. */
export function skySeed(u: Universe, here: World): string {
  return `${u.name}:${here.at}:sky`;
}
