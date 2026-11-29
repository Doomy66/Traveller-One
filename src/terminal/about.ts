/**
 * About TravellerOne (the user's, 28 November 2026, for the first release): the same sky, card and levels as the
 * landing pages of the other Traveller applications (Traveller-Char-Gen's index.html and style.css), so they look
 * like one family. It is Settings' first tab (the user's, 28 November 2026), opened when a new game starts. Links open in the system's browser (electron/main.cjs).
 */

declare const __APP_VERSION__: string;

/** The version, written in by the build from package.json. */
export const APP_VERSION: string = typeof __APP_VERSION__ === "string" ? __APP_VERSION__ : "dev";

/** Where the project lives, and its landing page (site/index.html, on GitHub Pages). */
export const REPOSITORY = "https://github.com/Doomy66/Traveller-One";
export const HOMEPAGE = "https://doomy66.github.io/Traveller-One/";

/**
 * A new issue on the project, the version filled in (as PlanetHex's suggestionLink, AppSpec 2.6): a link rather than
 * a form, so there's nothing to send to or keep spam out of, and whoever wrote it can follow what happens to it.
 */
export function suggestionLink(): string {
  return `${REPOSITORY}/issues/new?body=${encodeURIComponent(`

---
TravellerOne ${APP_VERSION}`)}`;
}

/** The other Traveller applications, each with a line on what it is (the same as site/index.html). */
const OTHERS: readonly [string, string, string][] = [
  ["MainLine", "https://doomy66.github.io/MainLine/", "A turn-based war of fleets and empires across a sector, in the spirit of Trillion Credit Squadron."],
  ["PlanetHex", "https://doomy66.github.io/PlanetHex/", "A planet and sector generator: a world's surface as a hex map and a globe, up to a whole sector."],
  ["Traveller Generator", "https://doomy66.github.io/Traveller-Char-Gen/", "Characters to the 2022 Core Rulebook, term by term with every die shown, and NPCs by the crowd."],
  ["Traveller Ship Designer", "https://doomy66.github.io/Traveller-Ship-Design/", "Starships to High Guard 2022, and the design sheet the book would print."],
];

const ICON = (body: string) =>
  `<svg class="level-icon" viewBox="0 0 48 48" width="52" height="52" aria-hidden="true">${body}</svg>`;
const FILL = `fill="rgba(40,52,74,0.6)" stroke="rgba(150,170,210,0.5)" stroke-width="1.2"`;

const LEVELS: readonly { icon: string; title: string; text: string }[] = [
  { icon: ICON(`<path d="M6 30 L24 12 L42 30 L36 36 H12 Z" ${FILL}/><path d="M14 30h20" stroke="rgba(223,227,234,0.6)" stroke-width="1.3"/><circle cx="24" cy="22" r="2" fill="#e0b341"/>`),
    title: "The bridge", text: "Your ship's bridge in 3D: the crew in their chairs, and outside the glass the stars, the highport, Jump Space, or the ground where she set down." },
  { icon: ICON(`<rect x="7" y="9" width="34" height="24" rx="3" ${FILL}/><path d="M13 17h16M13 23h22M13 28h10" stroke="rgba(223,227,234,0.6)" stroke-width="1.3"/><path d="M18 39h12M24 33v6" stroke="rgba(150,170,210,0.5)" stroke-width="1.2"/>`),
    title: "The stations", text: "Astrogation, Piloting, Broker, Sensors, Engineering and Admin: a screen each, on a second monitor or over the bridge." },
  { icon: ICON(`<rect x="10" y="7" width="28" height="34" rx="3" ${FILL}/><path d="M15 16h18M15 22h18M15 28h12" stroke="rgba(223,227,234,0.6)" stroke-width="1.3"/><circle cx="33" cy="33" r="2" fill="#e0b341"/>`),
    title: "The rules", text: "The 2022 Core Rulebook first, with the Traveller Companion and High Guard. Every check shows its dice; where the books leave a gap, a house rule fills it and says so." },
  { icon: ICON(`<circle cx="24" cy="24" r="13" ${FILL}/><ellipse cx="24" cy="24" rx="21" ry="6" fill="none" stroke="rgba(223,227,234,0.5)" stroke-width="1.2"/><circle cx="38" cy="14" r="2" fill="#e0b341"/>`),
    title: "The universe", text: "Any published sector, fetched from travellermap.com, or one of your own from PlanetHex. The crew are rolled by the Traveller Generator and the ships come from the Ship Designer." },
];

