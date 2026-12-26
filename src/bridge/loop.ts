/**
 * The bridge at play: the world outside, Jump Space, the alerts, the crew in their chairs and the HUD, kept in step with
 * the game as it is written and the clock as it runs.
 */
import { screenFacts, showOnScreens } from "./screens";
import { errText } from "../shared/text";
import { crewNow } from "../shared/crewstore";
import * as B from "@babylonjs/core";
import { bodiesFor } from "../shared/bases";
import { gameNow } from "../shared/clock";
import { kmText } from "../shared/distance";
import { type Space, drawAfter, DRAW_SKY } from "./space";
import { buildOutside, driveOutside } from "./outside";
import { spareConsoles, showIndicator, type Console } from "./consoles";
import type { BridgeLayout, Shell } from "./layout";
import { type People } from "./people";
import { ping, pingFor } from "./ping";
import { deathsIn, showDeaths, type Known } from "./obituary";
import { isSpare, type Person } from "../shared/looks";
import { CREW_KEY, GALAXY_REV_KEY } from "../shared/keys";
import { type Universe, systemOfWorld, growGalaxy, joinKeptSectors } from "../shared/universe";
import { applyFaults } from "../shared/upkeep";
import { type GameState } from "../shared/game";
import { bodyByKey, centreOf, isStation, type Body } from "../shared/bodies";
import { bodyAt, describe, destination, progress, tripAlong, landingPaced } from "../shared/travel";
import { waitTick } from "../shared/waituntil";
import { buildRedAlert } from "./redalert";
import { buildSparks, sparksFor } from "./sparks";
import { buildJumpSpace, JUMP_STYLES } from "./jumpspace";
import { canvas, target } from "./page";
import { DEV_OLD, dev } from "./dev";
import { windowMiddle } from "./look";
import { buildHud } from "./hud";
import { jumpRemainingMs } from "../shared/gameclock";
import { indicatorFor, busyStations } from "../shared/lights";
import { watchTrips } from "../shared/arrive";
import { onGame, writeGame } from "../shared/store";
import { startState } from "../shared/newgame";

/** The bridge as built (main.ts), and the line of text over it (`say`), taken off again by `unsay`. */
export interface Room {
  scene: B.Scene; camera: B.UniversalCamera; layout: BridgeLayout; space: Space; shell: Shell; consoles: Console[]; lights: B.PointLight[];
  people: People; seatAll: (crew: readonly Person[]) => Promise<void>; say: (text: string) => void; unsay: () => void; stage: (text: string) => void;
}

