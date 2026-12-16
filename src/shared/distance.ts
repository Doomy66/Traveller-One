/**
 * Distances as the screens show them, one way everywhere: "800 m" under a kilometre, "36,879 km" in full up to a
 * million, then "1.1M km".
 */
export function kmText(km: number): string {
  if (km < 1) return `${Math.round(km * 1000)} m`;
  if (km >= 1e6) return `${(km / 1e6).toFixed(km >= 1e7 ? 0 : 1)}M km`;
  return `${Math.round(km).toLocaleString()} km`;
}

/** Very Long range's far edge: what the sensors hold, scan and can be fired at; beyond it is Distant. */
export const VERY_LONG_KM = 50_000;