const CSS = `
.about { position: relative; overflow: hidden; display: grid; place-items: center; padding: 34px 16px 28px; border-radius: 8px;
  color: #dfe3ea; font: 13px/1.5 "Segoe UI", system-ui, sans-serif;
  background: radial-gradient(1100px 620px at 50% 118%, #1d2740 0%, rgba(20, 22, 26, 0) 70%),
    radial-gradient(800px 500px at 82% -10%, #241f2e 0%, rgba(20, 22, 26, 0) 68%), #14161a; }
.about .sky-stars { position: absolute; left: -20%; top: -20%; width: 140%; height: 140%; pointer-events: none; opacity: 0.55;
  background-image: radial-gradient(1.4px 1.4px at 18% 22%, #fff 0%, transparent 100%), radial-gradient(1.1px 1.1px at 71% 9%, #dce6ff 0%, transparent 100%),
    radial-gradient(1.6px 1.6px at 43% 61%, #fff 0%, transparent 100%), radial-gradient(1px 1px at 88% 44%, #cdd8f5 0%, transparent 100%),
    radial-gradient(1.2px 1.2px at 7% 78%, #fff 0%, transparent 100%), radial-gradient(1px 1px at 59% 86%, #e7edff 0%, transparent 100%),
    radial-gradient(1.5px 1.5px at 31% 37%, #fff3d6 0%, transparent 100%), radial-gradient(1px 1px at 95% 71%, #fff 0%, transparent 100%);
  background-size: 340px 320px; animation: about-drift 260s linear infinite; }
@keyframes about-drift { from { transform: translate3d(0, 0, 0); } to { transform: translate3d(-340px, -320px, 0); } }
@media (prefers-reduced-motion: reduce) { .about .sky-stars { animation: none; } }
.about .sky-limb { position: absolute; left: 50%; bottom: -1250px; width: 1800px; height: 1800px; transform: translateX(-50%); border-radius: 50%; pointer-events: none;
  background: radial-gradient(circle at 50% 4%, rgba(224, 179, 65, 0.2) 0%, rgba(224, 179, 65, 0) 16%), radial-gradient(circle at 44% 7%, #22314a 0%, #141922 16%, #0d1015 30%);
  box-shadow: inset 0 1px 0 rgba(233, 214, 160, 0.28), 0 -30px 110px rgba(120, 150, 220, 0.1); }
.about .landing-card { position: relative; width: min(660px, 100%); }
.about .about-head { display: block; text-align: center; margin: 0 0 26px; padding: 0; background: none; border: 0; height: auto; }
.about .landing-logo { display: block; margin: 0 auto 10px; border-radius: 14px; box-shadow: 0 0 0 1px rgba(224, 179, 65, 0.18), 0 8px 26px rgba(0, 0, 0, 0.45); }
.about h1 { font-size: clamp(34px, 5vw, 52px); line-height: 1.2; padding-bottom: 0.08em; margin: -6px 0 0; font-weight: 600; letter-spacing: 0.02em; text-transform: none;
  background: linear-gradient(100deg, #dfe3ea 18%, #e0b341 62%, #f4dfa6 100%); -webkit-background-clip: text; background-clip: text; color: transparent; }
.about .landing-lead { color: #8b93a1; margin: 12px auto 0; font-size: 15px; max-width: 40ch; }
.about .landing-what { color: #8b93a1; margin: 14px auto 0; max-width: 58ch; line-height: 1.6; }
.about .levels { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 14px; }
@media (max-width: 560px) { .about .levels { grid-template-columns: 1fr; } }
.about .level { display: grid; grid-template-columns: 52px minmax(0, 1fr); grid-template-areas: "icon what"; align-items: start; gap: 4px 14px; padding: 18px;
  border: 1px solid #2e333c; border-radius: 10px; background: linear-gradient(180deg, rgba(40, 46, 58, 0.72) 0%, rgba(24, 27, 33, 0.82) 100%); }
.about .level-icon { grid-area: icon; display: block; overflow: visible; }
.about .level-what { grid-area: what; min-width: 0; }
.about .level-what h2 { font-size: 19px; margin: 0; color: #dfe3ea; font-weight: 600; text-transform: none; letter-spacing: 0; }
.about .level-what p { margin: 4px 0 0; color: #8b93a1; }
.about .play { display: flex; justify-content: center; margin: 22px 0 0; }
.about .play button { min-width: 140px; min-height: 34px; border-radius: 3px; padding: 6px 18px; font: inherit; font-size: 14px; cursor: pointer;
  background: #3a3015; color: #f4dfa6; border: 1px solid #e0b341; }
.about .landing-foot { margin-top: 22px; display: flex; flex-direction: column; align-items: center; gap: 10px; color: #8b93a1; text-align: center; }
.about .landing-foot div { display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: 6px 18px; }
.about .landing-foot p { margin: 4px 0 0; max-width: 64ch; font-size: 12px; line-height: 1.55; color: #6b7381; }
.about .landing-foot a { color: #8b93a1; text-decoration: none; border-bottom: 1px solid #3a404b; }
.about .landing-foot a:hover { color: #dfe3ea; border-bottom-color: #e0b341; }
.about .faint { color: #6b7381; }
.about .others { width: min(600px, 100%); }
.about .others ul { list-style: none; margin: 8px 0 0; padding: 0; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px 26px; text-align: left; }
@media (max-width: 560px) { .about .others ul { grid-template-columns: 1fr; } }
.about .others li span { display: block; margin-top: 2px; font-size: 12px; line-height: 1.45; color: #6b7381; }`;

