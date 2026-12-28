/**
 * The game's sounds, all made here (no sound files): tones that slide and bursts of filtered noise, through one volume
 * (Settings, Sound). The bridge's ping (bridge/ping.ts) and a fight on foot (terminal/groundsound.ts) are made of them.
 */
import { DEFAULT_VOLUME, readSettings } from "../shared/settings";

let ctx: AudioContext | null = null, out: GainNode | null = null, hiss: AudioBuffer | null = null;

/** Somewhere to play to, at the player's volume; null with the sound off, or none to be had. */
function speaker(): { ctx: AudioContext; out: GainNode } | null {
  const v = readSettings().volume;
  if (!(v > 0)) return null;
  try {
    if (!ctx) { ctx = new AudioContext(); out = ctx.createGain(); out.connect(ctx.destination); }
    if (ctx.state === "suspended") void ctx.resume();
    out!.gain.value = v / DEFAULT_VOLUME;
    return { ctx, out: out! };
  } catch { return null; }
}

/**
 * Have the computer's sound ready before it is wanted: opened cold for the first noise, it stops the window for a second
 * or more. Asking what there is to play to wakes it meanwhile, and nothing waits for the answer.
 */
export function soundReady(): void { if (!ctx && readSettings().volume > 0) void navigator.mediaDevices?.enumerateDevices().catch(() => undefined); }

/** Up at once to `loud`, and away to nothing by `for` seconds. */
function fading(c: AudioContext, loud: number, at: number, lasts: number, rise: number): GainNode {
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0002, loud), at + rise);
  g.gain.exponentialRampToValueAtTime(0.0001, at + lasts);
  return g;
}

/** A tone from one pitch to another, Hz, `after` seconds from now. */
export function tone(from: number, to: number, lasts: number, loud: number, o: { shape?: OscillatorType; after?: number; rise?: number } = {}): void {
  const s = speaker();
  if (!s) return;
  const at = s.ctx.currentTime + (o.after ?? 0), osc = s.ctx.createOscillator();
  osc.type = o.shape ?? "sine";
  osc.frequency.setValueAtTime(from, at);
  if (to !== from) osc.frequency.exponentialRampToValueAtTime(to, at + lasts);
  osc.connect(fading(s.ctx, loud, at, lasts, o.rise ?? 0.006)).connect(s.out);
  osc.start(at); osc.stop(at + lasts + 0.05);
}

/** Noise through a filter that slides from one pitch to another, Hz. */
export function rush(from: number, to: number, lasts: number, loud: number, o: { pass?: BiquadFilterType; after?: number; rise?: number; sharp?: number } = {}): void {
  const s = speaker();
  if (!s) return;
  if (!hiss) { hiss = s.ctx.createBuffer(1, s.ctx.sampleRate * 2, s.ctx.sampleRate); const d = hiss.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
  const at = s.ctx.currentTime + (o.after ?? 0), from0 = s.ctx.createBufferSource(), f = s.ctx.createBiquadFilter();
  from0.buffer = hiss; from0.loop = true;
  f.type = o.pass ?? "lowpass"; f.Q.value = o.sharp ?? 0.7;
  f.frequency.setValueAtTime(from, at); f.frequency.exponentialRampToValueAtTime(Math.max(20, to), at + lasts);
  from0.connect(f).connect(fading(s.ctx, loud, at, lasts, o.rise ?? 0.004)).connect(s.out);
  from0.start(at, Math.random()); from0.stop(at + lasts + 0.05);
}
