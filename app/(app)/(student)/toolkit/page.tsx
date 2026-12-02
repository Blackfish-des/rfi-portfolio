import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import { MASTERY_LEVELS, sortCategories } from "@/lib/toolkit";
import ToolkitProgress, { type MethodRow } from "./ToolkitProgress";

export default async function ToolkitPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/auth/login");

  const { data: student } = await supabase
    .from("students").select("id").eq("auth_user_id", user.id).single();
  if (!student) redirect("/dashboard");

  const { data: portfolio } = await supabase
    .from("portfolios").select("id").eq("student_id", student.id).single();

  const [{ data: methods }, { data: levels }, { data: requests }, { data: entries }] = await Promise.all([
    supabase.from("methods")
      .select("id, title, category, categories, description, purpose, resource_url")
      .eq("published", true)
      .order("title"),
    supabase.from("method_levels").select("method_id, level"),
    supabase.from("method_level_requests")
      .select("id, method_id, level, note, status, created_at, decided_at, decision_note")
      .order("created_at", { ascending: false }),
    portfolio
      ? supabase.from("journal_entries").select("id, title, entry_date").eq("portfolio_id", portfolio.id)
      : Promise.resolve({ data: [] as { id: string; title: string; entry_date: string }[] }),
  ]);

  const entryIds = (entries ?? []).map((e) => e.id);
  const { data: tags } = entryIds.length > 0
    ? await supabase.from("entry_methods").select("entry_id, method_id").in("entry_id", entryIds)
    : { data: [] as { entry_id: string; method_id: string | null }[] };

  const entryById = new Map((entries ?? []).map((e) => [e.id, e]));
  const levelByMethod = new Map((levels ?? []).map((l) => [l.method_id, l.level]));

  const rows: MethodRow[] = (methods ?? []).map((m) => {
    const evidence = (tags ?? [])
      .filter((t) => t.method_id === m.id)
      .map((t) => entryById.get(t.entry_id))
      .filter((e): e is NonNullable<typeof e> => !!e)
      .sort((a, b) => b.entry_date.localeCompare(a.entry_date));
    const mine = (requests ?? []).filter((r) => r.method_id === m.id);
    return {
      id: m.id,
      title: m.title,
      categories: m.categories?.length ? m.categories : [m.category],
      description: m.description,
      purpose: m.purpose,
      resourceUrl: m.resource_url,
      level: levelByMethod.get(m.id) ?? null,
      entries: evidence,
      pending: mine.find((r) => r.status === "pending") ?? null,
      lastDecision: mine.find((r) => r.status === "confirmed" || r.status === "declined") ?? null,
    };
  });

  const categories = sortCategories(rows.flatMap((r) => r.categories));
  const counts = MASTERY_LEVELS.map((l) => ({
    ...l,
    count: rows.filter((r) => r.level === l.level).length,
  }));
  const started = rows.filter((r) => r.level !== null).length;
  const pendingCount = rows.filter((r) => r.pending).length;

  return (
    <div className="p-8 max-w-4xl">
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-[#000054]">Toolkit progress</h1>
        <p className="text-sm text-gray-500 mt-1">
          {started} of {rows.length} Regenerative Futures Toolkit methods started
          {pendingCount > 0 && ` · ${pendingCount} awaiting staff review`}
        </p>
      </div>

      <div className="grid grid-cols-4 gap-3 mb-8">
        {counts.map((c) => (
          <div key={c.level} className="bg-white rounded-xl border border-gray-200 p-4">
            <p className="text-2xl font-bold text-[#000054]">{c.count}</p>
            <p className="text-xs font-medium text-gray-700 mt-1">{c.label}</p>
            <p className="text-xs text-gray-400 mt-0.5 leading-snug">{c.description}</p>
            {c.confirmedByStaff && (
              <p className="text-[10px] uppercase tracking-wide text-gray-400 mt-2">Confirmed by staff</p>
            )}
          </div>
        ))}
      </div>

      <ToolkitProgress categories={categories} methods={rows} />
    </div>
  );
}
