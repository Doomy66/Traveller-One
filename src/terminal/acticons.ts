/**
 * An icon on each big action button (class "act"), by the kind of thing it does, read from its label as the log's
 * icons are (logicons.ts): so buttons side by side that read alike still look different, and the same kind of action
 * looks the same wherever it is. A button whose label doesn't say what it is (the jump panel's reasons it can't, the
 * court's sentences) names its icon itself, in data-icon. Drawn by CSS (.act[data-icon]::before), so the label's
 * text is unchanged.
 */
const ICONS: [RegExp, string][] = [
  // Travel in the system (Piloting).
  [/^Travel clear/, "↗️"],
  [/^Turn back/, "↩️"],
  // Docking at a base's station (bases.ts), as Astrogation marks them: the navy's star, the scouts' triangle.
  [/^Dock at .*\b(Naval Base|Naval Depot|Clan Base|Tlaukhu Base)\b/, "⭐"],
  [/^Dock at .*\b(Scout Base|Way Station|Exploration Base)\b/, "🔺"],
  [/^Dock\b/, "⚓"],
  [/^(Undock|Lift off)\b/, "🛫"],
  [/^Prepare for Take Off/, "✅"],
  [/^Land at .* starport/, "🛬"],
  [/^Wild refuelling\b.*\bice\b|^Melt ice/, "❄️"],
  [/^Wild refuelling\b|^Pump water/, "💧"],
  [/corsair base/, "☠️"],
  [/^Land at the (marked|safe) site/, "📍"],
  [/^Orbit\b/, "🌍"],
  [/^Dig her free/, "⛏️"],
  [/^Move the ship there/, "➡️"],
  // Jumps.
  [/^(Plot|Plotting)\b/, "🧭"],
  [/^Jump\b/, "✨"],
  // Fuel.
  [/^Skim\b/, "🪐"],
  [/^Buy\b.*(refined|fuel)\b/, "⛽"],
  // Money.
  [/^Pay\b/, "💳"],
  [/^Refund\b/, "💸"],
  [/doctored|^Arrange things with/, "🤝"],
  // Ships met.
  [/^Hail$/, "📡"],
  [/^Answer it/, "📡"],
  [/^Detailed scan$/, "🔍"],
  [/^Order her to heave to/, "✋"],
  [/^Open fire/, "🎯"],
  [/^Target her/, "🔭"],
  [/intercept/i, "🚀"],
  [/^Close in\b/, "⏩"],
  [/^Begin the encounter/, "💬"],
  [/prize/, "🏆"],
  [/^Loot her/, "💰"],
  [/^(Salvage (it|her)\b|Take it aboard)/, "🧲"],
  [/^(Break off|Drop the target)/, "✖️"],
  [/^(Let her go|Leave (her|it)$)/, "👋"],
  [/^Crew her home/, "🏠"],
  [/^Claim her/, "📜"],
  [/^Take (her crew|the rest of her crew)/, "🛟"],
  [/^Take her cargo/, "📦"],
  [/^Repair her/, "🔧"],
  [/^We're here to help/, "🛟"],
  [/^(Warn|Threaten) her/, "📢"],
  [/^Until a ship comes/, "⏳"],
  // Combat (combatview.ts): reactions, the end of a step, and standing down.
  [/^Evasive action/, "💨"],
  [/^(Angle the|Sand from|Anti-torpedo|Repulsor|Point defence)/, "🛡️"],
  [/^Take it$/, "➖"],
  [/^Done$/, "⏭️"],
  [/^Stand down/, "🏁"],
  // The port: contacts, the black market, letters of marque.
  [/for a letter against/, "📜"],
  [/^Ask round\b/, "🗣️"],
  [/^Look for a supplier/, "🔍"],
  [/^Hire a fixer/, "🕴️"],
  // Crew.
  [/^Hire\b/, "✍️"],
  [/^Keep\b/, "✅"],
  [/^Leave it vacant/, "➖"],
  [/^Start training/, "🎓"],
  // The ship.
  [/^Order the refit/, "🛠️"],
  [/^Shipyard repairs/, "🔧"],
  // Files and games.
  [/^Save game/, "💾"],
  [/^Load\b/, "📂"],
  [/^Start a new game/, "🆕"],
];

/** The icon for an action button's label, or null for none. */
export function actIcon(label: string): string | null {
  const text = label.replace(/^●\s*/, "").trim();
  return ICONS.find(([re]) => re.test(text))?.[1] ?? null;
}

/** Give a big action button its icon, unless it names its own. */
function mark(b: HTMLButtonElement): void {
  if (b.dataset.icon !== undefined) return;
  // The label, without the parts after it (a combat action's detail).
  const label = (b.firstChild?.nodeType === Node.TEXT_NODE ? b.firstChild.textContent : b.textContent) ?? "";
  const icon = actIcon(label);
  if (icon) b.dataset.icon = icon;
}

/** Icons on every big action button in `root`, now and as panels are drawn. */
export function watchActIcons(root: HTMLElement): void {
  const all = (el: Element) => {
    if (el instanceof HTMLButtonElement && el.classList.contains("act")) mark(el);
    el.querySelectorAll<HTMLButtonElement>("button.act").forEach(mark);
  };
  all(root);
  new MutationObserver((records) => {
    for (const r of records) for (const n of r.addedNodes) if (n instanceof Element) all(n);
  }).observe(root, { childList: true, subtree: true });
}
