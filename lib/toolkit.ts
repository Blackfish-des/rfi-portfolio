// Regenerative Futures Toolkit: category order and the method mastery ladder.

// Preferred display order. Categories added in Airtable but not listed here
// appear after these, in alphabetical order.
export const CATEGORY_ORDER = [
  "Relational Observation",
  "Systems Thinking",
  "Speculative Futures",
  "Speculative Storytelling",
  "Participatory Design",
  "Collaborative Enquiry",
  "Collective Noticing",
  "Positionality Practice",
  "Place-Based Engagement",
  "Regenerative Design",
  "Circular Design",
  "The Regenerative Design Decision Evaluator",
  "Policy & Governance",
  "Interdisciplinary Practices",
];

export function sortCategories(categories: Iterable<string>): string[] {
  const rank = (c: string) => {
    const i = CATEGORY_ORDER.indexOf(c);
    return i === -1 ? CATEGORY_ORDER.length : i;
  };
  return [...new Set(categories)].sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
}

export type MasteryLevel = 1 | 2 | 3 | 4;

export const MASTERY_LEVELS: {
  level: MasteryLevel;
  label: string;
  description: string;
  confirmedByStaff: boolean;
}[] = [
  { level: 1, label: "Encountered", description: "Read about it or saw it demonstrated", confirmedByStaff: false },
  { level: 2, label: "Practised", description: "Used it in course work, following the guide", confirmedByStaff: false },
  { level: 3, label: "Adapted", description: "Changed it for a new context, with reasons", confirmedByStaff: true },
  { level: 4, label: "Led", description: "Facilitated it with others, or taught it", confirmedByStaff: true },
];

export function levelLabel(level: number | null | undefined): string {
  return MASTERY_LEVELS.find((l) => l.level === level)?.label ?? "Not started";
}
