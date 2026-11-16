/**
 * Who does what aboard. Placeholders until the crew comes from
 * Traveller-Char-Gen: one astrogator and one engineer with modest skills.
 */
export interface CrewMember {
  name: string;
  /** Skill levels by name, as Char-Gen writes them. */
  skills: Record<string, number>;
  /** Characteristic DMs. */
  dm: { EDU: number; INT: number };
}

export const CREW: { astrogator: CrewMember; engineer: CrewMember } = {
  astrogator: { name: "Astrogator (placeholder)", skills: { Astrogation: 1 }, dm: { EDU: 1, INT: 0 } },
  engineer: { name: "Engineer (placeholder)", skills: { "Engineer (J-drive)": 1 }, dm: { EDU: 0, INT: 0 } },
};
