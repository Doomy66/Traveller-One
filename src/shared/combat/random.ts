/**
 * The dice behind a ship rolled from something fixed (a contact's id): the same seed, the same ship, wherever it is
 * asked for (the traffic's tonnage, the Sensors' scan, the fight).
 */

/** Mulberry32 from a seed: close seeds still give unrelated ships. */
export function randomFrom(seed: number): () => number {
  let r = seed >>> 0;
  return () => {
    r = (r + 0x6d2b79f5) >>> 0;
    let x = Math.imul(r ^ (r >>> 15), r | 1);
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

/** A contact's id hashed (FNV-1a) to the seed of the ship behind her. */
export function seedOfId(id: string): number {
  let h = 2166136261;
  for (const ch of id) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return h >>> 0;
}
