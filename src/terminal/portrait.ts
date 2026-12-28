import * as B from "@babylonjs/core";
import { Figures, type Figure } from "../ui/figure";
import { lookOf, personKey, type Person } from "../shared/looks";

/**
 * Head-and-shoulders portraits of the crew, for Admin: each
 * person's figure (the same look as in their bridge chair) rendered once in a
 * small offscreen scene, kept as an image for the session. One at a time,
 * and the figure is freed after its picture is taken.
 */

const W = 240, H = 300;
/** The offscreen scene, for checking while developing. */
export function portraitStage() { return stage; }
let stage: { engine: B.Engine; scene: B.Scene; cam: B.FreeCamera; figures: Figures } | null = null;
const done = new Map<string, Promise<string>>();
let queue: Promise<unknown> = Promise.resolve();

function setUp() {
  const canvas = document.createElement("canvas");
  canvas.width = W; canvas.height = H;
  const engine = new B.Engine(canvas, true, { preserveDrawingBuffer: true, alpha: false }, false);
  const scene = new B.Scene(engine);
  scene.clearColor = new B.Color4(0.05, 0.07, 0.1, 1);
  scene.imageProcessingConfiguration.toneMappingEnabled = true;
  scene.imageProcessingConfiguration.exposure = 1.2;
  // A key light from the front left, a fill from the right, a little from above.
  const key = new B.DirectionalLight("key", new B.Vector3(0.5, -0.4, -1), scene);
  key.intensity = 2.4;
  const fill = new B.DirectionalLight("fill", new B.Vector3(-0.8, -0.1, -0.6), scene);
  fill.intensity = 0.9;
  fill.diffuse = new B.Color3(0.7, 0.8, 1);
  const sky = new B.HemisphericLight("sky", new B.Vector3(0, 1, 0), scene);
  sky.intensity = 0.5;
  sky.groundColor = new B.Color3(0.15, 0.15, 0.2);
  const cam = new B.FreeCamera("cam", new B.Vector3(0, 1.4, 1), scene);
  // Wide enough for the faces to sit at their heights (portraitOf) and all still fit.
  cam.fov = 0.5;
  cam.minZ = 0.05;
  stage = { engine, scene, cam, figures: new Figures(scene) };
  return stage;
}

/**
 * Turn the face to the camera (in front, a touch to the side: portraitOf): half the turn at the neck, the rest at the
 * head. The head bone's own Z is the way the face looks; each bone is turned in its parent's frame, so the figure's
 * mirrored and scaled root doesn't matter.
 */
function lookAtCamera(fig: Figure): void {
  const toCamera = new B.Vector3(0.14, 0.03, 1).normalize();
  const turn = (bone: B.TransformNode | undefined, share: number) => {
    const head = fig.bones.get("Head"), parent = bone?.parent as B.TransformNode | null;
    if (!bone?.rotationQuaternion || !head || !parent) return;
    for (const n of [fig.root, ...fig.root.getDescendants(false)]) (n as B.TransformNode).computeWorldMatrix?.(true);
    const into = parent.getWorldMatrix().clone().invert();
    const face = B.Vector3.TransformNormal(head.getDirection(B.Axis.Z), into).normalize();
    const want = B.Vector3.TransformNormal(toCamera, into).normalize();
    const full = new B.Quaternion();
    B.Quaternion.FromUnitVectorsToRef(face, want, full);
    const part = B.Quaternion.Slerp(B.Quaternion.Identity(), full, share);
    bone.rotationQuaternion = part.multiply(bone.rotationQuaternion);
  };
  turn(fig.bones.get("neck_01"), 0.5);
  turn(fig.bones.get("Head"), 1);
  for (const n of [fig.root, ...fig.root.getDescendants(false)]) (n as B.TransformNode).computeWorldMatrix?.(true);
}

/**
 * What the canvas shows, as an image URL. Asked for and waited for, not read straight off the canvas: that stops the
 * window until the graphics card has caught up, a second or more for each of a crew's first pictures.
 */
async function picture(engine: B.Engine): Promise<string> {
  const gl = engine._gl, raw = new Uint8Array(W * H * 4), c = document.createElement("canvas"), x = c.getContext("2d", { willReadFrequently: true })!;
  await engine._readPixelsAsync(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, raw);
  c.width = W; c.height = H;
  // Read from the bottom row up.
  const out = x.createImageData(W, H);
  for (let y = 0; y < H; y++) out.data.set(raw.subarray(y * W * 4, (y + 1) * W * 4), (H - 1 - y) * W * 4);
  x.putImageData(out, 0, 0);
  return c.toDataURL("image/jpeg", 0.9);
}

/** A crew member's portrait, as an image URL (rendered the first time it is asked for). */
export function portraitOf(p: Person): Promise<string> {
  const key = `${personKey(p)}|${p.post}`;
  const held = done.get(key);
  if (held) return held;
  const job = queue.then(async () => {
    const s = stage ?? setUp();
    const fig = await s.figures.build(lookOf(p), "portrait", "Sitting_Talking_Loop", 0);
    fig.pose.pause();
    // The talking pose looks down at whoever they're talking to: the face turned up to the camera instead.
    lookAtCamera(fig);
    s.scene.render();
    // The figure faces +z: the camera in front of the face, a little to one side, about level with the eyes.
    // Every portrait is framed on the same height, someone of the model's own height (looks.ts shapeOf), not on each
    // face: the tall sit higher in the frame and the short lower, so the crew's heights show side by side. Most of
    // the difference shows (SHOW), and the frame is wide enough that the tallest Aslan and the shortest still fit.
    const eyes = fig.meshes.find((m) => m.name === "Eyes")!;
    eyes.refreshBoundingInfo({ applySkeleton: true });
    const eye = eyes.getBoundingInfo().boundingBox.centerWorld.clone();
    // The figure is scaled from its root, at the origin: where the eyes would be at the model's own height.
    const tall = lookOf(p).shape?.height ?? 1, ref = eye.y / tall;
    const SHOW = 0.7;
    let centre = ref + 0.02 + (eye.y - ref) * (1 - SHOW);
    // The whole head in the frame, whatever: the top of the hair, or of an Aslan's mane (bigger than a human head),
    // with a little room above. Raised just enough for it, so the tallest still sit higher than the rest.
    let top = -Infinity;
    for (const m of fig.meshes) {
      if (!m.isEnabled()) continue;
      m.computeWorldMatrix(true);
      if (m.skeleton) m.refreshBoundingInfo({ applySkeleton: true });
      top = Math.max(top, m.getBoundingInfo().boundingBox.maximumWorld.y);
    }
    const half = Math.tan(s.cam.fov / 2) * 1.0;
    if (Number.isFinite(top) && top + 0.025 > centre + half) centre = top + 0.025 - half;
    s.cam.position = new B.Vector3(eye.x + 0.14, centre + 0.03, eye.z + 1.0);
    s.cam.setTarget(new B.Vector3(eye.x, centre, eye.z + 0.02));
    await s.scene.whenReadyAsync();
    s.scene.render();
    const url = await picture(s.engine);
    fig.dispose();
    return url;
  });
  queue = job.catch(() => undefined);
  done.set(key, job);
  return job;
}
