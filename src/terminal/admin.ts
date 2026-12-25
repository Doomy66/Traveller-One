/**
 * Admin: the accounts, the crew and hiring, the law, the log and Help.
 */
import { esc } from "../shared/text";
import type { GameState } from "../shared/game";
import { S } from "./session";
import { body, sidePanel } from "./html";
import { logLine } from "./logicons";
import { LOG_KEEP, searchArchive, archivedLog } from "../shared/logarchive";
import { hereOf } from "../shared/whereabouts";
import { V, type AdminTab } from "./view";
import { lawSection, wireLaw } from "./lawview";
import { helpHtml, helpContents } from "./help";
import { content } from "./shell";
import { accountsHtml, accountsSide, wireAccounts } from "./accountstab";
import { crewHtml, wireCrew } from "./crewtab";
import { kitHtml, kitSide, wireKit } from "./kittab";
import { ageingShown, dropAgeing, showMember, showAgeing } from "./crewside";

/** Where the Help page was read to, kept while other tabs and stations are shown, so it opens there again. */
let helpScroll = 0;

/** The Ship's log tab's search and how many archived entries are shown (logarchive.ts). */
let logQuery = "", logOlder = 0, logFill = 0;

/** The Ship's log tab's entries: the newest, matching any search, then the archive's (fetched, so filled in after). */
function fillLog(b: HTMLElement, g: GameState): void {
  const box = b.querySelector<HTMLElement>("#logbody");
  if (!box) return;
  const q = logQuery.trim().toLowerCase(), seed = g.ship.crewSeed, archived = g.ship.logArchived ?? 0;
  const recent = (g.ship.log ?? []).filter((l) => !q || l.toLowerCase().includes(q));
  const list = (lines: string[]) => `<ol class="log full">${lines.map((l) => logLine(l, esc)).join("")}</ol>`;
  box.innerHTML = (recent.length ? list(recent) : `<p class="note">${q ? "Nothing in the newest entries matches." : "Nothing logged yet."}</p>`)
    + (archived ? `<div id="logarch"></div>` : "");
  const arch = box.querySelector<HTMLElement>("#logarch");
  if (!arch) return;
  const mine = ++logFill;
  const more = (shown: number) => (shown < archived
    ? `<p><button type="button" class="small" id="logolder">Show older entries</button> <span class="m">${(archived - shown).toLocaleString()} more archived</span></p>` : "");
  const wire = () => arch.querySelector("#logolder")?.addEventListener("click", () => { logOlder += LOG_KEEP; fillLog(b, g); });
  if (q) {
    arch.innerHTML = `<p class="note">Searching the archive…</p>`;
    void searchArchive(seed, archived, q).then((hits) => {
      if (mine !== logFill) return;
      arch.innerHTML = `<h4>Archived</h4>${hits.length ? list(hits) : `<p class="note">Nothing archived matches.</p>`}`;
    });
  } else if (logOlder) {
    void archivedLog(seed, archived, 0, logOlder).then((r) => {
      if (mine !== logFill) return;
      arch.innerHTML = `<h4>Archived</h4>${list(r.lines)}${more(r.lines.length)}`;
      wire();
    });
  } else { arch.innerHTML = more(0); wire(); }
}

