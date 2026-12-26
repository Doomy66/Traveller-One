/**
 * The choice of universe (universe.ts pickUniverse): on a first run, with no universe file, and from Settings under
 * Where. One of the published sectors travellermap.com lists (PlanetHex's catalogue: the official ones), the Spinward
 * Marches picked to begin with; or a PlanetHex .sector or .subsector file of the player's own; and a button to open
 * PlanetHex, to make or work on one. On a first run it is shown on the terminal only (the bridge waits for it:
 * universe.ts fetchDefaultSector); both reload when the universe changes.
 */
import { esc, errText } from "../shared/text";
import type { CataloguedSector } from "@planethex/io/travellermap";
import { SISTER_APPS } from "../shared/stations";
import { GALAXY_KEY } from "../shared/keys";


/** What was chosen: a published sector to fetch, or a file's text (checked already). */
export type Chosen = { kind: "sector"; sector: CataloguedSector; galaxy: boolean } | { kind: "file"; name: string; text: string };

/**
 * Ask which universe to play in; resolves with the choice. On a first run it can't be dismissed (there is nothing to
 * play without one); from Settings (`cancellable`) Cancel or Esc resolves with null. `check` reads a file's text and
 * throws if it is no sector or subsector: the dialog says so and stays open.
 */
export function chooseSector(sectors: readonly CataloguedSector[], start: string, cancellable: boolean, check: (text: string, name: string) => void, offline = ""): Promise<Chosen | null> {
  const dialog = document.createElement("dialog");
  dialog.className = "first-run";
  dialog.innerHTML = `<style>
      dialog.first-run { max-width: 480px; padding: 20px 24px; color: #cfe6f5; background: #07111c; border: 1px solid rgba(95, 212, 255, 0.35);
        font: 14px/1.45 "Segoe UI", sans-serif; }
      dialog.first-run::backdrop { background: rgba(0, 0, 0, 0.7); }
      dialog.first-run h2 { margin: 0 0 8px; font-size: 16px; letter-spacing: 0.12em; text-transform: uppercase; color: #5fd4ff; }
      dialog.first-run h3 { margin: 16px 0 6px; font-size: 12px; letter-spacing: 0.12em; text-transform: uppercase; color: #5fd4ff; }
      dialog.first-run p { margin: 0 0 10px; }
      dialog.first-run select { width: 100%; font: inherit; color: inherit; background: #02060c; border: 1px solid rgba(95, 212, 255, 0.22); }
      dialog.first-run button { margin: 4px 6px 0 0; padding: 6px 18px; font: inherit; color: #02060c; background: #5fd4ff; border: 0; cursor: pointer; }
      dialog.first-run button.quiet { color: #cfe6f5; background: transparent; border: 1px solid rgba(95, 212, 255, 0.35); }
      dialog.first-run .err { color: #ff8a7a; }
      dialog.first-run .m { color: #8aa4b8; font-size: 12px; }
      dialog.first-run label.whole { display: block; margin: 8px 0 0; }
      dialog.first-run label.whole .m { display: block; margin-left: 22px; }
    </style>
    <h2>Choose a sector</h2>
    <p>Play in one of the published sectors of the Third Imperium (1105), fetched from travellermap.com and kept on
      this computer.</p>
    ${sectors.length ? `<select size="10" aria-label="Sector">${sectors.map((s) => `<option value="${esc(s.abbreviation)}"${s.abbreviation === start ? " selected" : ""}>${esc(s.name)}</option>`).join("")}</select>
    <label class="whole"><input type="checkbox" name="galaxy" checked> Whole galaxy <span class="m">the sectors round about join the
      map too, the eight round this one now and more as the ship reaches them, each fetched once</span></label>
    <p><button type="button" data-act="go">${cancellable ? "Import" : "Start"}</button></p>` : `<p class="err">${esc(offline || "travellermap.com listed no sectors.")}</p>`}
    <h3>Or one of your own</h3>
    <p class="m">A sector or subsector made in PlanetHex, generated or imported there and worked on: its worlds, and any
      notes you put on them.</p>
    <p><button type="button" class="quiet" data-act="file">Sector from a PlanetHex file…</button><button type="button" class="quiet" data-act="planethex">Open PlanetHex</button>
      <input type="file" accept=".sector,.subsector,.json" hidden></p>
    <p class="err" hidden></p>
    ${cancellable ? `<p><button type="button" class="quiet" data-act="cancel">Cancel</button></p>` : ""}
    <p class="m">Another can be chosen later, on Settings under Where.</p>`;
  document.body.append(dialog);
  const select = dialog.querySelector("select"), file = dialog.querySelector<HTMLInputElement>("input[type=file]")!;
  const err = dialog.querySelector<HTMLElement>(".err")!, galaxy = dialog.querySelector<HTMLInputElement>("input[name=galaxy]");
  // Ticked unless the player unticked it before (the user's, 28 November 2026: the whole galaxy by default, wherever
  // they start).
  try { if (galaxy) galaxy.checked = localStorage.getItem(GALAXY_KEY) !== "off"; } catch { /* no storage */ }
  dialog.showModal();
  select?.querySelector("option[selected]")?.scrollIntoView({ block: "center" });
  select?.focus();
  return new Promise((resolve) => {
    let over = false;
    const done = (c: Chosen | null) => { over = true; dialog.close(); dialog.remove(); resolve(c); };
    const go = () => {
      const s = sectors.find((x) => x.abbreviation === select?.value);
      if (!s) return;
      const whole = !!galaxy?.checked;
      try { localStorage.setItem(GALAXY_KEY, whole ? "on" : "off"); } catch { /* no storage */ }
      done({ kind: "sector", sector: s, galaxy: whole });
    };
    // Esc: only where it can be called off.
    dialog.addEventListener("cancel", (e) => {
      // The file picker's own Cancel bubbles up as one too.
      if (e.target !== dialog) return;
      e.preventDefault(); if (cancellable) done(null); });
    // Chromium closes a dialog on Esc whatever `cancel` says until the page has been clicked: a choice that must be
    // made is put back up, or nothing would ever start.
    dialog.addEventListener("keydown", (e) => { if (e.key === "Escape" && !cancellable) e.preventDefault(); });
    dialog.addEventListener("close", () => { if (over) return; if (cancellable) done(null); else dialog.showModal(); });
    dialog.querySelector("[data-act=go]")?.addEventListener("click", go);
    dialog.querySelector("[data-act=cancel]")?.addEventListener("click", () => done(null));
    select?.addEventListener("dblclick", go);
    select?.addEventListener("keydown", (e) => { if (e.key === "Enter") go(); });
    // A file of the player's own: read and checked here, so a wrong one is said at once and another can be picked.
    dialog.querySelector("[data-act=file]")!.addEventListener("click", () => file.click());
    file.addEventListener("change", async () => {
      const f = file.files?.[0];
      file.value = "";
      if (!f) return;
      try {
        const text = await f.text();
        check(text, f.name);
        done({ kind: "file", name: f.name, text });
      } catch (e) {
        err.textContent = `Can't play in that: ${errText(e)}`;
        err.hidden = false;
      }
    });
    // PlanetHex in the system's browser (a new tab in a plain one); the dialog stays up for the file it makes.
    dialog.querySelector("[data-act=planethex]")!.addEventListener("click", () => {
      if (window.traveller?.openApp) window.traveller.openApp("planethex");
      else window.open(SISTER_APPS.planethex.url, "_blank", "noopener");
    });
  });
}
