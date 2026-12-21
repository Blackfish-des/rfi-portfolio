import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

const fmt = (d: string) =>
  new Date(d).toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" });

export default async function StaffAssessmentPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/auth/login");
  const { data: isStaff } = await supabase.rpc("is_staff");
  if (!isStaff) notFound();

  const { data, error } = await supabase.rpc("list_submissions");
  if (error) throw new Error(error.message);
  const groups = [
    { title: "Waiting for feedback", rows: (data ?? []).filter((s) => s.status === "submitted"), empty: "Nothing is waiting." },
    { title: "Feedback given", rows: (data ?? []).filter((s) => s.status === "responded"), empty: "None yet." },
  ];

  return (
    <div className="p-8 max-w-3xl">
      <h1 className="text-2xl font-bold text-[#000054]">Assessment</h1>
      <p className="text-sm text-gray-600 mt-1">Work students have chosen to put forward.</p>
      {groups.map((g) => (
        <section key={g.title} className="mt-8">
          <h2 className="text-lg font-semibold text-gray-900 mb-3">{g.title}</h2>
          {g.rows.length === 0 ? (
            <p className="text-sm text-gray-500">{g.empty}</p>
          ) : (
            <ul className="bg-white rounded-xl border border-gray-200 divide-y divide-gray-100">
              {g.rows.map((s) => (
                <li key={s.id}>
                  <Link href={`/staff/assessment/${s.id}`} className="flex items-center justify-between gap-4 px-5 py-4 hover:bg-gray-50">
                    <span>
                      <span className="block text-sm font-medium text-gray-900">{s.student_name}</span>
                      <span className="block text-xs text-gray-500 mt-0.5">
                        {s.course_title} · {s.entry_count} {s.entry_count === 1 ? "entry" : "entries"}
                      </span>
                    </span>
                    <span className="text-xs text-gray-500 shrink-0">{fmt(s.responded_at ?? s.submitted_at)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      ))}
    </div>
  );
}
