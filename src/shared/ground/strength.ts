/**
 * How strong a party we could send out on foot, as somebody offering a job on foot sizes us up (the user's pick 1a,
 * 25 December 2026): how many could go, how well they shoot or fight, and what they have on and in hand.
 */
import type { CrewMember } from "../crew";
import type { GameState } from "../game";
import { SHIP } from "../ship";
import type { Grade } from "../sitejobs";
import { armouryTons, issue } from "./locker";
import { armourOf, CLOTH, weaponOf, type Kit } from "./kit";
import { badlyHurt, builtIn, skillWith, trained } from "./people";
import { canGo } from "./practice";

/**
 * The most who are counted: a party's worth. Few ships have as many who can fight, so only those who can are counted (trained):
 * the user's, 28 December 2026, a ship without marines may have four.
 */
export const PARTY = 8;
/** One of them: 1 is skill 0 with a rifle and no armour. The best of what they carry, with the armour to stay on their feet. */
export function worthOf(m: Parameters<typeof builtIn>[0], kit: Kit): number {
  const claws = builtIn(m, kit.armour), arms = [...kit.arms.map((c) => c.weapon), ...(claws ? [claws] : [])].map((id) => { const w = weaponOf(id), d = w.damage, hurt = d ? (d.destructive ? 35 * d.n : d.n * 3.5 + d.plus) + Math.min(w.traits.ap ?? 0, CLOTH) : 0, l = skillWith(m, id); return (hurt / 10.5) * (l < 0 ? 0.3 : 1 + l * 0.6) * (w.range ? 1 : 0.6); });
  return Math.sqrt(Math.max(0.1, ...arms) * (1 + (armourOf(kit.armour)?.protection ?? 0) / 5));
}
/** A party's strength: numbers count for more than each of them alone, as they do in a fight. */
export const strengthOf = (each: readonly number[]): number => { const top = [...each].sort((a, b) => b - a).slice(0, PARTY); return top.reduce((t, x) => t + x, 0) * Math.sqrt(top.length); };
/** The strength from which each grade of job is a fair match (tuned on hundreds of fights: docs/ground-combat.md). */
const FROM: readonly number[] = [0, 12, 40, 85];
export const levelFor = (strength: number): Grade => FROM.reduce<Grade>((a, x, i) => (strength >= x ? (i as Grade) : a), 0);
/** Those we would send, the strongest first, no more than a party; somebody has to stay with the ship. `airless`: nobody without air to breathe, where they are going. */
export function wouldSend(g: GameState, crew: readonly CrewMember[], airless = false, corridors = false): { m: CrewMember; worth: number }[] {
  const able = canGo(crew).filter(trained), had = issue(g.ship.locker, crew, SHIP.tl, armouryTons(), able, airless, corridors).of, aboard = crew.filter((m) => !m.dead && !m.away).length;
  return able.filter((m) => !airless || armourOf(had.get(m)!.kit.armour)?.sealed).map((m) => ({ m, worth: worthOf(m, had.get(m)!.kit) })).sort((a, b) => Number(badlyHurt(a.m)) - Number(badlyHurt(b.m)) || b.worth - a.worth).slice(0, Math.min(PARTY, Math.max(1, aboard - 1)));
}
/** The grade of job our people are a match for now. */
export const jobLevel = (g: GameState, crew: readonly CrewMember[]): Grade => levelFor(strengthOf(wouldSend(g, crew).map((x) => x.worth)));
