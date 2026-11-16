import * as B from "@babylonjs/core";
import { starColour, type WorldLook } from "./world";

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
  /** In orbit the world fills the view; from the jump point it is small and far off. */
  setPlace(far: boolean): void;
  /** Turn the world to the game clock, in hours since the epoch. */
  setTime(hours: number): void;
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
  const sky = buildSky(scene, sunDir);
  const stars = await buildStars(scene);
  const sun = new B.DirectionalLight("sun", sunDir, scene);
  sun.intensity = 4.2;
  sun.diffuse = new B.Color3(1.0, 0.95, 0.86);
  sun.specular = sun.diffuse;
  sun.position = sunDir.scale(-30).add(new B.Vector3(3.2, 1, 1.6));

  const sunDisc = buildSunDisc(scene, sunDir);
  const world = buildPlanet(scene);
  const setWorld = (look: WorldLook) => {
    world.show(look);
    // The sunlight takes the colour of this system's star.
    const c = starColour(look.primary);
    sun.diffuse = c;
    sun.specular = c;
  };
  return {
    sun, sky, planet: world.mesh, excludeFromGlow: [sky, sunDisc, ...stars], setWorld,
    setPlace: world.setPlace, setTime: world.setTime,
  };
}

/** Sharp point stars in three magnitudes; the brightest are bright enough to bloom. */
async function buildStars(scene: B.Scene): Promise<B.Mesh[]> {
  const rnd = mulberry32(2024);
  const layers = [
    { count: 6000, size: 1.5, lo: 0.25, hi: 1.0 },
    { count: 500, size: 2.5, lo: 0.9, hi: 2.2 },
    { count: 50, size: 3.5, lo: 2.0, hi: 4.0 },
  ];
  const meshes: B.Mesh[] = [];
  for (const l of layers) {
    const pcs = new B.PointsCloudSystem(`stars${l.size}`, l.size, scene);
    pcs.addPoints(l.count, (p: B.CloudPoint) => {
      const u = rnd() * 2 - 1, th = rnd() * Math.PI * 2, r = Math.sqrt(1 - u * u);
      p.position = new B.Vector3(r * Math.cos(th), u, r * Math.sin(th)).scaleInPlace(7000);
      const b = l.lo + Math.pow(rnd(), 3) * (l.hi - l.lo);
      const t = rnd();
      const [cr, cg, cb] = t < 0.15 ? [1, 0.8, 0.62] : t < 0.3 ? [0.72, 0.82, 1] : [0.96, 0.97, 1];
      p.color = new B.Color4(cr * b, cg * b, cb * b, 1);
    });
    const mesh = await pcs.buildMeshAsync();
    mesh.infiniteDistance = true;
    mesh.isPickable = false;
    const mat = mesh.material as B.StandardMaterial;
    mat.disableLighting = true;
    mat.emissiveColor = B.Color3.White();
    meshes.push(mesh);
  }
  return meshes;
}

function buildSky(scene: B.Scene, sunDir: B.Vector3): B.Mesh {
  const w = 4096, h = 2048;
  const tex = new B.DynamicTexture("skyTex", { width: w, height: h }, scene, true);
  const ctx = tex.getContext() as unknown as CanvasRenderingContext2D;
  const rnd = mulberry32(1910);

  ctx.fillStyle = "#000003";
  ctx.fillRect(0, 0, w, h);

  // A faint galactic band with some colour in it.
  for (let i = 0; i < 260; i++) {
    const x = rnd() * w;
    const y = h * 0.5 + Math.sin((x / w) * Math.PI * 2) * h * 0.12 + (rnd() - 0.5) * h * 0.16;
    const r = 60 + rnd() * 260;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    const hue = rnd() < 0.5 ? "70,90,160" : rnd() < 0.5 ? "150,70,140" : "60,130,150";
    g.addColorStop(0, `rgba(${hue},${0.035 + rnd() * 0.05})`);
    g.addColorStop(1, `rgba(${hue},0)`);
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }

  // Unresolved background stars as a faint dust, denser near the band. The
  // stars you can pick out are points (buildStars), which stay sharp.
  for (let i = 0; i < 30000; i++) {
    const x = rnd() * w;
    const band = h * 0.5 + Math.sin((x / w) * Math.PI * 2) * h * 0.12;
    const y = rnd() < 0.6 ? band + (rnd() + rnd() + rnd() - 1.5) * h * 0.1 : rnd() * h;
    ctx.fillStyle = `rgba(220,228,255,${0.05 + rnd() * 0.18})`;
    ctx.fillRect(x, y, 1, 1);
  }
  tex.update();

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
  return sky;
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
 * show() swaps in a new world; setPlace() moves it far off when the ship is
 * out at the jump point; setTime() turns it to the game clock.
 */
function buildPlanet(scene: B.Scene): {
  mesh: B.Mesh; show(look: WorldLook): void; setPlace(far: boolean): void; setTime(hours: number): void;
} {
  const BASE = 2600;
  const planet = B.MeshBuilder.CreateSphere("planet", { diameter: BASE, segments: 96 }, scene);
  planet.position = new B.Vector3(2200, -380, 4300);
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
  let far = false;
  const size = () => { if (shown) planet.scaling.setAll(shown.scale * (far ? 0.08 : 1)); };
  return {
    mesh: planet,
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
    setPlace(isFar) { far = isFar; size(); },
    setTime(hours) {
      // A whole turn per local day.
      if (shown) planet.rotation.y = ((hours / shown.rotationHours) % 1) * Math.PI * 2;
    },
  };
}