export function admin(): () => void {
  const g = S.game!;
  const lawHere = S.universe ? hereOf(S.universe, g) : null;
  // The tabs: all drawn, one shown.
  const tab = (id: AdminTab, label: string) => `<button type="button" data-otab="${id}" class="${V.adminTab === id ? "on" : ""}">${label}</button>`;
  const shown = (id: AdminTab) => (V.adminTab === id ? "" : " hidden");
  const b = body(`<nav class="subtabs">${tab("accounts", "Accounts")}${tab("crew", "Crew")}${tab("kit", "Kit")}${tab("law", "Law")}${tab("log", "Ship's log")}${tab("help", "Help")}</nav>
    <div class="otab" data-otab-panel="accounts"${shown("accounts")}>${accountsHtml(g)}
    </div>
    <div class="otab" data-otab-panel="crew"${shown("crew")}>${crewHtml(g)}
    </div>
    <div class="otab" data-otab-panel="kit"${shown("kit")}>${kitHtml(g, lawHere)}</div>
    <div class="otab" data-otab-panel="law"${shown("law")}>${lawHere ? lawSection(g, S.universe!, lawHere) : `<p class="note">The galaxy isn't loaded yet.</p>`}</div>
    <div class="otab" data-otab-panel="log"${shown("log")}>
    <h3 class="top">Ship's log</h3>
    <p><input type="search" id="logq" placeholder="Search the whole log" value="${esc(logQuery)}" autocomplete="off"></p>
    <div id="logbody"></div>
    <p class="note">Most recent first. The newest ${LOG_KEEP} entries are kept with the game; older ones are archived (${(g.ship.logArchived ?? 0).toLocaleString()} so far), to page back through or search.</p>
    </div>
    <div class="otab" data-otab-panel="help"${shown("help")}>${helpHtml()}</div>`);
  // The ship's log: the newest kept with the game, the archive (logarchive.ts) paged back through or searched.
  fillLog(b, g);
  b.querySelector<HTMLInputElement>("#logq")?.addEventListener("input", (e) => {
    logQuery = (e.target as HTMLInputElement).value;
    logOlder = 0;
    fillLog(b, g);
  });
  // Switching tabs just shows another part of the page, and is remembered.
  for (const t of b.querySelectorAll<HTMLButtonElement>("nav.subtabs button[data-otab]")) {
    t.addEventListener("click", () => {
      V.adminTab = t.dataset.otab as AdminTab;
      for (const x of b.querySelectorAll<HTMLButtonElement>("nav.subtabs button[data-otab]")) x.classList.toggle("on", x === t);
      for (const panel of b.querySelectorAll<HTMLElement>("[data-otab-panel]")) panel.hidden = panel.dataset.otabPanel !== V.adminTab;
      // Help opens where it was left; the other tabs at their tops.
      b.scrollTop = V.adminTab === "help" ? helpScroll : 0;
      sideForTab();
    });
  }
  const side = sidePanel("Admin", `<p class="note">Select a crew member.</p>`);
  // Admin's side panel is wider: a crew member's record and the applicants need the room.
  content.classList.add("wide-side");
  const logSide = () => {
    const all = (g.ship.log ?? []).length + (g.ship.logArchived ?? 0);
    side.innerHTML = `<h2>Admin</h2><p class="note">The ship's log, newest first: ${all.toLocaleString()} ${all === 1 ? "entry" : "entries"}, ${(g.ship.logArchived ?? 0).toLocaleString()} of them archived.</p>`;
  };
  /** Help: its contents, each a link to its section. */
  const helpSide = () => {
    side.innerHTML = `<h2>Admin</h2>${helpContents()}`;
    for (const a of side.querySelectorAll<HTMLAnchorElement>("a[data-help]")) a.addEventListener("click", (e) => {
      e.preventDefault();
      b.querySelector(`#help-${a.dataset.help}`)?.scrollIntoView({ block: "start" });
    });
  };
  const sideForTab = () => (V.adminTab === "accounts" ? accountsSide(side, g) : V.adminTab === "log" ? logSide() : V.adminTab === "help" ? helpSide() : V.adminTab === "kit" ? kitSide(side, g) : S.crew[0] ? showMember(side, S.crew[0]) : undefined);
  wireAccounts(b, g);
  const dropFaces = wireCrew(b, side, g);
  wireKit(b, side, g, lawHere);
  if (lawHere) wireLaw(b, S.universe!, lawHere);
  content.append(b, side);
  // Drawn again after the ageing was seen to: its results stay in the side panel.
  if (ageingShown() && V.adminTab === "crew") showAgeing(side);
  else { dropAgeing(); sideForTab(); }
  // Where the Help page is read to, remembered as it scrolls, and gone back to when Admin is opened on it again.
  b.addEventListener("scroll", () => { if (V.adminTab === "help") helpScroll = b.scrollTop; });
  if (V.adminTab === "help") b.scrollTop = helpScroll;
  return dropFaces;
}
