import * as B from "@babylonjs/core";
import { starColour, type WorldLook } from "./world";
import type { NearStar } from "../shared/sky";
import { mergeFixed } from "./merge";
import { buildLanded, groundSkyOf, seaAlbedoOf, EYE as LANDED_EYE, GROUND_Y, PAD, type Hover } from "./landed";
import { spinAxis, subsolar } from "./daylight";
import { airMaterial, plainMap, ringMaterial, worldMaterial } from "./planetshade";
import { bakedSky } from "./skybake";
import type { PortGround } from "./portground";

/**
 * Everything outside the windows: stars, a nebula haze, the sun and the world
 * the ship is at. The stars and haze are drawn by code; the world comes from
 * PlanetHex (world.ts) and is swapped in when the ship arrives somewhere.
 */
export interface Space {
  sun: B.DirectionalLight;
  sky: B.Mesh;
  planet: B.Mesh;
  excludeFromGlow: B.Mesh[];
  /** Show a world, and light the scene with its star. */
  setWorld(look: WorldLook): void;
  /** How big the body looks for how near it is: 1 in orbit, falling away with distance. */
  setNear(share: number): void;
  /** Turn the world to the game clock, in hours since the epoch. */
  setTime(hours: number): void;
  /** Light the downport on the face of the world towards the ship. */
  setPort(on: boolean): void;
  /** On the ground at a starport: ground, sky and port lights instead of the world in space. */
  setLanded(look: WorldLook | null): void;
  /** Coming down: the ground for `look` built ahead, out of sight, so it takes over at once (landed.ts prepare). */
  prepareLanded(look: WorldLook): void;
  /** Landed: where the sun is in the sky (a unit vector towards it, in the scene's frame: y up, z ahead). */
  setLandedSun(toSun: B.Vector3): void;
  /** Coming in to land, 0 (in orbit) to 1: the world swells until its surface is just ahead. */
  setApproach(a: number): void;
  /**
   * Where she is coming in to land (setApproach), so the world is turned and closed on to bring that place onto the
   * nose, ending just as the ground's own view begins there; null to close on the world's middle, as before.
   */
  setLanding(to: LandingTo | null): void;
  /**
   * The ground she is landing on (portground.ts), drawn into the world round the place as she closes on it, so it is
   * as sharp there as the ground's own view, and the same; null for none.
   */
  setLandingGround(g: PortGround | null): void;
  /**
   * Coming down onto the ground (setLanded shown): `alt` metres up and `ahead` metres short of the pad, the nose
   * `pitch` radians down; `haze` (0 to 1) thickens the air's haze as the ship comes out of it. All 0 on the ground.
   */
  setDescent(alt: number, ahead: number, pitch: number, haze: number, clear?: number): void;
  /** In the wilds, how the site shown is come down to and lifted off from (landed.ts hoverOf); null at a port. */
  hover(glide: (ahead: number) => number, climb: number): Hover | null;
  /**
   * Which way the ship is facing, as a turn of everything outside about the
   * vertical: the sky, the stars and the sun swing round as the ship turns.
   */
  setHeading(radians: number): void;
  /** Swing the body round the ship from where it sits in orbit (ahead to starboard). */
  setBodyAngle(radians: number): void;
  /** Light this mesh with the outside sun (planets, the station, the ground), not the bridge's. */
  addOutside(mesh: B.AbstractMesh): void;
  /**
   * Keep one of the bridge's own lights off everything outside. Babylon gives a light to every
   * mesh whatever the light's range, so without this the world and the station are shaded with
   * each lamp too, for nothing: they are thousands of metres beyond its reach.
   */
  keepInside(light: B.Light): void;
  /** Whether the quality setting allows sun shadows at all. */
  setShadowsAllowed(on: boolean): void;
  /** Whether the sun lights the bridge's interior through the glass at all (it and its shadows cost frame rate on a bridge with a lot of glass). */
  setInteriorSun(on: boolean): void;
  /**
   * Draw this system's sky, once on arriving: the galactic band (the same in
   * every system), random stars seeded by the system, and the nearby systems
   * from the map in their true directions.
   */
  setSky(seed: string, near: NearStar[]): void;
  /** In jump space: no sky, no stars, no sun, no world. */
  setInJump(on: boolean): void;
  /** The surface of the world shown (a giant's, for the colours of its clouds: skim.ts), or null before any is. */
  surface(): B.DynamicTexture | null;
  /** The world's face glowing of itself, by this much of its own colour (a giant's, through the dive into it); 0 for none. */
  setSelfLit(k: number): void;
}

/** Where a landing is headed, as the ground's own view will have it when it takes over (landed.ts setDescent). */
export interface LandingTo {
  /** The place, radians: latitude, and longitude from PlanetHex's zero (portground.ts). */
  lat: number; lon: number;
  /** The way she faces once down there, radians clockwise from north (portground.ts faceBearing). */
  faceBearing: number;
  /** The world's radius, m. */
  radiusM: number;
  /** Where the ground's view takes over: her height (m), how far short of the pad (m), the nose down (radians). */
  alt: number; ahead: number; pitch: number;
}

