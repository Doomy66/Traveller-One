/**
 * About TravellerOne (the user's, 28 November 2026, for the first release): the same sky, card and levels as the
 * landing pages of the other Traveller applications (Traveller-Char-Gen's index.html and style.css), so they look
 * like one family. Shown once on a first run, and from Settings. Links open in the system's browser (electron/main.cjs).
 */

declare const __APP_VERSION__: string;

/** The version, written in by the build from package.json. */
export const APP_VERSION: string = typeof __APP_VERSION__ === "string" ? __APP_VERSION__ : "dev";

/** Where the project lives, and its landing page (site/index.html, on GitHub Pages). */
export const REPOSITORY = "https://github.com/Doomy66/Traveller-One";
export const HOMEPAGE = "https://doomy66.github.io/Traveller-One/";

/** Shown once on a first run: this records that it has been. */
const SEEN_KEY = "traveller1.aboutSeen";

const OTHERS: readonly [string, string][] = [
  ["MainLine", "https://doomy66.github.io/MainLine/"],
  ["PlanetHex", "https://doomy66.github.io/PlanetHex/"],
  ["Traveller Generator", "https://doomy66.github.io/Traveller-Char-Gen/"],
  ["Traveller Ship Designer", "https://doomy66.github.io/Traveller-Ship-Design/"],
];

const ICON = (body: string) =>
  `<svg class="level-icon" viewBox="0 0 48 48" width="52" height="52" aria-hidden="true">${body}</svg>`;
const FILL = `fill="rgba(40,52,74,0.6)" stroke="rgba(150,170,210,0.5)" stroke-width="1.2"`;

const LEVELS: readonly { icon: string; title: string; text: string }[] = [
  { icon: ICON(`<path d="M6 30 L24 12 L42 30 L36 36 H12 Z" ${FILL}/><path d="M14 30h20" stroke="rgba(223,227,234,0.6)" stroke-width="1.3"/><circle cx="24" cy="22" r="2" fill="#e0b341"/>`),
    title: "The bridge", text: "Your ship's bridge in 3D: the crew in their chairs, and outside the glass the stars, the highport, jump space, or the ground where she set down." },
  { icon: ICON(`<rect x="7" y="9" width="34" height="24" rx="3" ${FILL}/><path d="M13 17h16M13 23h22M13 28h10" stroke="rgba(223,227,234,0.6)" stroke-width="1.3"/><path d="M18 39h12M24 33v6" stroke="rgba(150,170,210,0.5)" stroke-width="1.2"/>`),
    title: "The stations", text: "Astrogation, Piloting, Broker, Sensors, Engineering and Admin: a screen each, on a second monitor or over the bridge." },
  { icon: ICON(`<rect x="10" y="7" width="28" height="34" rx="3" ${FILL}/><path d="M15 16h18M15 22h18M15 28h12" stroke="rgba(223,227,234,0.6)" stroke-width="1.3"/><circle cx="33" cy="33" r="2" fill="#e0b341"/>`),
    title: "The rules", text: "The 2022 Core Rulebook first, with the Traveller Companion and High Guard. Every check shows its dice; where the books leave a gap, a house rule fills it and says so." },
  { icon: ICON(`<circle cx="24" cy="24" r="13" ${FILL}/><ellipse cx="24" cy="24" rx="21" ry="6" fill="none" stroke="rgba(223,227,234,0.5)" stroke-width="1.2"/><circle cx="38" cy="14" r="2" fill="#e0b341"/>`),
    title: "The universe", text: "Any published sector, fetched from travellermap.com, or one of your own from PlanetHex. The crew are rolled by the Traveller Generator and the ships come from the Ship Designer." },
];

