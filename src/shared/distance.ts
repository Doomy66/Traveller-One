import { AU_KM, kmLabel } from "@planethex/gen/jump";

/** km between two points, AU. */
export const kmBetween = (a: { x: number; y: number }, b: { x: number; y: number }): number => Math.hypot(a.x - b.x, a.y - b.y) * AU_KM;

/**
 * Distances as the screens and the log show them, one way everywhere: "800 m" under a kilometre, "36,879 km" in full
 * up to a million, then "1.1M km", and from a tenth of an AU "0.25 AU" (PlanetHex's kmLabel, with the metres).
 */
export function kmText(km: number): string {
  if (km < 1 && km >= 0.0005) return `${Math.round(km * 1000)} m`;
  return kmLabel(km);
}

/** Very Long range's far edge: what the sensors hold, scan and can be fired at; beyond it is Distant. */
export const VERY_LONG_KM = 50_000;

/** Range bands, nearest first (Core p165). */
export const BANDS = ["adjacent", "close", "short", "medium", "long", "veryLong", "distant"] as const;
export type Band = (typeof BANDS)[number];

/** A typical distance in each band, km (the plots; a beaten ship left on the sensors that far off). */
export const BAND_KM: Readonly<Record<Band, number>> = { adjacent: 0.4, close: 4, short: 300, medium: 4_500, long: 17_000, veryLong: 36_000, distant: 120_000 };
export const BAND_NAME = {
  adjacent: "Adjacent", close: "Close", short: "Short", medium: "Medium", long: "Long", veryLong: "Very Long", distant: "Distant",
} as const satisfies Readonly<Record<Band, string>>;

/** The band a distance is in (Core p160). */
export function bandAt(km: number): Band {
  return km <= 1 ? "adjacent" : km <= 10 ? "close" : km <= 1_250 ? "short" : km <= 10_000 ? "medium"
    : km <= 25_000 ? "long" : km <= VERY_LONG_KM ? "veryLong" : "distant";
}
export type RangeBand = (typeof BAND_NAME)[Band];
/** Its name, for the screens. */
export const rangeBand = (km: number): RangeBand => BAND_NAME[bandAt(km)];
