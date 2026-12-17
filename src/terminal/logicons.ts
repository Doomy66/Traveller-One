/**
 * An icon for each line of the ship's log, by the kind of thing it records,
 * read from its wording, so lines logged before there were icons get one too.
 * The first kind whose pattern matches wins.
 */
const KINDS: { icon: string; label: string; test: RegExp }[] = [
  { icon: "🚀", label: "The ship", test: /^Bought (a new|an? \d+-year-old)|repossessed|ship's story ends/i },
  { icon: "⚖️", label: "The law", test: /police|customs|court|smuggl|exiled|prison|fixer|black market|contraband|port authority|black list/i },
  { icon: "🛒", label: "Trade", test: /^(Bought|Sold|Handed in) \d/ },
  { icon: "🧳", label: "Passengers", test: /passenger|^Boarded|disembark|revived/i },
  { icon: "📦", label: "Freight and mail", test: /^(Loaded|Delivered|Dumped)\b|freight|\bmail\b/i },
  { icon: "📡", label: "Traffic control", test: /traffic control/i },
  { icon: "🔭", label: "Encounter", test: /sighted|distress|salvag|collision|solar flare|shadowed|hailed|escape pod|cargo pod|derelict|wreck|survivors/i },
  { icon: "💳", label: "Money", test: /mortgage|salar|wage|\bpaid\b|^Paid|berthing|refinanc|bank|pay day/i },
  { icon: "⛽", label: "Fuel", test: /fuel|refin|skimm/i },
  { icon: "🔧", label: "Maintenance and repairs", test: /maintenance|repair|overhaul|fault|spare parts|patched|hull point/i },
  { icon: "🧭", label: "Travel", test: /jump|landing|landed|docked|emerged|arrived|plotted|course|undock|lift(ed)? off|orbit/i },
  { icon: "👤", label: "Crew", test: /crew|hired|walked off|joined|signed on|left the ship|let go|retired/i },
];

/** The icon for a log line's text (without its date), and what it stands for. */
export function logKind(text: string): { icon: string; label: string } {
  return KINDS.find((k) => k.test.test(text)) ?? { icon: "•", label: "Other" };
}

/** A log line as HTML: its date, its icon, then what happened. */
export function logLine(line: string, esc: (s: string) => string): string {
  const m = /^(\S+) (.*)$/.exec(line);
  if (!m) return `<li>${esc(line)}</li>`;
  const k = logKind(m[2]!);
  return `<li><span class="m">${esc(m[1]!)}</span> <span class="ico" title="${k.label}">${k.icon}</span> ${esc(m[2]!)}</li>`;
}