const CSS = `
.about { position: fixed; inset: 0; z-index: 1000; overflow-x: hidden; overflow-y: auto; display: grid; place-items: center; padding: 40px 16px;
  color: #dfe3ea; font: 13px/1.5 "Segoe UI", system-ui, sans-serif;
  background: radial-gradient(1100px 620px at 50% 118%, #1d2740 0%, rgba(20, 22, 26, 0) 70%),
    radial-gradient(800px 500px at 82% -10%, #241f2e 0%, rgba(20, 22, 26, 0) 68%), #14161a; }
.about .sky-stars { position: fixed; left: -20%; top: -20%; width: 140%; height: 140%; pointer-events: none; opacity: 0.55;
  background-image: radial-gradient(1.4px 1.4px at 18% 22%, #fff 0%, transparent 100%), radial-gradient(1.1px 1.1px at 71% 9%, #dce6ff 0%, transparent 100%),
    radial-gradient(1.6px 1.6px at 43% 61%, #fff 0%, transparent 100%), radial-gradient(1px 1px at 88% 44%, #cdd8f5 0%, transparent 100%),
    radial-gradient(1.2px 1.2px at 7% 78%, #fff 0%, transparent 100%), radial-gradient(1px 1px at 59% 86%, #e7edff 0%, transparent 100%),
    radial-gradient(1.5px 1.5px at 31% 37%, #fff3d6 0%, transparent 100%), radial-gradient(1px 1px at 95% 71%, #fff 0%, transparent 100%);
  background-size: 340px 320px; animation: about-drift 260s linear infinite; }
@keyframes about-drift { from { transform: translate3d(0, 0, 0); } to { transform: translate3d(-340px, -320px, 0); } }
@media (prefers-reduced-motion: reduce) { .about .sky-stars { animation: none; } }
.about .sky-limb { position: fixed; left: 50%; bottom: -132vh; width: 190vh; height: 190vh; transform: translateX(-50%); border-radius: 50%; pointer-events: none;
  background: radial-gradient(circle at 50% 4%, rgba(224, 179, 65, 0.2) 0%, rgba(224, 179, 65, 0) 16%), radial-gradient(circle at 44% 7%, #22314a 0%, #141922 16%, #0d1015 30%);
  box-shadow: inset 0 1px 0 rgba(233, 214, 160, 0.28), 0 -30px 110px rgba(120, 150, 220, 0.1); }
.about .landing-card { position: relative; width: min(660px, 100%); }
.about .about-head { display: block; text-align: center; margin: 0 0 26px; padding: 0; background: none; border: 0; height: auto; }
.about .landing-logo { display: block; margin: 0 auto 10px; border-radius: 14px; box-shadow: 0 0 0 1px rgba(224, 179, 65, 0.18), 0 8px 26px rgba(0, 0, 0, 0.45); }
.about h1 { font-size: clamp(34px, 7vw, 52px); line-height: 1.2; padding-bottom: 0.08em; margin: -6px 0 0; font-weight: 600; letter-spacing: 0.02em;
  background: linear-gradient(100deg, #dfe3ea 18%, #e0b341 62%, #f4dfa6 100%); -webkit-background-clip: text; background-clip: text; color: transparent; }
.about .landing-lead { color: #8b93a1; margin: 12px auto 0; font-size: 15px; max-width: 40ch; }
.about .landing-what { color: #8b93a1; margin: 14px auto 0; max-width: 58ch; line-height: 1.6; }
.about .levels { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 14px; }
@media (max-width: 560px) { .about .levels { grid-template-columns: 1fr; } }
.about .level { display: grid; grid-template-columns: 52px minmax(0, 1fr); grid-template-areas: "icon what"; align-items: start; gap: 4px 14px; padding: 18px;
  border: 1px solid #2e333c; border-radius: 10px; background: linear-gradient(180deg, rgba(40, 46, 58, 0.72) 0%, rgba(24, 27, 33, 0.82) 100%); }
.about .level-icon { grid-area: icon; display: block; overflow: visible; }
.about .level-what { grid-area: what; min-width: 0; }
.about .level-what h2 { font-size: 19px; margin: 0; color: #dfe3ea; font-weight: 600; }
.about .level-what p { margin: 4px 0 0; color: #8b93a1; }
.about .play { display: flex; justify-content: center; margin: 22px 0 0; }
.about .play button { min-width: 140px; min-height: 34px; border-radius: 3px; padding: 6px 18px; font: inherit; font-size: 14px; cursor: pointer;
  background: #3a3015; color: #f4dfa6; border: 1px solid #e0b341; }
.about .landing-foot { margin-top: 22px; display: flex; flex-direction: column; align-items: center; gap: 10px; color: #8b93a1; text-align: center; }
.about .landing-foot div { display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: 6px 18px; }
.about .landing-foot p { margin: 4px 0 0; max-width: 64ch; font-size: 12px; line-height: 1.55; color: #6b7381; }
.about .landing-foot a, .about .landing-foot button.link { color: #8b93a1; text-decoration: none; border: 0; border-bottom: 1px solid #3a404b; background: none;
  font: inherit; padding: 0; cursor: pointer; }
.about .landing-foot a:hover, .about .landing-foot button.link:hover { color: #dfe3ea; border-bottom-color: #e0b341; }
.about .faint { color: #6b7381; }`;

