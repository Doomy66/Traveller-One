/** What a fight on foot sounds like (the user's, 25 December 2026): shots, blasts, blows, doors and feet, made of ui/sound.ts's tones and noise. */
import { rush, tone } from "../ui/sound";
import type { Shown } from "./groundfx";

/** One shot, throw, blow or blast, `after` seconds from now; fainter from somebody out of our sight. */
export function shotSound(x: Shown, after: number): void {
  const k = (x.unseen ? 0.35 : 1) * (x.hush ? 0.22 : 1), land = after + x.lasts / 1000;
  switch (x.how) {
    case "laser": tone(2600, 380, 0.17, 0.09 * k, { shape: "sawtooth", after }); tone(1300, 190, 0.2, 0.08 * k, { after }); if (x.hit) rush(3200, 700, 0.16, 0.12 * k, { after: after + 0.04 }); break;
    case "stun": for (let n = 0; n < 4; n++) tone(420 + 90 * (n % 2), 300, 0.1, 0.1 * k, { shape: "triangle", after: after + n * 0.07 }); break;
    case "plasma": rush(260, 1500, 0.3, 0.3 * k, { after, rise: 0.05 }); tone(150, 60, 0.4, 0.24 * k, { after }); if (x.hit) rush(1400, 90, 0.5, 0.36 * k, { after: after + 0.28 }); break;
    case "slug": for (let n = 0; n < (x.rounds ?? 1); n++) { const at = after + n * 0.06; rush(3600, 500, 0.12, 0.34 * k, { after: at }); tone(170, 55, 0.1, 0.26 * k, { after: at }); } break;
    case "pellets": rush(2400, 220, 0.26, 0.42 * k, { after }); tone(120, 42, 0.2, 0.34 * k, { after }); break;
    case "rocket": rush(500, 2600, x.lasts / 1000 + 0.1, 0.26 * k, { pass: "bandpass", after, rise: 0.04 }); break;
    case "thrown": rush(900, 1700, 0.18, 0.08 * k, { pass: "bandpass", after, rise: 0.06 }); tone(900, 700, 0.05, 0.05 * k, { shape: "square", after: land - 0.04 }); break;
    case "blow": rush(1000, 2400, 0.12, 0.09 * k, { pass: "bandpass", after, rise: 0.05 }); if (x.hit) { tone(150, 70, 0.12, 0.3 * k, { after: after + 0.15 }); rush(700, 160, 0.1, 0.22 * k, { after: after + 0.15 }); } break;
    case "blast": rush(2200, 45, 1.3, 0.75 * k, { after, rise: 0.012 }); tone(95, 26, 0.9, 0.6 * k, { after, rise: 0.012 }); rush(5200, 1400, 0.5, 0.05 * k, { pass: "highpass", after: after + 0.25, rise: 0.12 }); break;
  }
}
/** Somebody's feet, over so many squares: as many steps as there is time to hear. */
export function feet(squares: number, soft: boolean): void {
  const n = Math.max(1, Math.min(7, Math.round(squares * 1.2)));
  for (let i = 0; i < n; i++) rush(i % 2 ? 520 : 430, 120, 0.07, soft ? 0.05 : 0.13, { after: i * 0.1 });
}
/** A door sliding. */
export function doorSound(open: boolean): void { rush(open ? 700 : 1700, open ? 1900 : 600, 0.26, 0.09, { pass: "bandpass", rise: 0.05 }); tone(open ? 190 : 240, open ? 240 : 170, 0.24, 0.05, { shape: "triangle" }); tone(110, 70, 0.07, 0.14, { after: 0.24 }); }
/** Somebody going down, `after` seconds from now. */
export function fallSound(after: number): void { tone(105, 48, 0.16, 0.3, { after }); rush(420, 110, 0.2, 0.2, { after }); }
/** For the volume in Settings: what a shot sounds like at it. */
export const sampleSound = (): void => { rush(3600, 500, 0.12, 0.34); tone(170, 55, 0.1, 0.26); };
