import * as B from "@babylonjs/core";

/**
 * One mesh in place of several that share a material and never move apart, their
 * places fixed into the vertices. The picture is the same; the cost is not. Every
 * mesh is a draw call in each pass of the frame (the view, and again for the glow
 * layer), and on a GPU held back by the laptop's power limit each one cost about a
 * third of a percent of the frame rate however small it was (measured on the T600:
 * the downport's eighteen little lights alone were 6%).
 *
 * The parts must be where they belong when this is called (their parents placed).
 * The merged mesh has no parent: give it one if the group is to move afterwards.
 */
export function mergeFixed(parts: B.Mesh[], name: string): B.Mesh {
  const first = parts[0]!;
  const material = first.material;
  if (merging.off) {
    // Developing, to measure against: the parts left as they were, on an empty mesh that stands in for the merged one.
    const holder = new B.Mesh(name, first.getScene());
    for (const p of parts) p.setParent(holder);
    return holder;
  }
  for (const p of parts) {
    // Parents first, so each part's own place is up to date.
    const chain: B.Node[] = [];
    for (let n: B.Node | null = p.parent; n; n = n.parent) chain.unshift(n);
    for (const n of chain) n.computeWorldMatrix(true);
    p.computeWorldMatrix(true);
  }
  const m = B.Mesh.MergeMeshes(parts, true, true)!;
  m.name = name;
  m.material = material;
  m.isPickable = false;
  return m;
}

/** Developing: leave everything unmerged, to compare the picture and the frame rate. */
export const merging = { off: false };

/** Merge each material's meshes into one (mergeFixed), leaving a material's only mesh as it is. */
export function mergeByMaterial(parts: B.Mesh[], nameOf: (first: B.Mesh) => string = (m) => m.name): B.Mesh[] {
  if (merging.off) return parts;
  const groups = new Map<B.Material | null, B.Mesh[]>();
  for (const p of parts) {
    const list = groups.get(p.material) ?? [];
    list.push(p);
    groups.set(p.material, list);
  }
  return [...groups.values()].map((list) => (list.length > 1 ? mergeFixed(list, nameOf(list[0]!)) : list[0]!));
}
