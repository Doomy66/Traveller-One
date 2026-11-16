import * as B from "@babylonjs/core";

/**
 * Everything outside the windows: stars, a nebula haze, the sun and a planet.
 * All of it is drawn by code. In the game the planet would come from PlanetHex
 * and the sky from the real star positions.
 */
export interface Space {
  sun: B.DirectionalLight;
  sky: B.Mesh;
  planet: B.Mesh;
  excludeFromGlow: B.Mesh[];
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
  const sunDir = new B.Vector3(-0.55, -0.42, -0.72).normalize();
  const sky = buildSky(scene, sunDir);
  const stars = await buildStars(scene);
  const sun = new B.DirectionalLight("sun", sunDir, scene);
  sun.intensity = 4.2;
  sun.diffuse = new B.Color3(1.0, 0.95, 0.86);
  sun.specular = sun.diffuse;
  sun.position = sunDir.scale(-30).add(new B.Vector3(3.2, 1, 1.6));

  const sunDisc = buildSunDisc(scene, sunDir);
  const planet = buildPlanet(scene);
  return { sun, sky, planet, excludeFromGlow: [sky, sunDisc, ...stars] };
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

/** A placeholder world: value-noise continents, oceans, ice and cloud. */
function buildPlanet(scene: B.Scene): B.Mesh {
  const w = 1024, h = 512;
  const surface = new B.DynamicTexture("planetTex", { width: w, height: h }, scene, true);
  const clouds = new B.DynamicTexture("cloudTex", { width: w, height: h }, scene, true);
  const sctx = surface.getContext() as unknown as CanvasRenderingContext2D;
  const cctx = clouds.getContext() as unknown as CanvasRenderingContext2D;
  const simg = sctx.createImageData(w, h);
  const cimg = cctx.createImageData(w, h);
  const noise = makeNoise3(77);

  for (let y = 0; y < h; y++) {
    const lat = (y / h - 0.5) * Math.PI;
    const cl = Math.cos(lat), sl = Math.sin(lat);
    for (let x = 0; x < w; x++) {
      const lon = (x / w) * Math.PI * 2;
      const px = cl * Math.cos(lon), py = sl, pz = cl * Math.sin(lon);
      const e = fbm(noise, px * 1.6, py * 1.6, pz * 1.6, 5);
      const c = fbm(noise, px * 3 + 9, py * 5 + 9, pz * 3 + 9, 4);
      const ice = Math.abs(sl) > 0.82 + e * 0.15;
      let r: number, g: number, b: number;
      if (ice) [r, g, b] = [225, 232, 240];
      else if (e < 0.02) {
        const d = Math.min(1, -e * 3);
        [r, g, b] = [8 + 14 * (1 - d), 34 + 40 * (1 - d), 70 + 60 * (1 - d)];
      } else {
        const dry = Math.max(0, Math.min(1, 1 - Math.abs(sl) * 2.2 + e));
        const hi = Math.min(1, e * 2.4);
        [r, g, b] = [52 + 110 * dry + 70 * hi, 76 + 40 * dry + 60 * hi, 40 + 30 * dry + 70 * hi];
      }
      const i = (y * w + x) * 4;
      simg.data[i] = r; simg.data[i + 1] = g; simg.data[i + 2] = b; simg.data[i + 3] = 255;
      const cv = Math.max(0, Math.min(1, (c - 0.1) * 2.6));
      cimg.data[i] = 255; cimg.data[i + 1] = 255; cimg.data[i + 2] = 255; cimg.data[i + 3] = cv * 235;
    }
  }
  sctx.putImageData(simg, 0, 0);
  cctx.putImageData(cimg, 0, 0);
  surface.update();
  clouds.hasAlpha = true;
  clouds.update();

  const planet = B.MeshBuilder.CreateSphere("planet", { diameter: 2600, segments: 96 }, scene);
  planet.position = new B.Vector3(-2300, -900, 3900);
  const pm = new B.PBRMaterial("planetMat", scene);
  pm.albedoTexture = surface;
  pm.metallic = 0;
  pm.roughness = 0.75;
  pm.environmentIntensity = 0;
  planet.material = pm;
  planet.isPickable = false;
  planet.rotation.z = 0.35;

  const cloudShell = B.MeshBuilder.CreateSphere("clouds", { diameter: 2626, segments: 96 }, scene);
  cloudShell.parent = planet;
  const cm = new B.PBRMaterial("cloudMat", scene);
  cm.albedoTexture = clouds;
  cm.useAlphaFromAlbedoTexture = true;
  cm.transparencyMode = B.PBRMaterial.PBRMATERIAL_ALPHABLEND;
  cm.metallic = 0;
  cm.roughness = 1;
  cm.environmentIntensity = 0;
  cloudShell.material = cm;
  cloudShell.isPickable = false;

  const atmo = B.MeshBuilder.CreateSphere("atmosphere", { diameter: 2700, segments: 64 }, scene);
  atmo.parent = planet;
  const am = new B.StandardMaterial("atmoMat", scene);
  am.disableLighting = true;
  // A rim of blue at the limb, nothing over the face: additive, black adds nothing.
  am.emissiveColor = B.Color3.Black();
  am.emissiveFresnelParameters = new B.FresnelParameters();
  am.emissiveFresnelParameters.leftColor = new B.Color3(0.35, 0.6, 1.0);
  am.emissiveFresnelParameters.rightColor = B.Color3.Black();
  am.emissiveFresnelParameters.power = 4;
  am.alpha = 0.99; // forces the blended path so ALPHA_ADD applies
  am.alphaMode = B.Constants.ALPHA_ADD;
  atmo.material = am;
  atmo.isPickable = false;

  scene.onBeforeRenderObservable.add(() => {
    const dt = scene.getEngine().getDeltaTime() / 1000;
    planet.rotation.y += dt * 0.004;
    cloudShell.rotation.y += dt * 0.0015;
  });
  return planet;
}

type Noise3 = (x: number, y: number, z: number) => number;

/** Seeded 3D value noise, so the texture has no seam at the date line. */
function makeNoise3(seed: number): Noise3 {
  const rnd = mulberry32(seed);
  const perm = new Uint8Array(512);
  const vals = new Float32Array(256);
  for (let i = 0; i < 256; i++) { perm[i] = i; vals[i] = rnd() * 2 - 1; }
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [perm[i], perm[j]] = [perm[j]!, perm[i]!];
  }
  for (let i = 0; i < 256; i++) perm[i + 256] = perm[i]!;
  const v = (x: number, y: number, z: number) => vals[perm[(x & 255) + perm[(y & 255) + perm[z & 255]!]!]!]!;
  const s = (t: number) => t * t * (3 - 2 * t);
  return (x, y, z) => {
    const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
    const xf = s(x - xi), yf = s(y - yi), zf = s(z - zi);
    const l = (a: number, b: number, t: number) => a + (b - a) * t;
    return l(
      l(l(v(xi, yi, zi), v(xi + 1, yi, zi), xf), l(v(xi, yi + 1, zi), v(xi + 1, yi + 1, zi), xf), yf),
      l(l(v(xi, yi, zi + 1), v(xi + 1, yi, zi + 1), xf), l(v(xi, yi + 1, zi + 1), v(xi + 1, yi + 1, zi + 1), xf), yf),
      zf,
    );
  };
}

function fbm(n: Noise3, x: number, y: number, z: number, octaves: number): number {
  let sum = 0, amp = 0.5, f = 1;
  for (let o = 0; o < octaves; o++) {
    sum += n(x * f, y * f, z * f) * amp;
    f *= 2.03;
    amp *= 0.5;
  }
  return sum;
}
