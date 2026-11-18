import * as B from "@babylonjs/core";
import type { StationId } from "../shared/stations";
import { Figures, type Figure } from "../shared/figure";
import { lookOf, personKey, seatsFor, type Person } from "../shared/looks";

/**
 * The crew at their consoles: each crew member as a figure (shared/figure.ts)
 * with their own look (shared/looks.ts), in the chair of the station their
 * post works. A chair whose post nobody holds stays empty. When the crew
 * change (hired, let go, given another post), only the chairs that changed
 * are rebuilt.
 */

/** Where the hips should be in chair space: on the seat cushion, against the back. */
const PELVIS_AT = new B.Vector3(0, 0.62, -0.06);

export interface People {
  /** The meshes now seated, for shadows (changes as the crew do). */
  meshes(): B.AbstractMesh[];
  setVisible(on: boolean): void;
  /** Seat this crew. Resolves when the figures are in their chairs. */
  setCrew(crew: readonly Person[]): Promise<void>;
  /** Called after a change of crew with the meshes added and removed. */
  onChange?: (added: B.AbstractMesh[], removed: B.AbstractMesh[]) => void;
}

export function makePeople(scene: B.Scene, chairs: { chair: B.AbstractMesh; id: StationId }[], still = true): People {
  const figures = new Figures(scene);
  const seated = new Map<StationId, { key: string; fig: Figure; seat: B.TransformNode }>();
  let visible = true;
  let queue = Promise.resolve();

  const seat = async (chair: B.AbstractMesh, id: StationId, p: Person, n: number) => {
    // Still: held in the seated pose, which is fixed into the meshes (figure.ts).
    const fig = await figures.build(lookOf(p), `crew-${id}`, "Driving_Loop", n * 37, still);
    const holder = new B.TransformNode(`crewSeat-${id}`, scene);
    holder.parent = chair;
    fig.root.parent = holder;
    // Move the figure so its hips are on the seat.
    for (const x of [holder, ...holder.getDescendants(false)]) (x as B.TransformNode).computeWorldMatrix?.(true);
    const pelvis = fig.bones.get("pelvis")!.getAbsolutePosition();
    const inChair = B.Vector3.TransformCoordinates(pelvis, chair.getWorldMatrix().clone().invert());
    holder.position.addInPlace(PELVIS_AT.subtract(inChair));
    holder.setEnabled(visible);
    // Held still in the seated pose: animating five skinned figures every frame cost frame rate.
    fig.pose.pause();
    return { fig, seat: holder };
  };

  const api: People = {
    meshes: () => [...seated.values()].flatMap((s) => s.fig.meshes),
    setVisible(on) {
      visible = on;
      for (const s of seated.values()) s.seat.setEnabled(on);
    },
    setCrew(crew) {
      // One change at a time, in order.
      queue = queue.then(async () => {
        const who = seatsFor(crew);
        const added: B.AbstractMesh[] = [], removed: B.AbstractMesh[] = [];
        for (const [n, { chair, id }] of chairs.entries()) {
          const i = who[id];
          const p = i === undefined ? null : crew[i]!;
          const key = p ? `${personKey(p)}|${p.post}` : "";
          const now = seated.get(id);
          if ((now?.key ?? "") === key) continue;
          if (now) { removed.push(...now.fig.meshes); now.fig.dispose(); now.seat.dispose(); seated.delete(id); }
          if (p) {
            const s = await seat(chair, id, p, n);
            seated.set(id, { key, ...s });
            added.push(...s.fig.meshes);
          }
        }
        if (added.length || removed.length) api.onChange?.(added, removed);
      });
      return queue;
    },
  };
  return api;
}
