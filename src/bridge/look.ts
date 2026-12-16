/**
 * The captain's view from the chair: turned by dragging or to a station's console, and the consoles under the pointer.
 */
import * as B from "@babylonjs/core";
import { station, type StationId } from "../shared/stations";
import { spareConsoles, type Console } from "./consoles";
import type { BridgeLayout } from "./layout";
import { canvas, label } from "./page";
import { openStation } from "./windows";

/** Turns the view to a station's console. Set once the scene is built. */
export let view: { at(id: StationId): void } | null = null;
export const setView = (v: NonNullable<typeof view>): void => { view = v; };

/**
 * How far below level (radians, as a camera's pitch) the middle of the window straight ahead is, seen
 * from the eye: from the lowest glass to the highest on a line dead ahead. The skim's horizon goes there.
 * `fallback` if no glass is ahead.
 */
export function windowMiddle(eye: B.Vector3, glass: B.AbstractMesh[], fallback: number): number {
  for (const m of glass) m.computeWorldMatrix(true);
  let lo = Infinity, hi = -Infinity;
  for (let a = -0.9; a <= 0.9; a += 0.005) {
    const ray = new B.Ray(eye, new B.Vector3(0, Math.sin(a), Math.cos(a)), 200);
    if (glass.some((m) => ray.intersectsMesh(m).hit)) { lo = Math.min(lo, a); hi = Math.max(hi, a); }
  }
  const pitch = lo <= hi ? -(lo + hi) / 2 : fallback;
  (window as unknown as { __skimHorizon: number }).__skimHorizon = pitch; // test hook
  console.log(`[skim] window ahead from ${lo.toFixed(3)} to ${hi.toFixed(3)} rad: horizon at pitch ${pitch.toFixed(3)}`);
  return pitch;
}

/**
 * Drag to look around from the seat, within what a seated person can turn to
 * see; the wheel zooms. Opening a station turns the view to its console.
 */
export function setupLook(scene: B.Scene, camera: B.UniversalCamera, consoles: Console[], limits: BridgeLayout["view"]): { at(id: StationId): void } {
  const maxYaw = limits.maxYaw;
  let yaw = 0, pitch = limits.pitch, tYaw = yaw, tPitch = pitch;
  let fov = camera.fov, tFov = fov;
  // Pans to a console are slower than following the mouse.
  let rate = 0.0001;
  let down: { x: number; y: number } | null = null;
  scene.onPointerObservable.add((p) => {
    const e = p.event as PointerEvent;
    if (p.type === B.PointerEventTypes.POINTERDOWN && e.button === 0) down = { x: e.clientX, y: e.clientY };
    if (p.type === B.PointerEventTypes.POINTERUP) down = null;
    if (p.type === B.PointerEventTypes.POINTERMOVE && down && e.buttons & 1) {
      tYaw = clamp(tYaw + e.movementX * 0.0032 * (fov / 1.2), -maxYaw, maxYaw);
      tPitch = clamp(tPitch + e.movementY * 0.0032 * (fov / 1.2), -0.75, 0.9);
      rate = 0.0001;
    }
    if (p.type === B.PointerEventTypes.POINTERWHEEL) {
      tFov = clamp(tFov * Math.pow(1.0012, (e as unknown as WheelEvent).deltaY), limits.minFov, limits.maxFov);
      rate = 0.0001;
    }
  });
  scene.onBeforeRenderObservable.add(() => {
    const k = 1 - Math.pow(rate, scene.getEngine().getDeltaTime() / 1000);
    yaw += (tYaw - yaw) * k;
    pitch += (tPitch - pitch) * k;
    fov += (tFov - fov) * k;
    camera.rotation.set(pitch, yaw, 0);
    camera.fov = fov;
  });
  // Test hook: point the view without a mouse (used by the capture script).
  (window as unknown as { __look: (y: number, p: number) => void }).__look = (y, p) => {
    tYaw = yaw = y;
    tPitch = pitch = p;
  };
  return {
    at(id) {
      const c = consoles.find((k) => k.id === id);
      if (!c) return;
      const d = c.focus.subtract(camera.position);
      tYaw = clamp(Math.atan2(d.x, d.z), -maxYaw, maxYaw);
      tPitch = clamp(Math.atan2(-d.y, Math.hypot(d.x, d.z)) - 0.05, -0.75, 0.9);
      rate = 0.02;
    },
  };
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

/** Hovering a console names it; clicking without dragging opens its terminal. */
export function setupStations(scene: B.Scene, consoles: Console[]): void {
  // The spare consoles too: one with someone at it opens their role's station (its metadata says which; none while empty).
  const meshes = [...consoles.flatMap((c) => c.meshes), ...spareConsoles.flatMap((sp) => [sp.screen, sp.pick])];
  let hovered: StationId | null = null;
  let downAt: { x: number; y: number } | null = null;
  const highlight = new B.HighlightLayer("hover", scene, { mainTextureRatio: 0.5 });
  highlight.innerGlow = false;
  highlight.blurHorizontalSize = 0.6;
  highlight.blurVerticalSize = 0.6;
  const pickable = new Set(meshes);

  const setHover = (id: StationId | null, x = 0, y = 0) => {
    if (id !== hovered) {
      highlight.removeAllMeshes();
      if (id) {
        const colour = B.Color3.FromHexString(station(id).colour);
        for (const m of meshes) if ((m.metadata as { station?: StationId } | null)?.station === id && m.isVisible) highlight.addMesh(m, colour);
        // The station's badge, a see-through plate where a console's back faces the player (the Cockpit's side
        // consoles), would show the glow of the console behind it through its clear parts and wash the icon out.
        for (const m of scene.meshes) if (m.name === `badge-${id}`) highlight.addExcludedMesh(m as B.Mesh);
      }
      hovered = id;
    }
    canvas.style.cursor = id ? "pointer" : "default";
    if (id) {
      const st = station(id);
      const ind = consoles.find((c) => c.id === id)?.indicator;
      label.textContent = `${st.label}  ·  ${st.key}${ind ? `  ·  ${ind.text}` : ""}`;
      label.style.color = st.colour;
      label.style.left = `${x}px`;
      label.style.top = `${y}px`;
      label.hidden = false;
    } else label.hidden = true;
  };

  scene.onPointerObservable.add((p) => {
    const e = p.event as PointerEvent;
    if (p.type === B.PointerEventTypes.POINTERDOWN) downAt = { x: e.clientX, y: e.clientY };
    if (p.type === B.PointerEventTypes.POINTERMOVE) {
      if (e.buttons & 1) { setHover(null); return; }
      const hit = scene.pick(scene.pointerX, scene.pointerY, (m) => pickable.has(m as B.Mesh));
      const id = hit?.hit ? ((hit.pickedMesh?.metadata as { station?: StationId })?.station ?? null) : null;
      setHover(id, e.clientX, e.clientY);
    }
    if (p.type === B.PointerEventTypes.POINTERUP && downAt) {
      const moved = Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y);
      downAt = null;
      if (moved < 5 && hovered) openStation(hovered);
    }
  });
}
