import * as B from "@babylonjs/core";
import { giantPlate } from "../ui/giantplate";

/**
 * The gas giant a moon goes round, in the moon's sky (the user's, 28 December 2026: Regina is one): a flat disc far off, as wide as
 * the giant looks from there, painted from its own bands and lit from where the sun is, so it has the phase it should.
 * Where in the sky it hangs is a house rule on looks. A moon keeps one face to its giant, so from the ground it never moves.
 */
export interface GiantSeen { name: string; large: boolean; /** How wide it looks, radians. */ across: number }

const SIZE = 384, PLATE_W = 512, PLATE_H = 256;
/** Painted again once the sun has moved this far round it (the cosine of about 3 degrees). */
const TURNED = Math.cos(0.05);

export function buildGiantSky(scene: B.Scene) {
  const mesh = B.MeshBuilder.CreatePlane("giantSky", { size: 1 }, scene), tex = new B.DynamicTexture("giantSkyTex", SIZE, scene, true), mat = new B.StandardMaterial("giantSkyMat", scene);
  tex.hasAlpha = true;
  // Blank to begin with: a texture never drawn is never ready, and the bridge waits for all of them before it opens.
  tex.update();
  mat.emissiveTexture = tex; mat.opacityTexture = tex;
  mat.emissiveColor = B.Color3.Black(); mat.diffuseColor = B.Color3.Black(); mat.disableLighting = true; mat.backFaceCulling = false; mat.fogEnabled = false;
  mesh.material = mat; mesh.isPickable = false; mesh.applyFog = false; mesh.alphaIndex = -1;
  mesh.setEnabled(false);
  let seen: GiantSeen | null = null, plate: Uint8ClampedArray | null = null, litFrom: B.Vector3 | null = null;

  /** The disc, lit from `sun` (towards it, in the disc's own frame: x right, y up, z towards the eye). */
  const paint = (sun: B.Vector3) => {
    const ctx = tex.getContext() as unknown as CanvasRenderingContext2D, img = ctx.createImageData(SIZE, SIZE), r = SIZE / 2 - 1;
    for (let j = 0; j < SIZE; j++) for (let i = 0; i < SIZE; i++) {
      const x = (i + 0.5 - SIZE / 2) / r, y = -(j + 0.5 - SIZE / 2) / r, d2 = x * x + y * y;
      if (d2 >= 1.02) continue;
      const z = Math.sqrt(Math.max(0, 1 - d2)), lon = Math.atan2(x, z) / (2 * Math.PI) + 0.5, lat = Math.acos(Math.max(-1, Math.min(1, y))) / Math.PI;
      const from = (Math.min(PLATE_H - 1, Math.floor(lat * PLATE_H)) * PLATE_W + (Math.floor(lon * PLATE_W) % PLATE_W)) * 4, to = (j * SIZE + i) * 4;
      // Light falling off to the edge of the day, a little past it for its air, and the night side all but black.
      const lit = Math.max(0, (x * sun.x + y * sun.y + z * sun.z + 0.06) / 1.06), light = 0.015 + 1.15 * Math.pow(lit, 0.8) * (0.55 + 0.45 * z);
      for (let k = 0; k < 3; k++) img.data[to + k] = Math.min(255, plate![from + k]! * light);
      img.data[to + 3] = 255 * Math.max(0, Math.min(1, (1 - Math.sqrt(d2)) * r + 0.5));
    }
    ctx.putImageData(img, 0, 0);
    tex.update();
  };

  return {
    mesh,
    /** The giant to show, or null for none. */
    show(g: GiantSeen | null): void {
      if (g?.name === seen?.name && g?.across === seen?.across) return;
      if (g && g.name !== seen?.name) { plate = giantPlate(g.name, g.large, PLATE_W, PLATE_H); litFrom = null; }
      seen = g;
    },
    /**
     * Hung in direction `dir` from the eye, `far` metres off, lit from `toSun`. `air`: seen from the ground through air, which is
     * drawn over everything in the sky, so its light is added to the sky's after it (its night side is sky, as our Moon's is by day); `strength`, 0 to 1.
     */
    hang(dir: B.Vector3, far: number, toSun: B.Vector3, air: boolean, strength: number): void {
      mesh.setEnabled(!!seen);
      if (!seen) return;
      mat.alphaMode = air ? B.Constants.ALPHA_ADD : B.Constants.ALPHA_COMBINE;
      mesh.alphaIndex = air ? Infinity : -1;
      mesh.position.copyFrom(dir.scale(far));
      mesh.scaling.setAll(2 * far * Math.tan(seen.across / 2));
      mesh.lookAt(mesh.position.scale(2));
      mat.alpha = strength;
      const right = B.Vector3.Cross(B.Axis.Y, dir).normalize(), up = B.Vector3.Cross(dir, right);
      const sun = new B.Vector3(B.Vector3.Dot(toSun, right), B.Vector3.Dot(toSun, up), -B.Vector3.Dot(toSun, dir));
      if (!litFrom || B.Vector3.Dot(litFrom, sun) < TURNED) { litFrom = sun; paint(sun); }
    },
    hide(): void { mesh.setEnabled(false); },
  };
}