/** A small seeded random generator so the sky is the same every run. */
function mulberry32(seed: number): () => number {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export async function buildSpace(scene: B.Scene): Promise<Space> {
  // The sun is up and to port, a little ahead, so its light comes in through
  // the port side of the canopy and the world ahead to starboard is mostly lit.
  const sunDir = new B.Vector3(0.74, -0.52, -0.42).normalize();
  const skyPainter = buildSky(scene, sunDir);
  const sky = skyPainter.mesh;
  const starField = await buildStars(scene);
  const stars = starField.meshes;
  // Two suns along the same line. "sun" lights the bridge and casts its
  // shadows; "sunOutside" lights what is outside (the station, ships, the
  // ground). The world has a third, "sunWorld", below. The bridge's sun only comes in through the canopy, so it fades
  // as the ship turns its back on it (the back of the bridge is solid), and
  // its shadows go with it.
  // A copy: the light's direction is rewritten as the ship turns (turnSun), and sharing sunDir made each turn add to
  // the last, spinning the sun for as long as the heading kept changing (a slow landing, a turn out or in).
  const sun = new B.DirectionalLight("sun", sunDir.clone(), scene);
  sun.intensity = 4.2;
  const sunOutside = new B.DirectionalLight("sunOutside", sunDir.clone(), scene);
  sunOutside.intensity = 4.2;
  sunOutside.diffuse = new B.Color3(1.0, 0.95, 0.86);
  sunOutside.specular = sunOutside.diffuse;
  sun.diffuse = new B.Color3(1.0, 0.95, 0.86);
  sun.specular = sun.diffuse;
  sun.position = sunDir.scale(-30).add(new B.Vector3(3.2, 1, 1.6));

  const sunDisc = buildSunDisc(scene, sunDir);
  const world = buildPlanet(scene);
  // Everything far away turns together when the ship turns. Each is turned
  // itself rather than hung off a parent: the sky and stars are drawn at
  // "infinite distance", pinned round the camera, and a parent spoils that
  // (the brightest stars stuck to the view whichever way it looked).
  const skyBase = sky.rotation.clone();
  const sunDiscBase = sunDisc.position.clone();
  let heading = 0;
  const turnFar = (theta: number) => {
    heading = theta;
    // The sky sphere has its own tilt; turn it about the world's vertical.
    sky.rotationQuaternion = B.Quaternion.RotationAxis(B.Axis.Y, theta).multiply(B.Quaternion.FromEulerVector(skyBase));
    for (const m of stars) m.rotation.y = theta;
    // Drawn further out closing on a world to land (showNightSky), as the stars are.
    const k = farOut ? LANDED_STARS_M / 7000 : 1;
    sunDisc.position.copyFrom(B.Vector3.TransformCoordinates(sunDiscBase, B.Matrix.RotationY(theta)).scale(k));
    sunDisc.scaling.setAll(k);
    applyLandedSun();
  };
  let shadowsAllowed = true;
  let interiorSun = true;
  let inJump = false;
  let lastTheta = NaN;
  /** Point the world's own sun; set once the world is built. */
  let aimWorldSun = () => {};
  /** Landed: the sun where the world's day puts it (towards it, in the scene's frame), and how much daylight. */
  let landedSun: { toSun: B.Vector3; day: number } | null = null;
  // How far the ground is tipped coming down or going up (landed.ts setDescent): its sun is tipped with it.
  let landedTip = 0;
  const applyLandedSun = () => {
    if (!landedSun) return;
    const toSun = landedTip ? B.Vector3.TransformNormal(landedSun.toSun, B.Matrix.RotationX(landedTip)) : landedSun.toSun;
    const dir = toSun.scale(-1);
    sun.direction.copyFrom(dir);
    sun.position.copyFrom(dir.scale(-30).add(new B.Vector3(3.2, 1, 1.6)));
    sunOutside.direction.copyFrom(dir);
    sunOutside.intensity = 4.2 * landedSun.day;
    const inside = Math.max(0, Math.min(1, (-dir.z + 0.15) / 0.5));
    sun.intensity = 4.2 * inside * landedSun.day;
    sun.shadowEnabled = shadowsAllowed && inside * landedSun.day > 0.05;
    sunDisc.position.copyFrom(toSun.scale(LANDED_STARS_M));
    sunDisc.scaling.setAll(LANDED_STARS_M / 7000);
    sunDisc.setEnabled(!inJump && landedSun.toSun.y > -0.03);
  };
  const turnSun = (theta: number) => {
    if (landedSun) { lastTheta = theta; applyLandedSun(); return; }
    if (theta === lastTheta) return;
    lastTheta = theta;
    const dir = B.Vector3.TransformNormal(sunDir, B.Matrix.RotationY(theta));
    sun.direction.copyFrom(dir);
    sun.position.copyFrom(dir.scale(-30).add(new B.Vector3(3.2, 1, 1.6)));
    sunOutside.direction.copyFrom(dir);
    aimWorldSun();
    // Light travelling aft (dir.z < 0) has come in through the canopy; light
    // travelling forward is from astern, against the solid back of the bridge.
    const inside = Math.max(0, Math.min(1, (-dir.z + 0.15) / 0.5));
    sun.intensity = 4.2 * inside;
    sun.shadowEnabled = shadowsAllowed && inside > 0.05;
  };
  const outsideMeshes: B.AbstractMesh[] = [];
  sunOutside.includedOnlyMeshes = outsideMeshes;
  /** The bridge's own lights (keepInside): none of them reaches anything outside. */
  const insideLights: B.Light[] = [];
  const addOutside = (m: B.AbstractMesh) => {
    outsideMeshes.push(m);
    sun.excludedMeshes.push(m);
    for (const l of insideLights) l.excludedMeshes.push(m);
    drawAfter(m, DRAW_OUTSIDE);
    // No need to assign the lists again to refresh the lights: Babylon hooks each list's push when it is assigned, and
    // assigning the same list again hooked it once more, every time; after a long session one push ran thousands of
    // nested hooks, each resyncing every mesh in the scene, and landings froze.
  };
  // The world has a sun of its own, so its day side is always turned to the ship: lit
  // from the ship's side of it, 40 degrees off the line of sight towards where the true
  // sun is. From the bridge it shows a mostly sunlit face with the night as a crescent on
  // the far limb, whatever the sun's real bearing (which often left it all but dark).
  const sunWorld = new B.DirectionalLight("sunWorld", sunDir.clone(), scene);
  sunWorld.intensity = 4.2;
  sunWorld.diffuse = sunOutside.diffuse;
  sunWorld.specular = sunOutside.diffuse;
  const worldMeshes = [world.mesh, ...world.mesh.getChildMeshes()];
  sunWorld.includedOnlyMeshes = worldMeshes;
  sun.excludedMeshes.push(...worldMeshes); // the hooked push refreshes the light (addOutside)
  const SHIP_AT = new B.Vector3(3.2, 1.3, 0);
  let OFF_AXIS = (40 * Math.PI) / 180;
  // Developing: __worldSun(degrees) puts the world's sun elsewhere, to see its night side.
  if (import.meta.env.DEV) (window as unknown as { __worldSun: (deg: number) => void }).__worldSun = (deg) => { OFF_AXIS = (deg * Math.PI) / 180; aimWorldSun(); };
  aimWorldSun = () => {
    const toWorld = world.basePos().subtract(SHIP_AT).normalize();
    // The true sunlight's direction, less its part along the line of sight.
    const true0 = sunOutside.direction;
    let across = true0.subtract(toWorld.scale(B.Vector3.Dot(true0, toWorld)));
    if (across.lengthSquared() < 1e-4) across = B.Vector3.Cross(toWorld, B.Axis.Y);
    across.normalize();
    sunWorld.direction.copyFrom(toWorld.scale(Math.cos(OFF_AXIS)).add(across.scale(Math.sin(OFF_AXIS))));
    // The world turns to it: its sun's own place on it (a locked world's hot face) is where this light falls.
    world.setSun(sunWorld.direction.scale(-1));
  };
  aimWorldSun();
  const setWorld = (look: WorldLook) => {
    world.show(look);
    // The sunlight takes the colour of this system's star.
    const c = starColour(look.primary);
    sun.diffuse = c;
    sun.specular = c;
    sunOutside.diffuse = c;
    sunOutside.specular = c;
    sunWorld.diffuse = c;
    sunWorld.specular = c;
  };
  const port = buildDownport(scene, world);
  /** Landed: the look and the sun's height, for whether the stars and space's own sky show. */
  let landedLook: WorldLook | null = null, landedAlt = 1, clearing = 0;
  let approaching = false, farOut = false;
  const showNightSky = () => {
    // Stars without air, or at night (the sun more than about 5 degrees down); space's backdrop too, under thick
    // air only at night (by day the sky is opaque and would only show through the haze).
    // Climbing out after lifting off, the air thins to space: the stars come out.
    const night = landedAlt < -0.09 || clearing > 0.3;
    for (const s of stars) s.setEnabled(!inJump && (!landedLook || landedLook.atmosphere < 2 || night));
    sky.setEnabled(!inJump && (!landedLook || landedLook.atmosphere < 6 || night));
    // Over the ground, or closing on the world to land, drawn out past its far edge (LANDED_STARS_M), or they stood
    // in front of it.
    const out = !!landedLook || approaching;
    for (const s of stars) s.scaling.setAll(out ? LANDED_STARS_M / 7000 : 1);
    sky.scaling.setAll(out ? LANDED_SKY_M / SKY_REACH : 1);
    if (out !== farOut) { farOut = out; if (!landedSun) turnFar(heading); }
  };
  // On the ground at a starport (landed.ts): the world's own ground from PlanetHex, the port and its town.
  const landed = buildLanded(scene, addOutside);
  // The landed view's haze is scene fog: nothing in space is to be fogged.
  for (const m of [sky, sunDisc, ...stars]) m.applyFog = false;
  for (const m of landed.meshes) addOutside(m);
  // Nearest first: the room and everything in it, then what is close outside, the world, the
  // stars, and the sky last of all, so nothing hidden behind something nearer is shaded.
  for (const m of worldMeshes) drawAfter(m, DRAW_WORLD);
  for (const m of stars) drawAfter(m, DRAW_STARS);
  drawAfter(sky, DRAW_SKY);
  drawAfter(landed.dome, DRAW_SKY);
  scene.setRenderingOrder(0, nearestFirst);
  return {
    sun, sky, planet: world.mesh, excludeFromGlow: [sky, sunDisc, ...stars, landed.dome, ...(world.mesh.getChildMeshes() as B.Mesh[])], setWorld,
    surface: world.surface, setSelfLit: world.setSelfLit,
    setNear: world.setNear, setTime: world.setTime,
    setApproach(a) {
      world.setApproach(a);
      if ((a > 0) !== approaching) { approaching = a > 0; showNightSky(); }
    },
    setLanding: world.setLanding,
    setLandingGround: (g) => world.setLandingGround(g, () => (g ? landed.groundColours(g) : null)),
    setDescent(alt, ahead, pitch, haze, clear = 0) {
      const tip = landed.setDescent(alt, ahead, pitch, haze, clear);
      if (tip !== landedTip) { landedTip = tip; applyLandedSun(); }
      if (clear !== clearing) { clearing = clear; showNightSky(); }
    },
    hover: landed.hover,
    setPort: port.setOn,
    prepareLanded: landed.prepare,
    setLanded(look) {
      landed.show(look);
      landedLook = look;
      if (!look && landedSun) {
        // Back to space: the sun as it was, by the ship's heading.
        landedSun = null;
        sunOutside.intensity = 4.2;
        sunDisc.setEnabled(!inJump);
        lastTheta = NaN;
        turnFar(heading);
        turnSun(heading);
      }
      showNightSky();
    },
    setLandedSun(toSun) {
      // The daylight: full with the sun 8 degrees up, none 3 degrees below the horizon.
      const alt = Math.asin(Math.max(-1, Math.min(1, toSun.y)));
      landedSun = { toSun: toSun.normalizeToNew(), day: Math.max(0, Math.min(1, (alt + 0.05) / 0.19)) };
      landedAlt = alt;
      applyLandedSun();
      landed.setSun(alt);
      showNightSky();
    },
    setHeading(theta) { if (theta !== heading) turnFar(theta); turnSun(theta); },
    setBodyAngle(theta) { world.setAngle(theta); aimWorldSun(); },
    addOutside,
    keepInside(light) {
      insideLights.push(light);
      light.excludedMeshes.push(...worldMeshes, ...outsideMeshes);
    },
    setShadowsAllowed(on) { shadowsAllowed = on; lastTheta = NaN; turnSun(heading); },
    setInJump(on) {
      if (on === inJump) return;
      inJump = on;
      for (const m of [sky, sunDisc, ...stars]) m.setEnabled(!on);
      sunOutside.setEnabled(!on);
      sunWorld.setEnabled(!on);
      sun.setEnabled(!on && interiorSun);
    },
    setInteriorSun(on) { interiorSun = on; sun.setEnabled(on && !inJump); },
    setSky(seed, near) {
      skyPainter.paint(seed, near);
      starField.reseed(seed);
    },
  };
}

/**
 * The order solid things are drawn in. Babylon draws them in the order they were made, which put
 * the sky and the world first and the room over them: every pixel of sky and world behind a wall,
 * the floor or a console was shaded and then covered. Drawn nearest first, the depth test throws
 * those pixels away before any work is done on them. The picture is the same either way.
 */
const DRAW_OUTSIDE = 1, DRAW_WORLD = 2, DRAW_STARS = 3, DRAW_SKY = 4;
const drawOrder = new WeakMap<B.AbstractMesh, number>();
const drawAfter = (m: B.AbstractMesh, order: number) => { drawOrder.set(m, order); };
/** Sorts solid sub-meshes by that order; within one, as they were made (the sort is stable). */
export const nearestFirst = (a: B.SubMesh, b: B.SubMesh): number =>
  (drawOrder.get(a.getMesh()) ?? 0) - (drawOrder.get(b.getMesh()) ?? 0);

/** Where a body sits when the ship is in orbit round it: ahead and a little to starboard, slightly below. */
export const BODY_AT = new B.Vector3(2200, -120, 4300);
/** Its bearing from dead ahead, radians (positive to starboard). */
export const BODY_BEARING = Math.atan2(BODY_AT.x, BODY_AT.z);

/**
 * Worlds are drawn large: from orbit an Earth-sized one is about 52 degrees
 * across (it was 30), filling most of the height of the view. Capped so the
 * biggest gas giant's surface stays well clear of the ship and the highport.
 */
const WORLD_GAIN = 1.8, LARGEST_WORLD = 2.5;
/**
 * How far out the sky's sphere is, and so how far anything outside can be seen: beyond the far side of the largest
 * giant's rings, about 12,500 (at 8,000 it cut them off along a line that flickered: the user's, 12 December 2026),
 * with room between the two for the depth buffer to tell them apart (it resolves about 250 units that far out).
 * The skim (skim.ts) reckons with it: its cloud deck is seen only this far.
 */
export const SKY_REACH = 14500;
/**
 * Over the ground's view, and closing on a world to land, the stars and the sun's disc are drawn this far out (in
 * space, 7,000) and the sky's sphere LANDED_SKY_M: beyond the far ground, drawn pulled in to 18,500 (landed.ts
 * PULLED_TO_M), and beyond the world's far side as it swells, and short of the eye's reach (20,000). Nearer, they
 * stood in front of them: the stars were seen through the world coming in to land (the user's, 13 December 2026).
 */
const LANDED_STARS_M = 19_000, LANDED_SKY_M = 19_600;
/** How far a giant's pole leans towards the ship, radians (buildPlanet, turn). */
const GIANT_LEAN = (22 * Math.PI) / 180;
/** Coming in to land: the eye, and how close the world's surface comes (scene units) before the ground takes over. */
const SHIP_EYE = new B.Vector3(3.2, 1.3, 0), APPROACH_GAP = 250;
/**
 * The sphere built round the place she is landing at (buildPlanet, laySpot): its rings, geometric from SPOT_NEAR
 * radians out from the place (about 2 km on a size-8 world) to the far side, each of SPOT_SEGMENTS points.
 */
const SPOT_RINGS = 100, SPOT_SEGMENTS = 192, SPOT_NEAR = 3e-4;
/** How big the world is drawn at the handover (its radius, scene units): any size looks the same; this keeps it in reach. */
const LAND_RADIUS = 8000;
/** The rotation taking the frame `e` (three unit vectors) onto `f`: for Babylon's row vectors, e transposed times f. */
function frameTurn(e: B.Vector3[], f: B.Vector3[]): B.Quaternion {
  const c = (v: B.Vector3, i: number) => (i === 0 ? v.x : i === 1 ? v.y : v.z);
  const m: number[] = [];
  for (let i = 0; i < 3; i++) {
    for (let j = 0; j < 3; j++) m.push(c(e[0]!, i) * c(f[0]!, j) + c(e[1]!, i) * c(f[1]!, j) + c(e[2]!, i) * c(f[2]!, j));
    m.push(0);
  }
  m.push(0, 0, 0, 1);
  return B.Quaternion.FromRotationMatrix(B.Matrix.FromArray(m));
}
const turnBy = (q: B.Quaternion, v: B.Vector3): B.Vector3 => v.rotateByQuaternionToRef(q, new B.Vector3());
/**
 * The turn taking direction `a` onto `A` exactly and `b` as near onto `B` as it can go (each pair the same angle
 * apart, or near it); null where either pair lies along one line.
 */
function aimAt(a: B.Vector3, b: B.Vector3, A: B.Vector3, Bv: B.Vector3): B.Quaternion | null {
  const side = (x: B.Vector3, y: B.Vector3) => y.subtract(x.scale(B.Vector3.Dot(x, y)));
  const y = side(a, b), Y = side(A, Bv);
  if (y.lengthSquared() < 1e-8 || Y.lengthSquared() < 1e-8) return null;
  y.normalize(); Y.normalize();
  return frameTurn([a, y, B.Vector3.Cross(a, y)], [A, Y, B.Vector3.Cross(A, Y)]);
}
const smooth01 = (x: number) => { const t = Math.max(0, Math.min(1, x)); return t * t * (3 - 2 * t); };
/** Along the great circle from unit vector `a` to `b`, `t` of the way. */
function slerpV(a: B.Vector3, b: B.Vector3, t: number): B.Vector3 {
  const d = Math.max(-1, Math.min(1, B.Vector3.Dot(a, b))), w = Math.acos(d);
  if (w < 1e-5) return B.Vector3.Lerp(a, b, t).normalize();
  const s = Math.sin(w);
  return a.scale(Math.sin((1 - t) * w) / s).add(b.scale(Math.sin(t * w) / s)).normalize();
}
/** The steepest slope the close maps hold (closeMaps), rise over run: about 27 degrees. */
const CLOSE_SLOPE = 0.5;
/** How much the close maps' slopes are raised far off, to show as the world's own relief does (planetshade.ts). */
const CLOSE_RAISED = 6;
/**
 * The ground she is landing on (portground.ts) as two maps for the world's shader (planetshade.ts closeMap,
 * closeDetail), a row for each ring out from the place and a column for each bearing: its colours; and its slopes (as
 * the world's own detail map has them: rising the way the world's map runs, east, and south), the sea taken as level,
 * and where it is open water. Rise over run, as the ground's view will light it (raised by the shader while far off).
 * The colours are the ground's own as its view varies them, once it is built (`varied`), else PlanetHex's.
 */
function closeMaps(g: PortGround, varied: Float32Array | null): { colour: Uint8Array; detail: Uint8Array } {
  const S = g.segments, R = g.rings, sea = g.seaM;
  const colour = new Uint8Array(S * R * 4), detail = new Uint8Array(S * R * 4);
  const at = (k: number, s: number) => (k === 0 ? 0 : 1 + (k - 1) * S + (((s % S) + S) % S));
  const level = (k: number, s: number) => { const h = g.heightM[at(k, s)]!; return sea === null ? h : Math.max(sea, h); };
  const db = (2 * Math.PI) / S, unit = (v: number) => Math.max(-1, Math.min(1, v / CLOSE_SLOPE));
  for (let k = 1; k <= R; k++) {
    const r = g.radiiKm[k]! * 1000, kin = k - 1, kout = Math.min(R, k + 1);
    const run = (g.radiiKm[kout]! - (kin === 0 ? 0 : g.radiiKm[kin]!)) * 1000;
    for (let s = 0; s < S; s++) {
      const i = at(k, s), o = ((k - 1) * S + s) * 4;
      for (let c = 0; c < 3; c++) colour[o + c] = varied ? Math.round(varied[i * 4 + c]! * 255) : g.colour[i * 3 + c]!;
      colour[o + 3] = 255;
      // Rising outwards and clockwise, then east and north (the ground's), then the world map's way round.
      const out = (level(kout, s) - level(kin, s)) / Math.max(1, run), round = (level(k, s + 1) - level(k, s - 1)) / (2 * r * db);
      const b = s * db, east = out * Math.sin(b) + round * Math.cos(b), north = out * Math.cos(b) - round * Math.sin(b);
      detail[o] = 128 + 127 * unit(-east);
      detail[o + 1] = 128 + 127 * unit(-north);
      detail[o + 2] = sea === null ? 0 : 255 * Math.max(0, Math.min(1, (sea - g.heightM[i]!) / 4 + 0.5));
      detail[o + 3] = 255;
    }
  }
  return { colour, detail };
}
/** Where a landing is, a unit vector in the planet mesh's frame (as buildPlanet's portPlace). */
const landPlace = (to: LandingTo): B.Vector3 =>
  new B.Vector3(-Math.cos(to.lat) * Math.cos(to.lon), -Math.sin(to.lat), -Math.cos(to.lat) * Math.sin(to.lon));

/** A number from a string, for seeding. */
function hashSeed(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

/**
 * Sharp point stars in three magnitudes; the brightest are bright enough to
 * bloom. Random, not on the map, spread evenly over the whole sky, and drawn
 * afresh for each system (reseed) so every system has its own sky.
 */
async function buildStars(scene: B.Scene): Promise<{ meshes: B.Mesh[]; reseed(seed: string): void }> {
  const layers = [
    { count: 6000, size: 1.5, lo: 0.25, hi: 1.0 },
    { count: 500, size: 2.5, lo: 0.9, hi: 2.2 },
    { count: 50, size: 3.5, lo: 2.0, hi: 4.0 },
  ];
  const place = (rnd: () => number, l: (typeof layers)[number], p: B.CloudPoint) => {
    const u = rnd() * 2 - 1, th = rnd() * Math.PI * 2, r = Math.sqrt(1 - u * u);
    p.position = new B.Vector3(r * Math.cos(th), u, r * Math.sin(th)).scaleInPlace(7000);
    const b = l.lo + Math.pow(rnd(), 3) * (l.hi - l.lo);
    const t = rnd();
    const [cr, cg, cb] = t < 0.15 ? [1, 0.8, 0.62] : t < 0.3 ? [0.72, 0.82, 1] : [0.96, 0.97, 1];
    p.color = new B.Color4(cr * b, cg * b, cb * b, 1);
  };
  const meshes: B.Mesh[] = [];
  const systems: B.PointsCloudSystem[] = [];
  for (const [k, l] of layers.entries()) {
    const rnd = mulberry32(2024 + k);
    const pcs = new B.PointsCloudSystem(`stars${l.size}`, l.size, scene, { updatable: true });
    pcs.addPoints(l.count, (p: B.CloudPoint) => place(rnd, l, p));
    const mesh = await pcs.buildMeshAsync();
    mesh.infiniteDistance = true;
    mesh.isPickable = false;
    const mat = mesh.material as B.StandardMaterial;
    mat.disableLighting = true;
    mat.emissiveColor = B.Color3.White();
    meshes.push(mesh);
    systems.push(pcs);
  }
  return {
    meshes,
    reseed(seed) {
      systems.forEach((pcs, k) => {
        const rnd = mulberry32(hashSeed(`${seed}:${k}`));
        for (const p of pcs.particles) place(rnd, layers[k]!, p);
        pcs.setParticles();
      });
    },
  };
}

/**
 * The sky sphere: the galactic band, the system's nebulae and the faint unresolved
 * stars, drawn by the graphics card into one texture that wraps the whole sky
 * (skybake.ts). Drawn again on arriving in a system (paint), with that system's
 * nearby stars along the band.
 */
function buildSky(scene: B.Scene, sunDir: B.Vector3): { mesh: B.Mesh; paint(seed: string, near: NearStar[]): void } {
  const { texture: tex, paint } = bakedSky(scene, 4096, 2048);
  paint("start", []);

  const sky = B.MeshBuilder.CreateSphere("sky", { diameter: SKY_REACH * 2, segments: 32, sideOrientation: B.Mesh.BACKSIDE }, scene);
  const mat = new B.StandardMaterial("skyMat", scene);
  // StandardMaterial adds emissiveColor to the texture, so brighten with level instead.
  tex.level = 1.6;
  mat.emissiveTexture = tex;
  mat.emissiveColor = B.Color3.Black();
  mat.disableLighting = true;
  mat.backFaceCulling = false;
  // The backdrop to everything, so it leaves no depth behind to hide what is drawn after it. The sun's glow is a flat
  // square facing the eye: off to the side its far edge reaches past the sky's sphere (on the ground, 19 km out against
  // 19.6 km), and the sphere cut it off along a jagged line of its facets that crawled as the view turned (the user's,
  // at sunset, 13 December 2026).
  mat.disableDepthWrite = true;
  sky.material = mat;
  sky.infiniteDistance = true;
  sky.isPickable = false;
  sky.applyFog = false;
  // Tilt the band so it crosses the window at an angle.
  sky.rotation.set(0.5, 0.3 + Math.atan2(sunDir.x, sunDir.z) * 0, 0.4);
  return { mesh: sky, paint };
}

function buildSunDisc(scene: B.Scene, sunDir: B.Vector3): B.Mesh {
  const size = 512;
  const tex = new B.DynamicTexture("sunTex", { width: size, height: size }, scene, true);
  const ctx = tex.getContext() as unknown as CanvasRenderingContext2D;
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, "rgba(255,255,250,1)");
  g.addColorStop(0.07, "rgba(255,250,235,1)");
  g.addColorStop(0.12, "rgba(255,225,170,0.55)");
  g.addColorStop(0.35, "rgba(255,190,120,0.12)");
  g.addColorStop(1, "rgba(255,170,90,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  tex.hasAlpha = true;
  tex.update();

  const disc = B.MeshBuilder.CreatePlane("sunDisc", { size: 1400 }, scene);
  const mat = new B.StandardMaterial("sunMat", scene);
  tex.level = 4;
  mat.emissiveTexture = tex;
  mat.opacityTexture = tex;
  mat.emissiveColor = B.Color3.Black();
  mat.disableLighting = true;
  mat.alphaMode = B.Constants.ALPHA_ADD;
  disc.material = mat;
  disc.position = sunDir.scale(-7000);
  disc.billboardMode = B.Mesh.BILLBOARDMODE_ALL;
  disc.isPickable = false;
  // The furthest thing there is, so the first of the see-through things drawn: last (the default), it was added over
  // everything in front of it, the skim's murk included, and shone through it (skim.ts).
  disc.alphaIndex = -1;
  return disc;
}

/**
 * The world sphere, its air and (a giant's) its rings. Hidden until a world is shown.
 * show() swaps in a new world; setNear() shrinks it with distance as the ship
 * moves away; setTime() turns it to the game clock.
 */
function buildPlanet(scene: B.Scene): {
  mesh: B.Mesh; show(look: WorldLook): void; setNear(share: number): void; setTime(hours: number): void;
  setAngle(radians: number): void; setApproach(a: number): void;
  /** Turn the world to its sun: `toSun` is the way to it from the world, in the scene. */
  setSun(toSun: B.Vector3): void;
  /** The way to the sun from the world, in the scene (setSun). */
  sunward(): B.Vector3;
  surface(): B.DynamicTexture | null;
  setSelfLit(k: number): void;
  /** Where the shown world's starport is, a unit vector in the mesh's own frame; null where it has none on record. */
  portPlace(): B.Vector3 | null;
  setLanding(to: LandingTo | null): void;
  /** `colours`: the ground's own, as its view varies them (landed.ts groundColours), once it is built. */
  /** `colours`: the built ground's own, asked for only while they're still wanted (a copy of the mesh's, so not each frame). */
  setLandingGround(g: PortGround | null, colours: () => Float32Array | null): void;
  /** Where the world sits in orbit, before any landing moves it (setAngle). */
  basePos(): B.Vector3;
} {
  const BASE = 2600;
  const planet = B.MeshBuilder.CreateSphere("planet", { diameter: BASE, segments: 96 }, scene);
  // The plate's columns run the other way round the sphere from Babylon's own: Babylon's frame is left-handed and
  // PlanetHex's right-handed (three.js), so laid on as Babylon lays it the world came out a mirror image of PlanetHex's
  // own, and of the ground she lands on (portground.ts). Found 13 December 2026, bringing the two together to land.
  {
    const uv = planet.getVerticesData(B.VertexBuffer.UVKind)!;
    for (let i = 0; i < uv.length; i += 2) uv[i] = 1 - uv[i]!;
    planet.setVerticesData(B.VertexBuffer.UVKind, uv);
  }
  planet.position = new B.Vector3(2200, -120, 4300); // BODY_AT
  // Its own shader (planetshade.ts): relief, the sea's glint, drifting cloud and its shadows, city lights, the air's haze.
  const pm = worldMaterial(scene);
  const levelMap = plainMap(scene, "levelMap", "rgb(128,128,0)"), noMap = plainMap(scene, "noMap", "rgb(0,0,0)");
  pm.setTexture("surfaceMap", noMap);
  pm.setTexture("detailMap", levelMap);
  pm.setTexture("veilMap", noMap);
  pm.setTexture("ringMap", noMap);
  pm.setTexture("closeMap", noMap);
  pm.setTexture("closeDetail", levelMap);
  planet.material = pm;
  planet.isPickable = false;
  planet.setEnabled(false);
  // Where the world is; the world turns inside it (turn(), below).
  const axis = new B.TransformNode("planetAxis", scene);
  axis.position.copyFrom(planet.position);
  planet.parent = axis;
  planet.position.setAll(0);

  // The air: the inside of a shell round the world, so it shows beyond the limb as a glow lit by the sun, and is
  // hidden by the world where the world is in front of it (the haze over the face is the world's own shader's).
  const atmo = B.MeshBuilder.CreateSphere("atmosphere", { diameter: BASE, segments: 64, sideOrientation: B.Mesh.BACKSIDE }, scene);
  atmo.parent = planet;
  const am = airMaterial(scene);
  atmo.material = am;
  atmo.isPickable = false;
  atmo.alphaIndex = 2;
  // A giant's rings: a disc in the plane of its equator, turning with it; its inside is cut away by the shader, and
  // its outside too, at 1: the disc is a little larger, so the rings' rim is the shader's true circle and not the
  // disc's 128 straight sides, which turned with the giant and made the rim flicker (the user's, 12 December 2026).
  const rings = B.MeshBuilder.CreateDisc("rings", { radius: 1.02, tessellation: 128 }, scene);
  rings.rotation.x = Math.PI / 2;
  rings.parent = planet;
  const rm = ringMaterial(scene);
  rm.setTexture("ringMap", noMap);
  rings.material = rm;
  rings.isPickable = false;
  rings.alphaIndex = 1;
  rings.setEnabled(false);
  // Coming in to land (setLanding): the world drawn instead as a sphere built round the place she is landing at, its
  // rings close together there and further apart away from it, so it stays round close up where the plain sphere's
  // facets would show; its map's place worked out from each point (planetshade.ts), as it has no seam of its own.
  const spot = B.MeshBuilder.CreateSphere("planetSpot", { diameter: 2, segments: 4, updatable: true }, scene);
  {
    const vd = new B.VertexData(), n = 1 + SPOT_RINGS * SPOT_SEGMENTS + 1;
    vd.positions = new Float32Array(n * 3);
    vd.normals = new Float32Array(n * 3);
    vd.uvs = new Float32Array(n * 2);
    // Wound as Babylon's own sphere is: wound the other way, only the inside of the far side was drawn, a quite
    // different part of the world.
    const idx: number[] = [], last = n - 1;
    for (let s = 0; s < SPOT_SEGMENTS; s++) idx.push(0, 1 + ((s + 1) % SPOT_SEGMENTS), 1 + s);
    for (let k = 0; k < SPOT_RINGS - 1; k++) {
      for (let s = 0; s < SPOT_SEGMENTS; s++) {
        const a = 1 + k * SPOT_SEGMENTS + s, b = 1 + k * SPOT_SEGMENTS + ((s + 1) % SPOT_SEGMENTS);
        idx.push(a, b, a + SPOT_SEGMENTS, b, b + SPOT_SEGMENTS, a + SPOT_SEGMENTS);
      }
    }
    const end = 1 + (SPOT_RINGS - 1) * SPOT_SEGMENTS;
    for (let s = 0; s < SPOT_SEGMENTS; s++) idx.push(end + s, end + ((s + 1) % SPOT_SEGMENTS), last);
    vd.indices = idx;
    vd.applyToMesh(spot, true);
  }
  spot.parent = planet;
  spot.material = pm;
  spot.isPickable = false;
  spot.setEnabled(false);
  spot.alwaysSelectAsActiveMesh = true;
  /** Lay the spot sphere round `at` (a unit vector in the planet mesh's frame). */
  const laySpot = (at: B.Vector3) => {
    const pos = spot.getVerticesData(B.VertexBuffer.PositionKind) as Float32Array;
    const nor = spot.getVerticesData(B.VertexBuffer.NormalKind) as Float32Array;
    const e1 = (Math.abs(at.y) < 0.9 ? B.Vector3.Cross(at, B.Axis.Y) : B.Vector3.Cross(at, B.Axis.X)).normalize();
    const e2 = B.Vector3.Cross(at, e1).normalize();
    const put = (i: number, theta: number, alpha: number) => {
      const c = Math.cos(theta), sn = Math.sin(theta), ca = Math.cos(alpha), sa = Math.sin(alpha);
      const x = at.x * c + (e1.x * ca + e2.x * sa) * sn, y = at.y * c + (e1.y * ca + e2.y * sa) * sn, z = at.z * c + (e1.z * ca + e2.z * sa) * sn;
      nor[i * 3] = x; nor[i * 3 + 1] = y; nor[i * 3 + 2] = z;
      pos[i * 3] = x * BASE / 2; pos[i * 3 + 1] = y * BASE / 2; pos[i * 3 + 2] = z * BASE / 2;
    };
    put(0, 0, 0);
    const growth = Math.pow(Math.PI * 0.999 / SPOT_NEAR, 1 / (SPOT_RINGS - 1));
    for (let k = 0; k < SPOT_RINGS; k++) {
      const theta = SPOT_NEAR * Math.pow(growth, k);
      for (let s = 0; s < SPOT_SEGMENTS; s++) put(1 + k * SPOT_SEGMENTS + s, theta, (s / SPOT_SEGMENTS) * Math.PI * 2);
    }
    put(pos.length / 3 - 1, Math.PI, 0);
    spot.updateVerticesData(B.VertexBuffer.PositionKind, pos);
    spot.updateVerticesData(B.VertexBuffer.NormalKind, nor);
    spot.refreshBoundingInfo();
  };

  // Compiled now, not in the frame a world is first shown.
  void pm.forceCompilationAsync(planet).catch(() => {});
  void am.forceCompilationAsync(atmo).catch(() => {});
  void rm.forceCompilationAsync(rings).catch(() => {});

  let shown: WorldLook | null = null;
  let near = 1, approach = 0;
  let hours = 0;
  const toSun = new B.Vector3(0, 0, -1);
  /**
   * The world as it sits in orbit (setAngle, turn, size); coming in to land (setLanding) it is moved, turned and drawn
   * from that towards the ground's own view (place).
   */
  const basePos = new B.Vector3(2200, -120, 4300);
  let baseRot = B.Quaternion.Identity(), baseK = 1, orbitK = 1;
  /** Where its sun stands overhead, in the mesh's frame (turn); and the sun as the world is lit, in the scene. */
  const subsolarMesh = new B.Vector3(0, 0, -1), litFrom = new B.Vector3(0, 0, -1);
  let landTo: LandingTo | null = null, spotKey = "";
  const landing = new B.Vector4();
  // The ground she is landing on, as maps for the shader round the place (setLandingGround, closeMaps), and where it
  // lies on the world: the place, and its east and north as the ground has them, in the mesh's frame.
  let closeFor: PortGround | null = null, closeTex: B.RawTexture[] = [], closeVaried = false;
  const closeA = new B.Vector4(), closeB = new B.Vector4(), closeC = new B.Vector3(), closeE = new B.Vector3(), closeN = new B.Vector3();
  // Lit there as the ground's own view lights it, by the handover: the light its sky throws down, and its sea's colour.
  const groundSky = new B.Vector4(), groundLook = new B.Vector4();
  let skyFor = -1;
  const setLandingGround = (g: PortGround | null, colourOf: () => Float32Array | null) => {
    // Made again once the ground is built, with its own colours.
    if (g === closeFor && closeVaried) return;
    const colours = g ? colourOf() : null;
    if (g === closeFor && !colours) return;
    closeFor = g;
    closeVaried = !!colours;
    for (const t of closeTex) t.dispose();
    closeTex = [];
    if (!g || g.rings < 2) {
      pm.setTexture("closeMap", noMap);
      pm.setTexture("closeDetail", levelMap);
      return;
    }
    const maps = closeMaps(g, colours);
    closeTex = [maps.colour, maps.detail].map((data) => {
      const t = B.RawTexture.CreateRGBATexture(data, g.segments, g.rings, scene, false, false, B.Texture.BILINEAR_SAMPLINGMODE);
      t.wrapU = B.Texture.WRAP_ADDRESSMODE;
      t.wrapV = B.Texture.CLAMP_ADDRESSMODE;
      return t;
    });
    pm.setTexture("closeMap", closeTex[0]!);
    pm.setTexture("closeDetail", closeTex[1]!);
    // PlanetHex's frame (portground.ts frame), then the mesh's: (x, y, z) to (-x, -y, -z), as landPlace.
    const cl = Math.cos(g.lat), c = [cl * Math.cos(g.lon), Math.sin(g.lat), cl * Math.sin(g.lon)] as const;
    const el = Math.hypot(c[2], c[0]) || 1, e = [c[2] / el, 0, -c[0] / el] as const;
    const n = [c[1] * e[2] - c[2] * e[1], c[2] * e[0] - c[0] * e[2], c[0] * e[1] - c[1] * e[0]] as const;
    closeC.set(-c[0], -c[1], -c[2]);
    closeE.set(-e[0], -e[1], -e[2]);
    closeN.set(-n[0], -n[1], -n[2]);
    closeA.set(g.rings, g.radiiKm[1]!, Math.log(g.radiiKm[2]! / g.radiiKm[1]!), g.radiusKm);
  };
  // Closing on the place: the clouds, the air over the face and the air's shell fade, as the ground that takes over
  // has none of them (place).
  let landFade = 0;
  // What the shaders are told each frame, once everything that moves the world has run.
  let sunCol = new B.Color3(1, 0.95, 0.86), selfLit = 0;
  const opts = new B.Vector4(), flow = new B.Vector4(), ringEdge = new B.Vector3(), air = new B.Vector3();
  const airShape = new B.Vector4(), ringShape = new B.Vector3(), spin = new B.Vector3(0, 1, 0);
  /** Seconds for the clouds to drift once round the world, and for a giant's winds to run through their cycle. */
  const CLOUD_LAP = 2400, WIND_CYCLE = 110;
  const began = performance.now();
  scene.onBeforeCameraRenderObservable.add((cam) => {
    if (!shown || !planet.isEnabled()) return;
    const radius = (BASE / 2) * planet.scaling.x, secs = (performance.now() - began) / 1000;
    // Where no pass after the scene maps the colours to the screen (port.ts), the shaders do it themselves.
    const ip = scene.imageProcessingConfiguration, tone = ip.applyByPostProcess ? 0 : ip.exposure;
    if (planet.rotationQuaternion) B.Axis.Y.rotateByQuaternionToRef(planet.rotationQuaternion, spin);
    const ringed = shown.giant?.ring ?? null;
    for (const m of [pm, am, rm]) {
      m.setVector3("eye", cam.globalPosition);
      m.setVector3("toSun", litFrom);
      m.setColor3("sunColour", sunCol);
      m.setVector3("centre", axis.position);
    }
    pm.setVector3("ringAxis", spin);
    rm.setVector3("ringAxis", spin);
    pm.setVector4("opts", opts.set(shown.detail ? 0.7 : 0, shown.cloudy * (1 - landFade), shown.lit, shown.giant ? 1 : 0));
    pm.setVector4("flow", flow.set((secs / CLOUD_LAP) % 1, shown.giant?.phases[0] ?? 0, shown.giant?.phases[1] ?? 0, (secs / WIND_CYCLE) % 1));
    pm.setVector3("ring", ringEdge.set(ringed ? radius * ringed.inner : 0, ringed ? radius * ringed.outer : 1, ringed ? 1 : 0));
    pm.setVector3("air", air.set(shown.rim ? shown.air.amount : 0, tone, selfLit));
    pm.setVector4("landing", landing.set(spot.isEnabled() ? 1 : 0, landFade, 0, 0));
    // The ground's own maps round the place: at first only as far out as they are sharper than the world's (about a
    // sixteenth of its radius), and by the handover all the way out, so the world there is what the ground will show.
    const g = spot.isEnabled() ? closeFor : null;
    if (g) {
      const farKm = g.radiiKm[g.rings]!, sharpKm = Math.min(farKm, g.radiusKm * 0.06), k = smooth01(approach);
      // Its slopes raised as the world's are while far off, to as they are by the handover.
      closeB.set(1, sharpKm + (farKm * 0.97 - sharpKm) * k, g.segments, CLOSE_RAISED + (1 - CLOSE_RAISED) * smooth01((approach - 0.4) / 0.6));
      if (shown.atmosphere !== skyFor) {
        skyFor = shown.atmosphere;
        const s = groundSkyOf(skyFor);
        groundSky.set(s.diffuse[0], s.diffuse[1], s.diffuse[2], s.intensity);
      }
      const sea = seaAlbedoOf(g);
      groundLook.set(sea[0], sea[1], sea[2], smooth01((approach - 0.6) / 0.4));
    } else {
      closeB.set(0, 1, 1, 1);
      groundLook.w = 0;
    }
    pm.setVector4("groundSky", groundSky);
    pm.setVector4("groundLook", groundLook);
    pm.setVector4("closeA", closeA);
    pm.setVector4("closeB", closeB);
    pm.setVector3("closeC", closeC);
    pm.setVector3("closeE", closeE);
    pm.setVector3("closeN", closeN);
    am.setVector4("shape", airShape.set(radius, radius * (1 + shown.air.depth), shown.air.amount * (1 - landFade), tone));
    rm.setVector3("shape", ringShape.set(ringed ? ringed.inner / ringed.outer : 0.5, radius, tone));
  });
  /**
   * The world turned so the point its sun stands over at this hour (daylight.ts) faces the sun, its spin axis leaning
   * as near upright as its tilt lets it: a locked world's hot face to its star, a turning world's day where the clock
   * puts it, so what is lit from space is what is lit on the ground (outside.ts, sunOver).
   */
  const turn = () => {
    if (!shown) return;
    const s = subsolar(shown.sky, hours), p = spinAxis(shown.sky);
    // PlanetHex's frame on Babylon's sphere: the plate goes on with its top row at the sphere's foot and its columns
    // running the other way round (buildPlanet), so the world's (x, y, z) is the mesh's (-x, -y, -z), its north pole
    // at the bottom of the mesh.
    const ms = new B.Vector3(-s[0], -s[1], -s[2]);
    subsolarMesh.copyFrom(ms);
    let mp = new B.Vector3(-p[0], -p[1], -p[2]);
    mp = mp.subtract(ms.scale(B.Vector3.Dot(mp, ms)));
    if (mp.lengthSquared() < 1e-6) mp = B.Vector3.Cross(ms, B.Axis.Z);
    mp.normalize();
    let L = toSun.normalizeToNew();
    let up = B.Axis.Y.subtract(L.scale(L.y));
    if (shown.giant) {
      // A giant leans its pole towards the ship (house rule on looks): seen from its equator's plane, as an upright
      // world is, its rings would be a line and its bands ruled straight across. The pole is the lean itself, and
      // the face is turned to the sun about it as nearly as that allows. (Held square to the sun instead, as a
      // world's pole is, the lean was lost whenever the sun stood behind the ship, and the rings were a line below
      // the windows: seen in orbit round Debarre-7, 12 December 2026. A giant's light is worked out from where the
      // sun is, not from how it is turned, so only which of its bands' longitudes face the sun changes.)
      const toShip = SHIP_EYE.subtract(basePos).normalize();
      up = B.Axis.Y.scale(Math.cos(GIANT_LEAN)).add(toShip.scale(Math.sin(GIANT_LEAN))).normalize();
      L = L.subtract(up.scale(B.Vector3.Dot(L, up)));
      if (L.lengthSquared() < 1e-6) L = B.Vector3.Cross(up, B.Axis.X);
      L.normalize();
    }
    if (up.lengthSquared() < 1e-6) up = B.Axis.Z.subtract(L.scale(L.z));
    up.normalize();
    // The rotation taking (ms, mp, ms x mp) onto (L, up, L x up).
    baseRot = frameTurn([ms, mp, B.Vector3.Cross(ms, mp)], [L, up, B.Vector3.Cross(L, up)]);
    place();
  };
  const size = () => {
    if (!shown) return;
    let k = Math.min(LARGEST_WORLD, shown.scale * WORLD_GAIN) * near;
    orbitK = k;
    // Coming in to land (setApproach): the world swells until its surface is a few hundred metres off, the gap
    // closing at an even rate on a log scale, as it looks coming straight down at a steady speed.
    if (approach > 0) {
      const d = basePos.subtract(SHIP_EYE).length(), r0 = (BASE / 2) * k, gap0 = Math.max(1, d - r0);
      const gap = gap0 * Math.pow(Math.min(1, APPROACH_GAP / gap0), approach);
      k *= (d - gap) / r0;
    }
    baseK = k;
    // Too small to see is not drawn at all.
    planet.setEnabled(!shown.belt && shown.scale * near > 0.002);
    place();
  };
  /**
   * The world where it is drawn. In orbit, as it sits (basePos, baseRot, baseK). Coming in to land (landTo), moved
   * from there to where the ground's own view will have it as it takes over (landed.ts setDescent): the place she is
   * landing at on the nose below, the world's north and her heading where the ground has them, at the handover
   * height. Between the two, the world turns and her place over it moves along the great circle, her height falling
   * steadily on a log scale; and it is lit by its own sun all the way (litFrom), so it ends lit as the ground is.
   */
  const place = () => {
    const to = landTo;
    // Not drawn (the ground's own view has taken over, near 0): nothing to place, and no size to place it by.
    if (!to || !shown || approach <= 0 || orbitK <= 0 || !planet.isEnabled()) {
      axis.position.copyFrom(basePos);
      planet.rotationQuaternion = baseRot;
      planet.scaling.setAll(baseK);
      planet.isVisible = true;
      spot.setEnabled(false);
      litFrom.copyFrom(toSun);
      landFade = 0;
      return;
    }
    const e = approach * approach * (3 - 2 * approach);
    const f = Math.max(0, Math.min(1, (approach - 0.55) / 0.45));
    landFade = f * f * (3 - 2 * f);
    // In orbit: the eye's way from the middle, in the world's own frame, and how far off in radii.
    const r0 = (BASE / 2) * orbitK;
    const d0 = SHIP_EYE.subtract(basePos), rho0 = d0.length() / r0;
    const u0 = turnBy(B.Quaternion.Inverse(baseRot), d0.normalize());
    // At the handover: the ground's frame, tipped nose down, laid on the world at the place.
    const tip = B.Matrix.RotationX(-to.pitch), fb = to.faceBearing;
    const T = (v: B.Vector3) => B.Vector3.TransformNormal(v, tip);
    const up = T(B.Axis.Y), north = T(new B.Vector3(-Math.sin(fb), 0, Math.cos(fb))), east = T(new B.Vector3(Math.cos(fb), 0, Math.sin(fb)));
    const nl = landPlace(to);
    let eastL = new B.Vector3(nl.z, 0, -nl.x);
    if (eastL.lengthSquared() < 1e-9) eastL = new B.Vector3(1, 0, 0);
    eastL.normalize();
    const northL = B.Vector3.Cross(eastL, nl).normalize();
    const rot1 = frameTurn([eastL, nl, northL], [east, up, north]);
    // The world's middle from the eye (m, untipped ground frame first), then as drawn: LAND_RADIUS across.
    const fromEye = T(new B.Vector3(PAD[0] - LANDED_EYE.x, GROUND_Y - to.radiusM - to.alt - LANDED_EYE.y, PAD[1] + to.ahead - LANDED_EYE.z));
    const rho1 = fromEye.length() / to.radiusM;
    const u1 = turnBy(B.Quaternion.Inverse(rot1), fromEye.scale(-1).normalize());
    // Between: her place over it and her height, and how big it is drawn (which, at the same height in radii, only
    // sets how far off it is drawn).
    const rho = 1 + Math.exp(Math.log(Math.max(1e-6, rho0 - 1)) * (1 - e) + Math.log(Math.max(1e-6, rho1 - 1)) * e);
    // Her track over it kept within her horizon as she comes down, so the place does not sink behind it on the way
    // (coming down faster than she closed on it, it did): eased in, so it does not jump at the start.
    const far0 = Math.acos(Math.max(-1, Math.min(1, B.Vector3.Dot(u0, u1))));
    const planned = far0 * (1 - e), seen = 0.6 * Math.acos(1 / rho), w = smooth01(e / 0.3);
    const left = planned - w * Math.max(0, planned - seen);
    const u = slerpV(u0, u1, far0 > 1e-6 ? 1 - left / far0 : e);
    // And turned so the place she is landing at moves steadily across the view from where it was to where it ends,
    // the world's up over her coming round with it. (The two turns blended on their own rolled the place away over
    // the horizon and back halfway in: the user's, 13 December 2026.)
    const toPlace = (v: B.Vector3, h: number) => nl.subtract(v.scale(h)).normalize();
    const rot = aimAt(toPlace(u, rho), u, slerpV(turnBy(baseRot, toPlace(u0, rho0)), turnBy(rot1, toPlace(u1, rho1)), e),
      slerpV(turnBy(baseRot, u0), turnBy(rot1, u1), e)) ?? B.Quaternion.Slerp(baseRot, rot1, e);
    const r = Math.exp(Math.log(r0) * (1 - e) + Math.log(LAND_RADIUS) * e);
    axis.position.copyFrom(SHIP_EYE.subtract(turnBy(rot, u).scale(rho * r)));
    planet.rotationQuaternion = rot;
    planet.scaling.setAll(r / (BASE / 2));
    // The plain sphere gives way to the one built round the place as she closes on it.
    const key = `${to.lat}|${to.lon}`;
    if (key !== spotKey) { spotKey = key; laySpot(nl); }
    planet.isVisible = false;
    spot.setEnabled(true);
    B.Vector3.TransformNormalToRef(subsolarMesh, B.Matrix.FromQuaternionToRef(rot, tmpM), litFrom);
  };
  const tmpM = new B.Matrix();
  let angleNow = NaN;
  return {
    mesh: planet,
    setAngle(theta) {
      if (theta === angleNow) return;
      angleNow = theta;
      basePos.copyFrom(B.Vector3.TransformCoordinates(new B.Vector3(2200, -120, 4300), B.Matrix.RotationY(theta)));
      place();
    },
    basePos: () => basePos,
    setLandingGround,
    setLanding(to) {
      if (to === landTo || (to && landTo && JSON.stringify(to) === JSON.stringify(landTo))) return;
      landTo = to;
      place();
    },
    show(look) {
      // The look it replaces is not disposed here: outside.ts keeps each body's look while in the system, to show again
      // on a trip back (disposed here, the world came back blank), and disposes them when the ship leaves the system.
      shown = look;
      const ringed = look.giant?.ring ?? null;
      pm.setTexture("surfaceMap", look.surface);
      pm.setTexture("detailMap", look.detail ?? levelMap);
      pm.setTexture("veilMap", look.veil ?? noMap);
      pm.setTexture("ringMap", ringed?.strip ?? noMap);
      rm.setTexture("ringMap", ringed?.strip ?? noMap);
      rings.setEnabled(!!ringed);
      if (ringed) rings.scaling.setAll((BASE / 2) * ringed.outer);
      atmo.setEnabled(look.rim !== null && look.air.amount > 0);
      atmo.scaling.setAll(1 + look.air.depth);
      const rim = look.rim ?? B.Color3.Black();
      pm.setColor3("airColour", rim);
      am.setColor3("airColour", rim);
      sunCol = starColour(look.primary);
      // Drawn or not as size() has it (a belt never, nor a world too small to see, nor one hidden by the ground's view).
      size();
      turn();
    },
    setNear(share) { if (share !== near) { near = share; size(); } },
    setApproach(a) { if (a !== approach) { approach = a; size(); } },
    setTime(h) {
      if (h === hours) return;
      hours = h;
      turn();
    },
    setSun(dir) {
      if (dir.equalsWithEpsilon(toSun, 1e-6)) return;
      toSun.copyFrom(dir);
      turn();
    },
    sunward: () => litFrom,
    surface: () => shown?.surface ?? null,
    setSelfLit(k) { selfLit = k; },
    portPlace() {
      const g = shown?.port;
      if (!g) return null;
      // PlanetHex's frame to the mesh's, as in turn().
      return new B.Vector3(-Math.cos(g.lat) * Math.cos(g.lon), -Math.sin(g.lat), -Math.cos(g.lat) * Math.sin(g.lon));
    },
  };
}

/**
 * The downport: a cluster of lights at the starport's own place on the world (PlanetHex's, portground.ts), turning
 * with it, lit by night and gone by day. So what is seen from the highport agrees with the sky over the port when
 * landed: a port in daylight shows no lights, one on the night side or at dusk does.
 */
function buildDownport(scene: B.Scene, world: { mesh: B.Mesh; sunward(): B.Vector3; portPlace(): B.Vector3 | null }): { setOn(on: boolean): void } {
  const planet = world.mesh, worldOf = world;
  /** The sun's height over the port, radians, at which its lights start to come on, and are fully on. */
  const DUSK_FROM = (3 * Math.PI) / 180, DUSK_TO = (-6 * Math.PI) / 180;
  const glowMat = new B.StandardMaterial("downportMat", scene);
  glowMat.emissiveColor = new B.Color3(1, 0.82, 0.5);
  glowMat.disableLighting = true;
  const group = new B.TransformNode("downport", scene);
  const dots: B.Mesh[] = [];
  const rnd = (() => { let s = 5; return () => ((s = (s * 16807) % 2147483647) / 2147483647); })();
  for (let i = 0; i < 18; i++) {
    const d = B.MeshBuilder.CreateSphere("downportLight", { diameter: i === 0 ? 7 : 3 + rnd() * 2, segments: 6 }, scene);
    d.material = glowMat;
    d.parent = group;
    d.isPickable = false;
    const a = rnd() * Math.PI * 2, r = i === 0 ? 0 : 6 + rnd() * 22;
    d.position.set(Math.cos(a) * r, Math.sin(a) * r, 0);
    dots.push(d);
  }
  // All eighteen as one mesh (merge.ts), hung on the group that is laid on the world's face.
  const lights = mergeFixed(dots, "downportLights");
  lights.parent = group;
  group.setEnabled(false);
  let on = false;
  /** Where the port is on the world, in the planet mesh's own (unscaled, unturned) frame: fixed, so it turns with the world. */
  let anchor: B.Vector3 | null = null;
  const cam = () => scene.activeCamera!.position;
  scene.onBeforeRenderObservable.add(() => {
    if (!on || !planet.isEnabled()) { group.setEnabled(false); anchor = null; return; }
    const centre = planet.getAbsolutePosition();
    // The radius for sizing; the bounding sphere's stays the same however the world turns.
    const radius = planet.getBoundingInfo().boundingSphere.radiusWorld;
    const world = planet.computeWorldMatrix(true);
    const surface = planet.getBoundingInfo().boundingBox.extendSize.x * 1.002;
    const place = worldOf.portPlace();
    if (place) anchor = place.scale(surface);
    else if (!anchor) {
      // No place on record for it: on the face towards the ship as first seen, then going round with the world.
      const local = B.Vector3.TransformCoordinates(cam(), world.clone().invert());
      anchor = local.normalize().scale(surface);
    }
    group.position.copyFrom(B.Vector3.TransformCoordinates(anchor, world));
    // Lit as the sun goes down there: none with it 3 degrees up, all with it 6 degrees below the horizon.
    const up = group.position.subtract(centre).normalize();
    const alt = Math.asin(Math.max(-1, Math.min(1, B.Vector3.Dot(up, worldOf.sunward().normalizeToNew()))));
    const night = Math.max(0, Math.min(1, (DUSK_FROM - alt) / (DUSK_FROM - DUSK_TO)));
    if (night < 0.01) { group.setEnabled(false); return; }
    lights.visibility = night;
    group.setEnabled(true);
    group.lookAt(centre);
    // Scale the cluster with how big the world looks (but not with the worlds' enlargement:
    // a port is a small thing on a world, and its lights swelled into orbs).
    // Closing on it to land (setApproach), they are drawn smaller as they come nearer: they grow and spread out
    // as the ship comes in, without swelling into orbs that fill the view.
    const closing = Math.min(1, B.Vector3.Distance(cam(), group.position) / 2500);
    group.scaling.setAll(Math.max(0.2, radius / 1300 / WORLD_GAIN) * Math.pow(closing, 0.8));
  });
  return { setOn(v) { on = v; } };
}

