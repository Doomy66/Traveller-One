import * as B from "@babylonjs/core";
import { Figures } from "../shared/figure";
import { lookOf, personKey, type Person } from "../shared/looks";

/**
 * Head-and-shoulders portraits of the crew, for the Ship's office: each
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
  cam.fov = 0.42;
  cam.minZ = 0.05;
  stage = { engine, scene, cam, figures: new Figures(scene) };
  return stage;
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
    s.scene.render();
    // The figure faces +z: the camera in front of the face, a touch above, looking at the chin and eyes.
    // At eye level, a little to one side, looking at the face just below the eyes.
    const eyes = fig.meshes.find((m) => m.name === "Eyes")!;
    eyes.refreshBoundingInfo({ applySkeleton: true });
    const eye = eyes.getBoundingInfo().boundingBox.centerWorld.clone();
    const aim = eye.add(new B.Vector3(0, -0.06, 0.02));
    s.cam.position = eye.add(new B.Vector3(0.14, -0.03, 0.95));
    s.cam.setTarget(aim);
    await s.scene.whenReadyAsync();
    s.scene.render();
    const url = (s.engine.getRenderingCanvas() as HTMLCanvasElement).toDataURL("image/jpeg", 0.9);
    fig.dispose();
    return url;
  });
  queue = job.catch(() => undefined);
  done.set(key, job);
  return job;
}
