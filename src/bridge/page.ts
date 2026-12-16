/** The bridge window's own pieces of page (index.html). */
import type { StationId } from "../shared/stations";
export const canvas = document.getElementById("view") as HTMLCanvasElement;
export const hud = document.getElementById("hud")!;
export const label = document.getElementById("label")!;
export const overlay = document.getElementById("overlay")!;
export const overlayFrame = document.getElementById("overlay-frame") as HTMLIFrameElement;
export const loading = document.getElementById("loading")!;
// Still powering up after 20 seconds: offer a way out.
setTimeout(() => {
  if (!loading.isConnected) return;
  const p = document.createElement("div");
  p.className = "loading-stuck";
  p.innerHTML = `This is taking a while. <button type="button">Reload</button> <span>(or press F5)</span>`;
  p.querySelector("button")!.addEventListener("click", () => location.reload());
  loading.append(p);
}, 20_000);
export const where = document.getElementById("where")!;
export const target = document.getElementById("target")!;

/** Turns the view to a station's console. Set once the scene is built. */
export let view: { at(id: StationId): void } | null = null;

export const setView = (v: NonNullable<typeof view>): void => { view = v; };

export interface Look {
  /** Turn the view to a station's console. */
  at(id: StationId): void;
  /** Point the view at once, without a mouse. */
  point(yaw: number, pitch: number): void;
}
