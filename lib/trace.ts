// AI use notes are saved by the journal's AI use panel as JSON with one key
// per TRACE field. Older notes may be plain text.

const FIELDS = [
  ["t", "Tool"],
  ["r", "Rationale & Role"],
  ["a", "Assessment of Output"],
  ["c", "Critical Evaluation"],
  ["e", "Ethical Considerations"],
] as const;

export function traceRows(raw: string | null): { label: string; text: string }[] {
  if (!raw?.trim()) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (parsed && typeof parsed === "object" && "t" in parsed) {
      const notes = parsed as Record<string, unknown>;
      return FIELDS.map(([key, label]) => ({ label, text: String(notes[key] ?? "").trim() }))
        .filter((row) => row.text);
    }
  } catch {
    // Plain text, shown as it is.
  }
  return [{ label: "AI use", text: raw.trim() }];
}
