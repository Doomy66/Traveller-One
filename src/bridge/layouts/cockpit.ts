import * as B from "@babylonjs/core";
import { Kit } from "../kit";
import type { BridgeLayout, Shell } from "../layout";

/**
 * The cockpit, for ships under 200 tons: a cramped, workaday flight deck two
 * kit tiles square (about 5.2 m), its front wrapped in the kit's braced window
 * walls, under a low ceiling of the aft floor's metal panels that sits straight on the walls (1.95 m). Two seats up front with the view, Piloting to port and Astrogation
 * to starboard; behind them four more facing each other across a narrow aisle,
 * Comms and Engineering to port, Gunnery and the Ship's office to starboard.
 * The captain's jump seat is at the back, between them.
 *
 * Kit tiles are scaled to 2.6 m. The room runs from x 0.6 to 5.8 and z -1.8 to 3.4.
 */
const SCALE = 0.65;
/** The ceiling's height in kit units: the top of the walls, with no band of upper windows above them. */
const CEILING = 3.0;
/** Where kit tile (0, 0)'s centre lands, world. */
const ORIGIN = new B.Vector3(1.9, 0, -0.5);

const PIECES = [
  "Platform_DarkPlates", "Platform_Metal2",
  "WallAstra_Corner_Square_Inner", "WallWindow_Corner_Square_Inner",
  "Prop_Light_Small", "Prop_Cable_3", "Prop_Crate3", "Prop_Vent_Small",
];

/** Rotation that puts an inner corner (authored covering the E and S edges) on each pair. */
const CORNER_ROT = { ES: 0, SW: Math.PI / 2, WN: Math.PI, NE: -Math.PI / 2 } as const;

function rotate(x: number, z: number, a: number): [number, number] {
  const c = Math.cos(a), s = Math.sin(a);
  return [x * c + z * s, -x * s + z * c];
}

async function build(scene: B.Scene): Promise<Shell> {
  const root = new B.TransformNode("cockpit", scene);
  root.position.copyFrom(ORIGIN);
  root.scaling.setAll(SCALE);
  const kit = new Kit(scene, root);
  await kit.load(PIECES);
  weather(scene);

  // The ceiling is the aft floor's metal panels, turned over, from end to end: copies, not
  // instances, so the lamps can treat them apart.
  const ceiling: B.AbstractMesh[] = [];
  for (let i = 0; i < 2; i++) {
    for (let j = 0; j < 2; j++) {
      kit.place(j === 0 ? "Platform_Metal2" : "Platform_DarkPlates", 4 * i, 4 * j);
      ceiling.push(...kit.place("Platform_Metal2", 4 * i, 4 * j, 0, CEILING, { flip: true, clone: true }).getChildMeshes());
    }
  }
  const corner = (name: string, i: number, j: number, pair: keyof typeof CORNER_ROT) => {
    const a = CORNER_ROT[pair];
    const [ox, oz] = rotate(-2, 2, a);
    kit.place(name, 4 * i + ox, 4 * j + oz, a);
  };
  // Plain walls aft, braced windows wrapping round the front.
  corner("WallAstra_Corner_Square_Inner", 0, 0, "SW");
  corner("WallAstra_Corner_Square_Inner", 1, 0, "ES");
  corner("WallWindow_Corner_Square_Inner", 0, 1, "WN");
  corner("WallWindow_Corner_Square_Inner", 1, 1, "NE");

  // Lights in the ceiling; clutter on the deck.
  kit.place("Prop_Light_Small", 2.4, 0.2, Math.PI / 2, CEILING - 0.02);
  kit.place("Prop_Light_Small", 2.4, 4.6, Math.PI / 2, CEILING - 0.02);
  kit.place("Prop_Cable_3", -0.9, 0.5, 0, 0.01);
  kit.place("Prop_Crate3", 5.0, -1.2, 0.3, 0.5, { clone: true });
  kit.place("Prop_Vent_Small", 2.0, -1.4, 0, 0.005);

  const glass = kit.meshes.filter((m) => (m.material?.metadata as { glass?: boolean } | undefined)?.glass);
  return { casters: kit.meshes, glass, ceiling };
}

/** Years of use: darken and yellow the kit's panels, rough up their sheen, and turn the light strips amber. */
function weather(scene: B.Scene): void {
  for (const m of scene.materials) {
    if (!(m instanceof B.PBRMaterial) || (m.metadata as { glass?: boolean } | null)?.glass) continue;
    if (!/^(MI_|M_)/.test(m.name)) continue;
    m.albedoColor = new B.Color3(0.6, 0.55, 0.46);
    m.roughness = Math.min(1, (m.roughness ?? 1) * 1.2);
    if (m.emissiveTexture) {
      m.emissiveColor = new B.Color3(1.0, 0.62, 0.3);
      m.emissiveIntensity = 1.3;
    }
  }
}

export const COCKPIT: BridgeLayout = {
  id: "cockpit",
  build,
  eye: [3.2, 1.25, -0.95],
  view: { pitch: 0.1, fov: 1.25, minFov: 0.55, maxFov: 1.5, maxYaw: 2.1 },
  lamps: [
    // The two overhead hang just under the ceiling and would glare on it. It has their twins
    // instead, as far below it as they are above the floor, so it is lit as the floor is.
    { at: [3.2, 1.75, 0.3], colour: "#ffdcb0", intensity: 3.2, range: 7, offCeiling: true },
    { at: [3.2, 1.75, 2.4], colour: "#cfdcff", intensity: 2.2, range: 6, offCeiling: true },
    { at: [3.2, 0.2, 0.3], colour: "#ffdcb0", intensity: 3.2, range: 7, onlyCeiling: true },
    { at: [3.2, 0.2, 2.4], colour: "#cfdcff", intensity: 2.2, range: 6, onlyCeiling: true },
    { at: [1.1, 1.5, 0.4], colour: "#ff9a62", intensity: 0.9, range: 4 },
    { at: [5.3, 1.5, 0.4], colour: "#ff9a62", intensity: 0.9, range: 4 },
  ],
  jumpLight: [3.2, 2.2, 4.8],
  shadowHalf: 6,
  consoles: [
    // Up front, facing the window; their bars on the inner ends, seen down the aisle.
    { id: "piloting", x: 2.48, z: 2.55, faceX: 0, faceZ: -1, width: 1.3, ledSide: 1 },
    { id: "astrogation", x: 3.92, z: 2.55, faceX: 0, faceZ: -1, width: 1.3, ledSide: -1 },
    // Behind, facing across the aisle: their backs to it, with the bars up the
    // backs' forward ends and the stations' badges beside them.
    { id: "comms", x: 2.12, z: 0.85, faceX: -1, faceZ: 0, width: 0.95, ledSide: -1, led: "back" },
    { id: "engineering", x: 2.12, z: -0.2, faceX: -1, faceZ: 0, width: 0.95, ledSide: -1, led: "back" },
    { id: "gunnery", x: 4.28, z: 0.85, faceX: 1, faceZ: 0, width: 0.95, ledSide: 1, led: "back" },
    { id: "office", x: 4.28, z: -0.2, faceX: 1, faceZ: 0, width: 0.95, ledSide: 1, led: "back" },
  ],
  captain: { x: 3.2, y: 0, z: -1.1 },
  finish: {
    body: [0.16, 0.15, 0.13], bodyMetal: 0.45, bodyRough: 0.7,
    trim: [0.33, 0.3, 0.25],
    pad: [0.09, 0.075, 0.055], padRough: 0.85,
    screen: 1.3,
    grime: true,
  },
  exposure: 1.05,
};
