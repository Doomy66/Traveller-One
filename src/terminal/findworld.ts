/**
 * The box to find a system by name or hex: at Astrogation (plot a course there) and Piloting (view its map).
 */
import { esc } from "../shared/text";
import { S } from "./session";
import { worldNamed, type Universe, type World } from "../shared/universe";
import { jobWorlds } from "../shared/patrons";

/**
 * The boxes' suggestions: one list, made once for a universe and kept on the page, outside every panel. Rebuilt with its
 * panel, as it was, every pick tore down thousands of options under the open dropdown, and Chromium took half a minute
 * over it (the whole galaxy has thousands of worlds): the terminal hung on clicking a suggestion.
 */
let listed: { u: Universe; n: number } | null = null;
function keepList(u: Universe): void {
  // Again when sectors have joined it (universe.ts joinSectors: the same universe, more worlds).
  if (listed?.u === u && listed.n === u.worlds.length && document.getElementById("worlds")) return;
  document.getElementById("worlds")?.remove();
  const list = document.createElement("datalist");
  list.id = "worlds";
  list.innerHTML = [...u.worlds].sort((a, b) => a.name.localeCompare(b.name)).map((w) => `<option value="${esc(w.name)}">${w.at}</option>`).join("");
  document.body.append(list);
  listed = { u, n: u.worlds.length };
}

export const findBox = (id: string, placeholder: string): string =>
  `<input type="search" id="${id}" class="find" list="worlds" placeholder="${placeholder}" autocomplete="off">`;

/** A find box at work: `go` gets the system named, once it is picked or Enter is pressed. */
export function wireFind(find: HTMLInputElement | null, go: (w: World) => void): void {
  if (!find) return;
  keepList(S.universe!);
  const look = () => {
    if (!find.value.trim()) return;
    const w = worldNamed(S.universe!, find.value, jobWorlds(S.game!));
    if (w) go(w);
    else { find.setCustomValidity("No system by that name"); find.reportValidity(); }
  };
  find.addEventListener("change", look);
  find.addEventListener("keydown", (e) => { find.setCustomValidity(""); if (e.key === "Enter") look(); });
}