/** The game played on the bridge, once the universe is read: from here on, for as long as the window is open. */
export function playOn(u: Universe, { scene, camera, layout, space, shell, consoles, lights, people, seatAll, say, unsay, stage }: Room): void {
  const jumpSpace = buildJumpSpace(scene);
  // Behind everything, so only what is seen of it through the windows is worked out: it was drawn first, all of it.
  drawAfter(jumpSpace.mesh, DRAW_SKY);
  // In jump space the bridge is lit only by what is outside: a light just
  // beyond the canopy, coloured and pulsing with it.
  const jumpLight = new B.PointLight("jumpLight", new B.Vector3(...layout.jumpLight), scene);
  jumpLight.range = 24;
  jumpLight.intensity = 0;
  jumpLight.excludedMeshes.push(...shell.glass);
  if (!DEV_OLD.has("lamps")) space.keepInside(jumpLight);
  // Off except in jump space: a light at no brightness is still worked out for every pixel it could reach.
  jumpLight.setEnabled(dev.old.has("jumpLight"));
  dev.jumpLight = jumpLight;
  // A preview of each style without jumping: J on the bridge, in turn. Put away for a real jump, a fight or a skim.
  const noPreview = (g: GameState) => !!g.ship.jump || !!g.ship.combat || !!g.ship.busy?.tasks.some((t) => t.kind === "skim");
  let preview: { style: number; seed: number; start: number; ms: number } | null = null;
  let previewNext = 0;
  window.addEventListener("keydown", (e) => {
    if ((e.key !== "j" && e.key !== "J") || e.repeat || e.ctrlKey || e.altKey || e.metaKey) return;
    // Not over a fight or a gas giant's clouds, which are not put away for it.
    if (noPreview(latest)) return;
    preview = { style: previewNext, seed: Math.random() * 1000, start: performance.now(), ms: 15000 };
    previewNext = (previewNext + 1) % JUMP_STYLES.length;
  });
  // Everything outside (outside.ts): the stations, the traffic, the pirate in a fight, a belt's rocks, a gas giant's
  // clouds, the ground when landed. The observation port at Sensors (port.ts) draws the same.
  const outside = driveOutside(scene, u, buildOutside(scene, space, camera, windowMiddle(camera.position, shell.glass, layout.view.pitch)), stage);
  const { highport, pirateOut } = outside.parts;
  if (import.meta.env.DEV) (window as unknown as { __bases: unknown }).__bases = outside.parts.baseStations;
  if (import.meta.env.DEV) (window as unknown as { __highport: unknown }).__highport = highport;
  if (DEV_OLD.has("windows")) (scene.getMaterialByName("hpWindows") as B.StandardMaterial).disableLighting = false;
  // In a fight: the lamps at red alert. And how many ships the sensors hold.
  const redAlert = buildRedAlert(scene, lights);
  // Hit: the lamps flicker, and the console nearest the damage throws sparks (sparks.ts), as the hit bursts outside.
  const sparks = buildSparks(scene, consoles);
  pirateOut.onHitUs((loc, strength) => { redAlert.jolt(strength); sparks.burst(sparksFor(loc), strength); });
  let sensorCount = 0;

  const systemFor = outside.systemFor;
  // The highport is in orbit round the main world: that is what is seen.
  const round = (b: Body) => centreOf(b);
  const { looks, lookBuilt, buildLook } = outside;
  // Looks built ahead, one at a time: first where a trip or jump is going (a jump's real
  // arrival, rolled when it set out), then every other body in the system, so arriving
  // anywhere finds it drawn.
  let warmSys: { hex: string; system: ReturnType<typeof systemOfWorld>["system"]; bodies: Body[] } | null = null;
  setInterval(() => {
    const g = latest;
    if (!g || [...looks.keys()].some((k) => !lookBuilt.has(k))) return;
    // Developing, VITE_PROFILE_NOWARM=1: nothing drawn ahead, so the profiler need not wait for it.
    if (dev.holdWarm) { dev.warmed = looks.size > 0; return; }
    const j = g.ship.jump;
    const hex = j ? j.arrival.at : g.at;
    // In Jump Space nothing outside is seen: the sky she will come out under is drawn now.
    if (j) outside.skyAhead(hex);
    const w0 = performance.now();
    if (warmSys?.hex !== hex) {
      const w = u.byHex.get(hex);
      if (!w) return;
      const { system, names } = systemOfWorld(u, w, g.date, g.hour);
      warmSys = { hex, system, bodies: bodiesFor(system, names, w) };
    }
    const w1 = performance.now();
    const { system, bodies } = warmSys;
    const first = [j ? j.arrival.loc.body : g.ship.trip?.to.body, g.ship.loc.body]
      .flatMap((k) => { const b = k ? bodyByKey(bodies, k) : undefined; return b ? [round(b)] : []; });
    const next = [...first, ...bodies.filter((b) => !isStation(b))].find((b) => !looks.has(`${hex}|${b.key}`));
    if (next) buildLook(`${hex}|${next.key}`, system, next);
    if (import.meta.env.DEV && performance.now() - w0 > 100) console.log(`[perf] drawing ahead held ${(performance.now() - w0).toFixed(0)} ms: the system ${(w1 - w0).toFixed(0)}, starting ${next?.name ?? "nothing"} ${(performance.now() - w1).toFixed(0)}`);
    dev.warmed = !next;
  }, 1500);

  // Every frame: what is outside (outside.ts), or jump space; and a marker over where she is going.
  scene.onBeforeRenderObservable.add(() => {
    const g = latest;
    // Down to the ground from beyond orbit, fast-forwarded: its landing hour slowed to be seen (travel.ts landingPaced).
    const paced = g.ship.trip && !g.ship.combat ? landingPaced(g.ship.trip) : null;
    if (paced) writeGame({ ...g, ship: { ...g.ship, trip: paced } });
    outside.atSystem(g);
    // Jump space, real or a preview: nothing else outside.
    const j = g.ship.jump;
    if (preview && (performance.now() - preview.start > preview.ms || noPreview(g))) preview = null;
    if (j || preview) {
      const style = j ? j.style : preview!.style, seed = j ? j.seed : preview!.seed;
      const elapsed = j ? (gameNow() - j.began) / 1000 : (performance.now() - preview!.start) / 1000;
      const remaining = j ? jumpRemainingMs(j) / 1000 : (preview!.start + preview!.ms - performance.now()) / 1000;
      jumpSpace.show(true, style, seed, elapsed, remaining);
      outside.inJump();
      jumpLight.diffuse = jumpSpace.glow();
      jumpLight.intensity = 14;
      jumpLight.setEnabled(true);
      target.hidden = true;
      return;
    }
    jumpSpace.show(false, 0, 0, 0, 0);
    jumpLight.intensity = 0;
    jumpLight.setEnabled(dev.old.has("jumpLight"));
    const { v, fall } = outside.frame(g);
    // Under way to somewhere still too small to make out: a marker over it, with its distance.
    const tr = g.ship.trip;
    const toBody = tr ? round(bodyAt(tr.to, v.s.bodies)) : null;
    if (tr && toBody && fall === null && tr.to.mode !== "clear" && tripAlong(tr, progress(tr)) >= 0.5) {
      const centre = space.planet.parent ? (space.planet.parent as B.TransformNode).getAbsolutePosition() : space.planet.getAbsolutePosition();
      const eng = scene.getEngine();
      const sp = B.Vector3.Project(centre, B.Matrix.Identity(), scene.getTransformMatrix(),
        camera.viewport.toGlobal(eng.getRenderWidth(), eng.getRenderHeight()));
      const ahead = B.Vector3.Dot(centre.subtract(camera.position), camera.getDirection(B.Axis.Z)) > 0;
      const sx = sp.x / (eng.getRenderWidth() / canvas.clientWidth), sy = sp.y / (eng.getRenderHeight() / canvas.clientHeight);
      if (ahead && sx > 0 && sy > 0 && sx < canvas.clientWidth && sy < canvas.clientHeight) {
        target.style.left = `${sx}px`;
        target.style.top = `${sy}px`;
        target.querySelector(".name")!.textContent = `${destination(tr.to, v.s.bodies)} · ${kmText(v.km)}`;
        target.hidden = false;
      } else target.hidden = true;
    } else target.hidden = true;
  });

  const { showWhere, checkForUpdate } = buildHud(u, systemFor, () => latest, () => sensorCount);
  // Each console's LED bar, from the ship's state.
  const showLeds = (g: GameState) => {
    showOnScreens(screenFacts(g, u));
    for (const c of consoles) showIndicator(c, indicatorFor(c.id, g));
    // A spare console at work shows what its station's console shows.
    for (const sp of spareConsoles) if (sp.station) showIndicator(sp, indicatorFor(sp.station, g));
  };
  let latest = startState(u);
  // The crew turn to talk now and then, when neither's station is busy (lights.ts busyStations); a spare console's
  // sitter is as busy as the station they stand in for.
  people.chatter((id) => {
    const st = isSpare(id) ? spareConsoles.find((sp) => sp.seat === id)?.station : id;
    return !!st && busyStations(latest).has(st);
  });
  // The whole galaxy (universe.ts growGalaxy): the sector the ship is in, or during a jump the one she comes out in,
  // has its neighbours fetched if they aren't loaded, quietly, and joined to the map in place: nothing reloads, and a
  // jump's week gives it time. The terminal is told and joins them too. Not in a fight; once for each place.
  let grownAt = "", growing = false;
  const grow = (g: GameState) => {
    const at = g.ship.jump ? g.ship.jump.arrival.at : g.at;
    if (!u.galaxy || growing || g.ship.combat || at === grownAt) return;
    growing = true;
    growGalaxy(u, at).then((joined) => {
      grownAt = at; growing = false;
      if (joined.length) console.log(`[bridge] galaxy joined: ${joined.join(", ")}`);
    }).catch((err) => {
      growing = false; grownAt = at;
      console.warn("[bridge] galaxy", err);
      say(`The sectors round about couldn't be fetched from travellermap.com (${errText(err)}): the ship can't jump into them yet.`);
      setTimeout(unsay, 10_000);
    });
  };
  // Sectors another window joined (a Settings import grows the galaxy too): joined here as well.
  window.addEventListener("storage", (e) => { if (e.key === GALAXY_REV_KEY) void joinKeptSectors(u); });
  // Every two seconds: which ships are near enough to see, and how many the sensors hold (outside.ts).
  setInterval(() => {
    const t0 = performance.now();
    sensorCount = outside.traffic(latest);
    showOnScreens(screenFacts(latest, u, sensorCount));
    if (import.meta.env.DEV && performance.now() - t0 > 100) console.log(`[perf] traffic held ${(performance.now() - t0).toFixed(0)} ms`);
  }, 2000);
  // Waiting until a date and time (waituntil.ts): paused there, or the offer to carry on once it's stopped short.
  setInterval(() => { const next = latest && waitTick(latest); if (next) writeGame(next); }, 100);
  const apply = (g: GameState) => {
    latest = g;
    pirateOut.set(g.ship.combat ?? null);
    redAlert.set(g.ship.combat && !g.ship.combat.outcome ? "red" : g.ship.dark ? "yellow" : null);
    applyFaults(g);
    showLeds(g);
    showWhere(g);
  };
  apply(latest);
  onGame(apply);
  // A ping when the HUD brings damage or a fast-forward stops short (ping.ts): played here on the bridge only.
  let heard = latest;
  // Everyone seen aboard this session, kept past their death: the crew store drops the dead before the log says so.
  const known = new Map<string, Known>();
  const remember = () => { for (const m of crewNow(latest.ship.crewSeed) ?? []) known.set(m.name, m); };
  remember();
  window.addEventListener("storage", (e) => { if (e.key === CREW_KEY) remember(); });
  onGame((g) => {
    if (pingFor(heard, g)) ping();
    // A death: a notice with the details (obituary.ts), not just the ping.
    const d = deathsIn(heard, g);
    if (d.deaths.length) showDeaths(d.deaths, d.after, known, `${describe(g.ship.loc, systemFor(g).bodies)}${u.byHex.get(g.at) ? `, ${u.byHex.get(g.at)!.name} system` : ""}`);
    heard = g;
  });
  grow(latest);
  onGame(grow);
  // The crew in their chairs, and again whenever the terminal changes them.
  // The crew take shadows but cast none: the chairs hide most of them, and
  // skinned figures in the shadow map cost frame rate for little to see.
  let crewSeed = latest.ship.crewSeed;
  void seatAll(crewNow(crewSeed) ?? []);
  showLeds(latest);
  onGame((g) => { if (g.ship.crewSeed !== crewSeed) { crewSeed = g.ship.crewSeed; void seatAll(crewNow(crewSeed) ?? []); showLeds(g); } });
  window.addEventListener("storage", (e) => { if (e.key === CREW_KEY) { void seatAll(crewNow(latest.ship.crewSeed) ?? []); showLeds(latest); } });
  watchTrips(() => latest, showWhere, 2000);
  checkForUpdate();
  // Test hook: change the game state as if a terminal had (capture script).
  if (import.meta.env.DEV) (window as unknown as { __setGame: (g: GameState) => void }).__setGame = writeGame;
}
