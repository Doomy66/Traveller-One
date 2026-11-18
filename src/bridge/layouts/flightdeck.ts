import { buildRoom } from "../room";
import { buildCanopy } from "../canopy";
import { STANDARD_FINISH, type BridgeLayout } from "../layout";

const R = Math.SQRT1_2;

/**
 * The flight deck, for ships of 200 to 599 tons: a kit-built room 9.6 m by
 * 6.4 m under a glass canopy (room.ts, canopy.ts). Three desks hug the canopy,
 * six positions: forward, Piloting and Astrogation side by side; on the port
 * chamfer, Comms and Engineering; on the starboard chamfer, Gunnery and the
 * Ship's office. The captain's chair is at the back in the middle.
 */
export const FLIGHT_DECK: BridgeLayout = {
  id: "flightDeck",
  async build(scene) {
    const { kit } = await buildRoom(scene);
    const canopy = buildCanopy(scene);
    return { casters: [...kit.meshes, ...canopy.frame], glass: [canopy.glass] };
  },
  eye: [3.2, 1.3, -0.85],
  view: { pitch: 0.12, fov: 1.2, minFov: 0.55, maxFov: 1.45, maxYaw: 2.0 },
  lamps: [
    { at: [1.0, 2.25, 1.2], colour: "#bfe4ff", intensity: 6 },
    { at: [5.4, 2.25, 1.2], colour: "#bfe4ff", intensity: 6 },
    { at: [3.2, 3.0, 3.2], colour: "#9fd0ff", intensity: 5 },
    { at: [3.2, 2.25, -0.6], colour: "#ffd9b0", intensity: 3 },
  ],
  jumpLight: [3.2, 2.4, 5.6],
  shadowHalf: 8,
  consoles: [
    { id: "piloting", x: 2.42, z: 3.95, faceX: 0, faceZ: -1, width: 1.56, ledSide: -1 },
    { id: "astrogation", x: 3.98, z: 3.95, faceX: 0, faceZ: -1, width: 1.56, ledSide: 1 },
    { id: "comms", x: -0.66, z: 3.0, faceX: R, faceZ: -R, width: 1.12, ledSide: -1 },
    { id: "engineering", x: 0.13, z: 3.79, faceX: R, faceZ: -R, width: 1.12, ledSide: -1 },
    // The starboard desk seats two, like the port one: Gunnery forward, the Ship's office aft.
    { id: "gunnery", x: 6.23, z: 3.83, faceX: -R, faceZ: -R, width: 1.12, ledSide: 1 },
    { id: "office", x: 7.03, z: 3.03, faceX: -R, faceZ: -R, width: 1.12, ledSide: 1 },
  ],
  captain: { x: 3.2, y: 0, z: -1.0 },
  finish: STANDARD_FINISH,
  exposure: 1.15,
};
