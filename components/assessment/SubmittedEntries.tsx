import { SKILL_LEVELS } from "@/lib/rfi-skills";
import { tiptapToBlocks } from "@/lib/tiptap-text";
import { traceRows } from "@/lib/trace";
import type { Database } from "@/types/database";

type Entry = Database["public"]["Tables"]["submission_entries"]["Row"];
type Skill = { skill_name: string; dreyfus_level: number; reflection: string | null };
type Method = { method_name: string; adaptation_note: string | null };

const fmt = (d: string) =>
  new Date(d).toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" });

export default function SubmittedEntries({ entries, open = false }: { entries: Entry[]; open?: boolean }) {
  return (
    <div className="space-y-3">
      {entries.map((e) => {
        const skills = e.skills as unknown as Skill[];
        const methods = e.methods as unknown as Method[];
        const trace = traceRows(e.ai_use_notes);
        const blocks = tiptapToBlocks(e.content);
        return (
          <details key={e.position} open={open} className="border border-gray-200 rounded-lg bg-white">
            <summary className="px-4 py-3 text-sm font-medium text-gray-900 cursor-pointer">
              {e.title}
              <span className="text-xs font-normal text-gray-500 ml-2">{fmt(e.entry_date)}</span>
            </summary>
            <div className="px-4 pb-4 space-y-4 text-sm text-gray-700 leading-relaxed">
              <div className="space-y-2">
                {blocks.length > 0
                  ? blocks.map((b, i) => <p key={i} className="whitespace-pre-wrap">{b}</p>)
                  : <p className="text-gray-500">This entry has no text.</p>}
              </div>
              {skills.length > 0 && (
                <Section title="Skills">
                  {skills.map((s, i) => (
                    <p key={i}>
                      {s.skill_name}: {SKILL_LEVELS.find((l) => l.level === s.dreyfus_level)?.label ?? s.dreyfus_level}
                      {s.reflection && <span className="text-gray-500"> — {s.reflection}</span>}
                    </p>
                  ))}
                </Section>
              )}
              {methods.length > 0 && (
                <Section title="Methods">
                  {methods.map((m, i) => (
                    <p key={i}>
                      {m.method_name}
                      {m.adaptation_note && <span className="text-gray-500"> — {m.adaptation_note}</span>}
                    </p>
                  ))}
                </Section>
              )}
              <Section title="AI use (TRACE)">
                {trace.length > 0
                  ? trace.map((t) => (
                      <p key={t.label} className="whitespace-pre-wrap">
                        <span className="font-medium">{t.label}: </span>{t.text}
                      </p>
                    ))
                  : <p className="text-gray-500">Nothing recorded for this entry.</p>}
              </Section>
            </div>
          </details>
        );
      })}
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="border-t border-gray-100 pt-3 space-y-1 text-xs">
      <h3 className="font-semibold text-gray-600">{title}</h3>
      {children}
    </div>
  );
}