/** Shows the About screen over the terminal; `onHelp` opens the game's own help (Admin's Help tab). */
export function showAbout(onHelp: () => void): void {
  if (document.querySelector(".about")) return;
  try { localStorage.setItem(SEEN_KEY, "1"); } catch { /* no storage */ }
  const el = document.createElement("div");
  el.className = "about";
  el.setAttribute("role", "dialog");
  el.setAttribute("aria-label", "About TravellerOne");
  const link = (name: string, url: string) => `<a href="${url}" target="_blank" rel="noopener">${name}</a>`;
  el.innerHTML = `<style>${CSS}</style>
    <div class="sky-stars" aria-hidden="true"></div>
    <div class="sky-limb" aria-hidden="true"></div>
    <div class="landing-card">
      <div class="about-head">
        <img class="landing-logo" src="./icon.svg" alt="" width="72" height="72" />
        <h1>TravellerOne</h1>
        <p class="landing-lead">A merchant captain's life in Mongoose <i>Traveller</i>,<br />from the bridge of your own ship.</p>
        <p class="landing-what">
          Cargo, freight, mail and passengers between the stars; patrons with jobs and rumours worth chasing; customs,
          the police and the courts; pirates, corsairs and ship-to-ship fights; and a crew rolled up by the book, who
          get hurt, grow old and want paying. One player, one ship, and the mortgage due every four weeks.
        </p>
      </div>
      <ul class="levels">${LEVELS.map((l) => `<li class="level">${l.icon}<div class="level-what"><h2>${l.title}</h2><p>${l.text}</p></div></li>`).join("")}</ul>
      <div class="play"><button type="button" data-about="close">Play</button></div>
      <div class="landing-foot">
        <div>
          <button type="button" class="link" data-about="help">How to play</button>
          ${link("The project", HOMEPAGE)}
          ${link("What's new", `${REPOSITORY}/blob/main/CHANGELOG.md`)}
          <span class="faint">Version ${APP_VERSION}</span>
        </div>
        <div><span class="faint">Also for Traveller:</span> ${OTHERS.map(([n, u]) => link(n, u)).join(" ")}</div>
        <p>
          An unofficial fan game, free under the PolyForm Noncommercial licence. <i>Traveller</i> is a registered trade
          mark of Far Future Enterprises, and Mongoose <i>Traveller</i> is published by Mongoose Publishing; the rules
          are their copyright and nothing here reproduces their text. You need your own copy of the Core Rulebook to
          know the rules it plays by.
        </p>
      </div>
    </div>`;
  const close = () => { el.remove(); document.removeEventListener("keydown", onKey, true); };
  const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); close(); } };
  el.querySelector("[data-about=close]")!.addEventListener("click", close);
  el.querySelector("[data-about=help]")!.addEventListener("click", () => { close(); onHelp(); });
  document.addEventListener("keydown", onKey, true);
  document.body.append(el);
  el.querySelector<HTMLButtonElement>("[data-about=close]")!.focus();
}

/** Whether the About screen has never been shown here: a first run. */
export function aboutUnseen(): boolean {
  try { return localStorage.getItem(SEEN_KEY) === null; } catch { return false; }
}
