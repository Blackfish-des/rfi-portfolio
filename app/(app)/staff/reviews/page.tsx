import { createClient } from "@/lib/supabase/server";
import { notFound, redirect } from "next/navigation";
import { levelLabel } from "@/lib/toolkit";
import { tiptapToBlocks } from "@/lib/tiptap-text";
import DecisionForm from "./DecisionForm";

const fmt = (d: string) =>
  new Date(d).toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" });

export default async function StaffReviewsPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/auth/login");

  const { data: isStaff } = await supabase.rpc("is_staff");
  if (!isStaff) notFound();

  const { data: queue, error } = await supabase.rpc("list_pending_method_level_requests");
  if (error) throw new Error(error.message);

  const evidence = await Promise.all(
    (queue ?? []).map(async (r) => {
      const { data } = await supabase.rpc("get_method_level_evidence", { p_request_id: r.id });
      return data ?? [];
    }),
  );

  return (
    <div className="p-8 max-w-4xl">
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-[#000054]">Method level reviews</h1>
        <p className="text-sm text-gray-500 mt-1">
          Students ask for Adapted or Led and attach the entries that show it. You see those entries only
          while the request is open.
        </p>
      </div>

      {(queue ?? []).length === 0 ? (
        <div className="bg-white rounded-xl border border-gray-200 p-12 text-center text-sm text-gray-500">
          No requests waiting.
        </div>
      ) : (
        <div className="space-y-4">
          {(queue ?? []).map((r, i) => (
            <div key={r.id} className="bg-white rounded-xl border border-gray-200 p-5 space-y-4">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="text-sm font-semibold text-gray-900">
                    {r.student_name} · {r.method_title}
                  </p>
                  <p className="text-xs text-gray-500 mt-0.5">
                    Asks for <strong>{levelLabel(r.level)}</strong>, currently {levelLabel(r.current_level)} ·
                    sent {fmt(r.created_at)}
                  </p>
                </div>
              </div>

              <div className="text-sm text-gray-700 bg-gray-50 rounded-lg p-3 whitespace-pre-wrap">{r.note}</div>

              <div className="space-y-3">
                <p className="text-xs font-medium text-gray-600">
                  Evidence ({evidence[i].length} of {r.evidence_count} still available)
                </p>
                {evidence[i].map((e) => (
                  <details key={e.entry_id} className="border border-gray-100 rounded-lg">
                    <summary className="px-3 py-2 text-xs text-gray-700 cursor-pointer">
                      {fmt(e.entry_date)} · {e.title}
                    </summary>
                    <div className="px-3 pb-3 space-y-2 text-xs text-gray-600 leading-relaxed">
                      {e.adaptation_note && (
                        <p><span className="font-medium">How they used the method: </span>{e.adaptation_note}</p>
                      )}
                      {tiptapToBlocks(e.content).map((b, j) => (
                        <p key={j} className="whitespace-pre-wrap">{b}</p>
                      ))}
                    </div>
                  </details>
                ))}
              </div>

              <DecisionForm requestId={r.id} />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
