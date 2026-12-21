// Mirrors the Regenerative Futures Toolkit from Airtable into the portfolio.
// Airtable stays the master copy while both run side by side, so this only
// ever reads from Airtable. Nothing about students is sent there.

export type Attachment = { id: string; url: string; filename?: string; type?: string };
export type AirtableRecord = { id: string; fields: Record<string, unknown> };

// Skill domains for each category, used by the optional skills view.
export const CATEGORY_DOMAINS: Record<string, string[]> = {
  "Relational Observation":                     ["indigenous", "earth-systems", "creative"],
  "Systems Thinking":                           ["earth-systems"],
  "Speculative Futures":                        ["creative", "earth-systems"],
  "Participatory Design":                       ["design", "indigenous", "governance"],
  "Policy & Governance":                        ["governance", "economics", "technology"],
  "Collaborative Enquiry":                      ["indigenous", "governance"],
  "Positionality Practice":                     ["indigenous", "earth-systems"],
  "Place-Based Engagement":                     ["earth-systems", "indigenous"],
  "Regenerative Design":                        ["design", "earth-systems", "indigenous"],
  "Circular Design":                            ["design", "earth-systems"],
  "The Regenerative Design Decision Evaluator": ["design", "economics"],
  "Speculative Storytelling":                   ["creative", "earth-systems"],
  "Interdisciplinary Practices":                ["earth-systems", "leadership"],
  "Collective Noticing":                        ["indigenous"],
};

/** Text from a plain, lookup, rollup or AI field. */
export function text(value: unknown): string | null {
  if (value == null) return null;
  if (typeof value === "string") return value.trim() || null;
  if (Array.isArray(value)) return text(value[0]);
  if (typeof value === "object" && "value" in value) return text((value as { value: unknown }).value);
  return null;
}

export function strings(value: unknown): string[] {
  const list = Array.isArray(value) ? value : value == null ? [] : [value];
  return [...new Set(list.map((v) => text(v)).filter((v): v is string => !!v))];
}

export function attachments(value: unknown): Attachment[] {
  if (!Array.isArray(value)) return [];
  return value.filter(
    (a): a is Attachment => !!a && typeof a === "object" && typeof a.id === "string" && typeof a.url === "string",
  );
}

/** Storage path for an attachment. The attachment id makes it stable. */
export function storagePath(folder: string, recordId: string, a: Attachment): string {
  const name = (a.filename ?? "file").replace(/[^A-Za-z0-9._-]+/g, "-").slice(-80);
  return `${folder}/${recordId}/${a.id}-${name}`;
}

export type MethodFields = {
  airtable_id: string;
  title: string;
  category: string;
  categories: string[];
  description: string | null;
  purpose: string | null;
  summary: string | null;
  suggested_use: string | null;
  contributor_names: string[];
  resource_url: string | null;
  skill_domain_ids: string[];
  review_status: string;
  image: Attachment | null;
  documents: Attachment[];
};

export function mapMethod(r: AirtableRecord): MethodFields | null {
  const f = r.fields;
  const title = text(f["Title"]);
  if (!title) return null;
  const categories = strings(f["Primary Category Name"]);
  const category = categories[0] ?? "Uncategorised";
  const resourceUrl = (text(f["Resource URLs"]) ?? "").split("\n")[0].trim() || null;
  const review = text(f["First Review Status"])?.split(",")[0].trim();
  const image = attachments(f["Visual Example"])[0] ?? attachments(f["AI Visual Example"])[0] ?? null;
  return {
    airtable_id: r.id,
    title,
    category,
    categories: categories.length > 0 ? categories : [category],
    description: text(f["Description"]),
    purpose: text(f["Purpose"]),
    summary: text(f["Summary (AI Generated)"]),
    suggested_use: text(f["Suggested Educational Use (AI)"]),
    contributor_names: strings(f["Contributor"]).flatMap((c) => c.split(/\s*[,;]\s*/)).filter(Boolean),
    resource_url: resourceUrl,
    skill_domain_ids: [...new Set(categories.flatMap((c) => CATEGORY_DOMAINS[c] ?? []))],
    review_status: review ? review.toLowerCase() : "unreviewed",
    image,
    documents: attachments(f["Documentation Link"]),
  };
}

export type CategoryFields = {
  airtable_id: string;
  name: string;
  description: string | null;
  active: boolean;
  image: Attachment | null;
};

export function mapCategory(r: AirtableRecord): CategoryFields | null {
  const f = r.fields;
  const name = text(f["Category Name"]);
  if (!name) return null;
  return {
    airtable_id: r.id,
    name,
    description: text(f["Description"]),
    active: f["Active"] === true,
    image: attachments(f["Category Image"])[0] ?? attachments(f["Icon"])[0] ?? null,
  };
}
