import * as B from "@babylonjs/core";
import { starColour, type WorldLook } from "./world";
import type { NearStar } from "../shared/sky";
import { mergeFixed } from "./merge";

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
  const sun = new B.DirectionalLight("sun", sunDir, scene);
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
    sunDisc.position.copyFrom(B.Vector3.TransformCoordinates(sunDiscBase, B.Matrix.RotationY(theta)));
  };
  let shadowsAllowed = true;
  let interiorSun = true;
  let inJump = false;
  let lastTheta = NaN;
  /** Point the world's own sun; set once the world is built. */
  let aimWorldSun = () => {};
  const turnSun = (theta: number) => {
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
    // Refresh the lights' mesh lists.
    sunOutside.includedOnlyMeshes = outsideMeshes;
    sun.excludedMeshes = sun.excludedMeshes;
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
  sun.excludedMeshes.push(...worldMeshes);
  sun.excludedMeshes = sun.excludedMeshes; // refresh the light's mesh list
  const SHIP_AT = new B.Vector3(3.2, 1.3, 0);
  const OFF_AXIS = (40 * Math.PI) / 180;
  aimWorldSun = () => {
    const toWorld = (world.mesh.parent as B.TransformNode).position.subtract(SHIP_AT).normalize();
    // The true sunlight's direction, less its part along the line of sight.
    const true0 = sunOutside.direction;
    let across = true0.subtract(toWorld.scale(B.Vector3.Dot(true0, toWorld)));
    if (across.lengthSquared() < 1e-4) across = B.Vector3.Cross(toWorld, B.Axis.Y);
    across.normalize();
    sunWorld.direction.copyFrom(toWorld.scale(Math.cos(OFF_AXIS)).add(across.scale(Math.sin(OFF_AXIS))));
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
  const port = buildDownport(scene, world.mesh);
  const landed = buildLanded(scene, sunDir);
  for (const m of landed.meshes) addOutside(m);
  // Nearest first: the room and everything in it, then what is close outside, the world, the
  // stars, and the sky last of all, so nothing hidden behind something nearer is shaded.
  for (const m of worldMeshes) drawAfter(m, DRAW_WORLD);
  for (const m of stars) drawAfter(m, DRAW_STARS);
  drawAfter(sky, DRAW_SKY);
  drawAfter(landed.dome, DRAW_SKY);
  scene.setRenderingOrder(0, nearestFirst);
  return {
    sun, sky, planet: world.mesh, excludeFromGlow: [sky, sunDisc, ...stars, landed.dome], setWorld,
    setNear: world.setNear, setTime: world.setTime,
    setPort: port.setOn,
    setLanded(look) {
      landed.show(look);
      for (const s of stars) s.setEnabled(!look || look.atmosphere < 2);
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
 * The sky sphere: the galactic band and the faint unresolved stars, painted
 * into one texture that wraps the whole sky. Repainted on arriving in a system
 * (paint), with that system's nearby stars drawn in along the band.
 */
function buildSky(scene: B.Scene, sunDir: B.Vector3): { mesh: B.Mesh; paint(seed: string, near: NearStar[]): void } {
  const w = 4096, h = 2048;
  const tex = new B.DynamicTexture("skyTex", { width: w, height: h }, scene, true);
  const ctx = tex.getContext() as unknown as CanvasRenderingContext2D;
  // Where the band runs, across the texture: a gentle wave round the sky.
  const bandY = (x: number) => h * 0.5 + Math.sin((x / w) * Math.PI * 2) * h * 0.12;

  const paint = (seed: string, near: NearStar[]) => {
    ctx.fillStyle = "#000003";
    ctx.fillRect(0, 0, w, h);

    // The galactic band, the same from every system: it is the galaxy, not the system.
    const band = mulberry32(1910);
    for (let i = 0; i < 260; i++) {
      const x = band() * w;
      const y = bandY(x) + (band() - 0.5) * h * 0.16;
      const r = 60 + band() * 260;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      const hue = band() < 0.5 ? "70,90,160" : band() < 0.5 ? "150,70,140" : "60,130,150";
      g.addColorStop(0, `rgba(${hue},${0.035 + band() * 0.05})`);
      g.addColorStop(1, `rgba(${hue},0)`);
      ctx.fillStyle = g;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }

    // Unresolved stars as a faint dust, denser in the band; this system's own.
    const rnd = mulberry32(hashSeed(`${seed}:dust`));
    for (let i = 0; i < 30000; i++) {
      const x = rnd() * w;
      const y = rnd() < 0.6 ? bandY(x) + (rnd() + rnd() + rnd() - 1.5) * h * 0.1 : rnd() * h;
      ctx.fillStyle = `rgba(220,228,255,${0.05 + rnd() * 0.18})`;
      ctx.fillRect(x, y, 1, 1);
    }

    // The nearby systems from the map: along the band, by their direction and
    // their small height off the plane, bright for near or luminous ones.
    for (const n of near) {
      const x = ((n.lon / (Math.PI * 2)) + 0.5) * w;
      const y = bandY(x) - (n.lat / Math.PI) * h;
      const [r, g, b] = n.colour.map((c) => Math.round(c * 255));
      const halo = 4 + n.bright * 18;
      const glow = ctx.createRadialGradient(x, y, 0, x, y, halo);
      glow.addColorStop(0, `rgba(${r},${g},${b},${0.55 + n.bright * 0.45})`);
      glow.addColorStop(0.25, `rgba(${r},${g},${b},${0.15 + n.bright * 0.25})`);
      glow.addColorStop(1, `rgba(${r},${g},${b},0)`);
      ctx.fillStyle = glow;
      ctx.fillRect(x - halo, y - halo, halo * 2, halo * 2);
      ctx.fillStyle = `rgb(${Math.min(255, r + 40)},${Math.min(255, g + 40)},${Math.min(255, b + 40)})`;
      ctx.beginPath(); ctx.arc(x, y, 1 + n.bright * 1.6, 0, Math.PI * 2); ctx.fill();
    }
    tex.update();
  };
  paint("start", []);

  const sky = B.MeshBuilder.CreateSphere("sky", { diameter: 16000, segments: 32, sideOrientation: B.Mesh.BACKSIDE }, scene);
  const mat = new B.StandardMaterial("skyMat", scene);
  // StandardMaterial adds emissiveColor to the texture, so brighten with level instead.
  tex.level = 1.6;
  mat.emissiveTexture = tex;
  mat.emissiveColor = B.Color3.Black();
  mat.disableLighting = true;
  mat.backFaceCulling = false;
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
  return disc;
}

/**
 * The world sphere and an atmosphere rim. Hidden until a world is shown.
 * show() swaps in a new world; setNear() shrinks it with distance as the ship
 * moves away; setTime() turns it to the game clock.
 */
function buildPlanet(scene: B.Scene): {
  mesh: B.Mesh; show(look: WorldLook): void; setNear(share: number): void; setTime(hours: number): void;
  setAngle(radians: number): void;
} {
  const BASE = 2600;
  const planet = B.MeshBuilder.CreateSphere("planet", { diameter: BASE, segments: 96 }, scene);
  planet.position = new B.Vector3(2200, -120, 4300); // BODY_AT
  const pm = new B.PBRMaterial("planetMat", scene);
  // The sun is bright enough to light the bridge; a world's albedo under it
  // would burn out to white, so its direct light is turned down.
  pm.directIntensity = 0.32;
  pm.metallic = 0;
  pm.roughness = 0.75;
  pm.environmentIntensity = 0;
  planet.material = pm;
  planet.isPickable = false;
  planet.setEnabled(false);
  // Axial tilt, so the terminator crosses at an angle; the spin is about it.
  const axis = new B.TransformNode("planetAxis", scene);
  axis.position.copyFrom(planet.position);
  axis.rotation.z = 0.35;
  planet.parent = axis;
  planet.position.setAll(0);

  const atmo = B.MeshBuilder.CreateSphere("atmosphere", { diameter: BASE * 1.04, segments: 64 }, scene);
  atmo.parent = planet;
  const am = new B.StandardMaterial("atmoMat", scene);
  am.disableLighting = true;
  // A rim at the limb, nothing over the face: additive, and black adds nothing.
  am.emissiveColor = B.Color3.Black();
  am.emissiveFresnelParameters = new B.FresnelParameters();
  am.emissiveFresnelParameters.leftColor = new B.Color3(0.35, 0.6, 1.0);
  am.emissiveFresnelParameters.rightColor = B.Color3.Black();
  am.emissiveFresnelParameters.power = 4;
  am.alpha = 0.99; // forces the blended path so ALPHA_ADD applies
  am.alphaMode = B.Constants.ALPHA_ADD;
  // Never let the rim's depth fight the surface under it.
  am.disableDepthWrite = true;
  atmo.material = am;
  atmo.isPickable = false;

  let shown: WorldLook | null = null;
  let near = 1;
  const size = () => {
    if (!shown) return;
    planet.scaling.setAll(Math.min(LARGEST_WORLD, shown.scale * WORLD_GAIN) * near);
    // Too small to see is not drawn at all.
    planet.setEnabled(!shown.belt && shown.scale * near > 0.002);
  };
  return {
    mesh: planet,
    setAngle(theta) {
      axis.position.copyFrom(B.Vector3.TransformCoordinates(new B.Vector3(2200, -120, 4300), B.Matrix.RotationY(theta)));
    },
    show(look) {
      const old = shown;
      shown = look;
      pm.albedoTexture = look.surface;
      atmo.setEnabled(look.rim !== null);
      if (look.rim) am.emissiveFresnelParameters!.leftColor = look.rim;
      size();
      planet.setEnabled(!look.belt);
      if (old && old !== look) old.surface.dispose();
    },
    setNear(share) { near = share; size(); },
    setTime(hours) {
      // A whole turn per local day.
      if (shown) planet.rotation.y = ((hours / shown.rotationHours) % 1) * Math.PI * 2;
    },
  };
}

/**
 * The downport: a cluster of lights on the face of the world nearest the ship.
 * A highport keeps station over its downport, so from the highport the port
 * is always straight below; it is drawn there, on the world's surface.
 */
function buildDownport(scene: B.Scene, planet: B.Mesh): { setOn(on: boolean): void } {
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
  mergeFixed(dots, "downportLights").parent = group;
  group.setEnabled(false);
  let on = false;
  const cam = () => scene.activeCamera!.position;
  scene.onBeforeRenderObservable.add(() => {
    if (!on || !planet.isEnabled()) { group.setEnabled(false); return; }
    group.setEnabled(true);
    const centre = planet.getAbsolutePosition();
    const radius = planet.getBoundingInfo().boundingSphere.radiusWorld;
    const toCam = cam().subtract(centre).normalize();
    group.position.copyFrom(centre.add(toCam.scale(radius * 1.002)));
    group.lookAt(centre);
    // Scale the cluster with how big the world looks (but not with the worlds' enlargement:
    // a port is a small thing on a world, and its lights swelled into orbs).
    group.scaling.setAll(Math.max(0.2, radius / 1300 / WORLD_GAIN));
  });
  return { setOn(v) { on = v; } };
}

/**
 * On the ground at a starport: the ground stretching away in the world's
 * colours, a sky to match its air (none, thin, or a full blue dome), and the
 * port round the ship: pads, buildings and lights.
 */
function buildLanded(scene: B.Scene, sunDir: B.Vector3): { dome: B.Mesh; meshes: B.AbstractMesh[]; show(look: WorldLook | null): void } {
  const root = new B.TransformNode("landed", scene);
  const groundMat = new B.PBRMaterial("landedGround", scene);
  groundMat.metallic = 0;
  groundMat.roughness = 0.95;
  groundMat.environmentIntensity = 0.2;
  const ground = B.MeshBuilder.CreateGround("landedGroundMesh", { width: 16000, height: 16000, subdivisions: 2 }, scene);
  ground.position.y = -6;
  ground.material = groundMat;
  ground.parent = root;
  ground.isPickable = false;
  ground.receiveShadows = true;

  // The pad and the port's buildings, in front of the canopy.
  const concrete = new B.PBRMaterial("landedPad", scene);
  concrete.albedoColor = new B.Color3(0.32, 0.33, 0.35);
  concrete.metallic = 0;
  concrete.roughness = 0.85;
  const pad = B.MeshBuilder.CreateCylinder("landedPadMesh", { diameter: 160, height: 1, tessellation: 64 }, scene);
  pad.position.set(3, -5.6, 30);
  pad.material = concrete;
  pad.parent = root;
  const lamp = new B.StandardMaterial("landedLamp", scene);
  lamp.emissiveColor = new B.Color3(1, 0.75, 0.35);
  lamp.disableLighting = true;
  const padLights: B.Mesh[] = [];
  for (let i = 0; i < 32; i++) {
    const a = (i / 32) * Math.PI * 2;
    const l = B.MeshBuilder.CreateSphere("landedPadLight", { diameter: 0.8, segments: 6 }, scene);
    l.material = lamp;
    l.position.set(3 + Math.cos(a) * 78, -4.9, 30 + Math.sin(a) * 78);
    padLights.push(l);
  }
  // The pad's lights as one mesh, and below the buildings as one and their lit strips as one
  // (merge.ts): three meshes in place of sixty-four.
  mergeFixed(padLights, "landedPadLights").parent = root;
  const buildings: B.Mesh[] = [], strips: B.Mesh[] = [];
  const hull = new B.PBRMaterial("landedBuilding", scene);
  hull.albedoColor = new B.Color3(0.42, 0.44, 0.47);
  hull.metallic = 0.5;
  hull.roughness = 0.5;
  const windows = new B.StandardMaterial("landedWindows", scene);
  windows.emissiveColor = new B.Color3(0.9, 0.85, 0.65);
  windows.disableLighting = true;
  const rnd = (() => { let s = 31; return () => ((s = (s * 16807) % 2147483647) / 2147483647); })();
  for (let i = 0; i < 16; i++) {
    const side = i % 2 ? 1 : -1;
    const w = 20 + rnd() * 40, h = 10 + rnd() * 50, d = 20 + rnd() * 40;
    const b = B.MeshBuilder.CreateBox("landedBuildingMesh", { width: w, height: h, depth: d }, scene);
    b.position.set(3 + side * (140 + rnd() * 500), -6 + h / 2, 200 + rnd() * 900);
    b.material = hull;
    buildings.push(b);
    const strip = B.MeshBuilder.CreateBox("landedWindowStrip", { width: w * 1.01, height: 1.2, depth: d * 1.01 }, scene);
    strip.position.copyFrom(b.position);
    strip.position.y = -6 + h * (0.4 + rnd() * 0.4);
    strip.material = windows;
    strips.push(strip);
  }
  mergeFixed(buildings, "landedBuildings").parent = root;
  mergeFixed(strips, "landedWindowStrips").parent = root;

  // The sky: a dome over everything outside, blue for good air, thin and dark for thin air.
  const dome = B.MeshBuilder.CreateSphere("landedSky", { diameter: 15000, segments: 32, sideOrientation: B.Mesh.BACKSIDE }, scene);
  const skyTex = new B.DynamicTexture("landedSkyTex", { width: 16, height: 256 }, scene, false);
  const skyMat = new B.StandardMaterial("landedSkyMat", scene);
  skyMat.emissiveTexture = skyTex;
  skyMat.emissiveColor = B.Color3.Black();
  skyMat.disableLighting = true;
  skyMat.backFaceCulling = false;
  skyMat.opacityTexture = skyTex;
  skyTex.hasAlpha = true;
  skyTex.update(); // drawn once now, so the scene can count it ready
  dome.material = skyMat;
  dome.parent = root;
  dome.infiniteDistance = true;
  dome.isPickable = false;
  dome.applyFog = false;
  void sunDir;

  root.setEnabled(false);
  return {
    dome,
    meshes: root.getChildMeshes(),
    show(look) {
      root.setEnabled(look !== null);
      if (!look) return;
      groundMat.albedoColor = look.ground;
      // Sky by atmosphere code: 0-1 none, 2-3 very thin, 4-5 thin, 6-9 standard to dense, A+ exotic.
      const a = look.atmosphere;
      const ctx = skyTex.getContext() as unknown as CanvasRenderingContext2D;
      const g = ctx.createLinearGradient(0, 0, 0, 256);
      const [zen, hor, alpha] =
        a <= 1 ? ["0,0,0", "0,0,0", 0]
        : a <= 3 ? ["20,30,60", "90,110,150", 0.55]
        : a <= 5 ? ["40,80,150", "150,180,215", 0.8]
        : a <= 9 ? ["46,100,190", "160,192,228", 1]
        : ["140,110,60", "210,180,120", 1];
      ctx.clearRect(0, 0, 16, 256);
      g.addColorStop(0, `rgba(${zen},${alpha})`);
      g.addColorStop(0.5, `rgba(${hor},${alpha})`);
      g.addColorStop(1, `rgba(${hor},${alpha})`);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 16, 256);
      skyTex.update();
      skyTex.level = 0.75;
      dome.setEnabled(alpha > 0);
    },
  };
}
