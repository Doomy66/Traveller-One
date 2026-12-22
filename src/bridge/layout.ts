import * as B from "@babylonjs/core";
import type { BridgeId } from "../shared/bridges";
import type { StationId } from "../shared/stations";

/**
 * What one bridge is: its shell (walls, floor, windows), where the consoles
 * and their chairs stand, where the player sits, its lamps and how it looks.
 * main.ts builds whichever the ship has. World metres; front is +z, port is -x.
 * Every bridge is centred near (3.2, 1.6) so the sun, the streaming stars and
 * the view outside line up with it.
 */
export interface BridgeLayout {
  id: BridgeId;
  /** Build the walls, floor, ceiling and windows. */
  build(scene: B.Scene): Promise<Shell>;
  /** The player's eye. */
  eye: V3;
  /** The view: where it starts, how far it turns, and the zoom (vertical field of view, radians). */
  view: { pitch: number; fov: number; minFov: number; maxFov: number; maxYaw: number };
  /** Interior lamps. */
  lamps: { at: V3; colour: string; intensity: number; range?: number; /** Does not light the shell's ceiling: for a lamp hung close under a low one. */ offCeiling?: boolean; /** Lights the shell's ceiling and nothing else. */ onlyCeiling?: boolean }[];
  /** In jump space, the light from outside: just beyond the window. */
  jumpLight: V3;
  /** Half the width of the area the sun's shadows cover. */
  shadowHalf: number;
  consoles: ConsoleSpec[];
  /** Consoles nobody works: a desk with a dark screen and an empty chair, for a bridge with places to spare. */
  spares?: SpareSpec[];
  /** The player's own chair, if one is drawn: where it stands (on the floor at y), facing +z. */
  captain?: { x: number; y: number; z: number };
  finish: Finish;
  /** Overall brightness after tone mapping (the flight deck's is 1.15). */
  exposure: number;
  /**
   * Sunlight and its shadows inside the bridge, through the glass. Off unless a
   * bridge asks for it: it cost about a third of the frame rate where it was
   * measured, so every bridge is lit by its own lamps alone.
   */
  sunlight?: boolean;
}

export type V3 = [number, number, number];

export interface Shell {
  /** Meshes that cast the sun's shadows. */
  casters: B.AbstractMesh[];
  /** Glass: the lamps and sun leave it out, and it casts no shadow. */
  glass: B.AbstractMesh[];
  /** The ceiling, where it is low: lamps marked offCeiling leave it out. */
  ceiling?: B.AbstractMesh[];
}

export interface ConsoleSpec {
  id: StationId;
  /** Floor position of the console's centre, world metres; y is the floor it stands on. */
  x: number;
  z: number;
  y?: number;
  /** Direction the screen faces (towards the operator), world. */
  faceX: number;
  faceZ: number;
  width: number;
  /** Which end carries the LED bar, in the console's frame: -1 the operator's left, 1 their right. The outer end, which the chair doesn't hide. */
  ledSide: -1 | 1;
  /**
   * Where the LED bar goes: "end", up the operator's side at that end and round
   * onto the end (seen from behind the operator); "back", up the back of the
   * pedestal at that end, with the station's badge beside it (for a console
   * whose operator sits beyond it from the player).
   */
  led?: "end" | "back";
}

/** Where a console stands on an arc round (cx, cz), `d` degrees to starboard of ahead, its screen facing back to the middle (`turn` 1) or straight aft (0), or between. */
export function onArc(cx: number, cz: number, r: number, d: number, turn = 1): Pick<ConsoleSpec, "x" | "z" | "faceX" | "faceZ"> {
  const a = (d * Math.PI) / 180;
  return { x: cx + r * Math.sin(a), z: cz + r * Math.cos(a), faceX: -Math.sin(a * turn), faceZ: -Math.cos(a * turn) };
}

/** A console no station uses: where it stands and which way its operator would face it from, as a ConsoleSpec. */
export type SpareSpec = Pick<ConsoleSpec, "x" | "y" | "z" | "faceX" | "faceZ" | "width"> & Partial<Pick<ConsoleSpec, "ledSide" | "led">>;

/** The consoles' and chairs' materials. Colours are linear RGB, 0-1. */
export interface Finish {
  body: V3;
  bodyMetal: number;
  bodyRough: number;
  trim: V3;
  /** The chairs' padding. */
  pad: V3;
  padRough: number;
  /** How bright the screens are. */
  screen: number;
  /** Scuffs and stains on the consoles and chairs. */
  grime?: boolean;
}

export const STANDARD_FINISH: Finish = {
  body: [0.06, 0.065, 0.075], bodyMetal: 0.7, bodyRough: 0.42, trim: [0.55, 0.56, 0.58], pad: [0.03, 0.032, 0.038], padRough: 0.7, screen: 1.6,
};
