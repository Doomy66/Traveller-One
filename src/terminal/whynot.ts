/**
 * What each greyed button is waiting for, written beside it, and stations named in a note made into links to them.
 */
import { current } from "./shell";

/**
 * Why a button can't be pressed, written under it, not only in its tooltip: every disabled button with a title in
 * the panels gets its reason below it (unless what follows already says it, or it is marked data-quiet), whenever a
 * panel is drawn.
 */
export function showWhyNot(root: ParentNode): void {
  // A button that can be pressed again (a design picked in the yard) takes its reason away with it.
  for (const s of root.querySelectorAll(".why-not")) { const b = s.previousElementSibling; if (b instanceof HTMLButtonElement && (!b.disabled || !b.title.trim())) s.remove(); }
  for (const b of root.querySelectorAll<HTMLButtonElement>("button[disabled][title]")) {
    if (b.closest("header, nav") || b.hasAttribute("data-quiet")) continue;
    const why = b.title.trim();
    if (!why) continue;
    const next = b.nextElementSibling;
    if (next?.classList.contains("why-not")) { if (next.textContent !== why) next.textContent = why; continue; }
    if (next?.textContent?.includes(why.replace(/\.$/, ""))) continue;
    const s = document.createElement("span");
    s.className = "why-not";
    s.textContent = why;
    b.after(s);
  }
}

/** The stations by the names the text uses, for linkStations. */
const STATION_BY_NAME: Readonly<Record<string, string>> = {
  Astrogation: "astrogation", Piloting: "piloting", Comms: "comms", Broker: "comms", Sensors: "sensors", Engineering: "engineering", Admin: "admin", Settings: "settings",
};

const GO_TO = /\b(at|from|in|to)\s+(Astrogation|Piloting|Comms|Broker|Sensors|Engineering|Admin|Settings)\b/g;

/**
 * A station named in a panel's text ("Repair it at Engineering", "waiting at Piloting") becomes a link that opens it,
 * whenever a panel is drawn. Not in buttons, headings or form controls, and not the station already shown.
 */
export function linkStations(root: HTMLElement): void {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode: (n) => {
      const p = n.parentElement;
      if (!p || p.closest("button, a, nav, header, h2, h3, legend, label, select, option, textarea, script, style")) return NodeFilter.FILTER_REJECT;
      GO_TO.lastIndex = 0;
      return GO_TO.test(n.nodeValue ?? "") ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT;
    },
  });
  const found: Text[] = [];
  while (walker.nextNode()) found.push(walker.currentNode as Text);
  for (const t of found) {
    const text = t.nodeValue ?? "", frag = document.createDocumentFragment();
    let last = 0;
    // matchAll goes on from where the last test left it.
    GO_TO.lastIndex = 0;
    for (const m of text.matchAll(GO_TO)) {
      const id = STATION_BY_NAME[m[2]!]!, at = m.index! + m[0].length - m[2]!.length;
      if (id === current) continue;
      frag.append(text.slice(last, at));
      const a = document.createElement("a");
      a.href = "#";
      a.className = "go";
      a.dataset.go = id;
      a.textContent = m[2]!;
      frag.append(a);
      last = at + m[2]!.length;
    }
    if (!last) continue;
    frag.append(text.slice(last));
    t.replaceWith(frag);
  }
}