/** The About tab's content: Settings' first tab. Its "How to play" button opens Admin's Help (aboutWire). */
export function aboutHtml(): string {
  const link = (name: string, url: string) => `<a href="${url}" target="_blank" rel="noopener">${name}</a>`;
  return `<style>${CSS}</style>
  <div class="about" aria-label="About TravellerOne">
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
      <div class="play"><button type="button" data-about="help">How to play</button></div>
      <div class="landing-foot">
        <div>
          ${link("The project", HOMEPAGE)}
          ${link("What's new", `${REPOSITORY}/blob/main/CHANGELOG.md`)}
          ${link("Suggestions", suggestionLink())}
          <span class="faint">Version ${APP_VERSION}</span>
        </div>
        <section class="others"><span class="faint">Also for Traveller</span>
          <ul>${OTHERS.map(([n, u, d]) => `<li>${link(n, u)}<span>${d}</span></li>`).join("")}</ul></section>
        <p>
          An unofficial fan game, free under the PolyForm Noncommercial licence. <i>Traveller</i> is a registered trade
          mark of Far Future Enterprises, and Mongoose <i>Traveller</i> is published by Mongoose Publishing; the rules
          are their copyright and nothing here reproduces their text. You need your own copy of the Core Rulebook to
          know the rules it plays by.
        </p>
      </div>
    </div>
  </div>`;
}

/** Wires the About tab drawn by aboutHtml inside `el`: "How to play" calls `onHelp`. */
export function aboutWire(el: HTMLElement, onHelp: () => void): void {
  el.querySelector("[data-about=help]")?.addEventListener("click", onHelp);
}
