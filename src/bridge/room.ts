import * as B from "@babylonjs/core";
import { Kit } from "./kit";

/**
 * The bridge shell, three tiles wide and two deep, built from the kit.
 * Kit tiles are 4 units; the root scales them to 3.2 m so the room is
 * 9.6 m x 6.4 m: a small-ship flight deck. The back half has the kit's walls
 * and a 2.4 m ceiling; the front half is the glass canopy (canopy.ts).
 *
 * Tile (i, j) is centred on (4i, 4j). Front is +z (the windows), left is -x.
 */
export const KIT_SCALE = 0.8;

export const KIT_PIECES = [
  "Platform_DarkPlates", "Platform_CenterPlate", "Platform_Simple2", "Platform_Squares",
  "WallAstra_Straight_Divided", "WallAstra_Corner_Square_Inner",
  "BottomMetal_Straight",
  "Prop_Light_Wide", "Prop_Computer", "Prop_Vent_Wide", "Column_Astra",
  "Decal_Line_Straight",
];

// Rotation that puts a straight wall (authored on the tile's +x edge) on each edge.
const EDGE_ROT = { E: 0, S: Math.PI / 2, W: Math.PI, N: -Math.PI / 2 } as const;

// Rotation that puts an inner corner (authored covering the E and S edges) on each pair.
const CORNER_ROT = { ES: 0, SW: Math.PI / 2, WN: Math.PI, NE: -Math.PI / 2 } as const;

/** Babylon's left-handed Y rotation of an (x, z) offset. */
function rotate(x: number, z: number, a: number): [number, number] {
  const c = Math.cos(a), s = Math.sin(a);
  return [x * c + z * s, -x * s + z * c];
}

export async function buildRoom(scene: B.Scene): Promise<{ root: B.TransformNode; kit: Kit }> {
  const root = new B.TransformNode("bridge", scene);
  root.scaling.setAll(KIT_SCALE);
  const kit = new Kit(scene, root);
  await kit.load(KIT_PIECES);

  const tile = (i: number, j: number): [number, number] => [4 * i, 4 * j];

  // Floor and ceiling.
  for (let i = 0; i < 3; i++) {
    for (let j = 0; j < 2; j++) {
      const [x, z] = tile(i, j);
      kit.place(i === 1 && j === 0 ? "Platform_CenterPlate" : "Platform_DarkPlates", x, z);
      if (j === 0) kit.place("Platform_Simple2", x, z, 0, 3.02, { flip: true });
    }
  }

  const wall = (name: string, i: number, j: number, edge: keyof typeof EDGE_ROT) => {
    const [x, z] = tile(i, j);
    kit.place(name, x, z, EDGE_ROT[edge]);
  };
  const corner = (name: string, i: number, j: number, pair: keyof typeof CORNER_ROT) => {
    const [tx, tz] = tile(i, j);
    const a = CORNER_ROT[pair];
    // The corner's pivot sits at the tile corner opposite its walls: (-2, +2) from the
    // tile centre when unrotated (after the glTF loader's handedness flip).
    const [ox, oz] = rotate(-2, 2, a);
    kit.place(name, tx + ox, tz + oz, a);
  };

  // Back.
  corner("WallAstra_Corner_Square_Inner", 0, 0, "SW");
  wall("WallAstra_Straight_Divided", 1, 0, "S");
  corner("WallAstra_Corner_Square_Inner", 2, 0, "ES");

  // Ceiling lights in the back half, and two under the canopy roof.
  for (const [x, z] of [[1.2, 1.0], [5.2, 1.0], [9.2, 1.0]] as const) {
    kit.place("Prop_Light_Wide", x, z, Math.PI / 2, 3.0);
  }
  for (const x of [1.4, 6.6]) kit.place("Prop_Light_Wide", x, 3.4, 0, 4.18);

  // Standing terminals at the back corners.
  kit.place("Prop_Computer", -0.6, -1.2, Math.PI, 0, { clone: true });
  kit.place("Prop_Computer", 8.6, -1.2, Math.PI, 0, { clone: true });

  return { root, kit };
}
