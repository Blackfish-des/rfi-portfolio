import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import SubmittedEntries from "@/components/assessment/SubmittedEntries";
import SubmitForm from "./SubmitForm";
import WithdrawButton from "./WithdrawButton";

const fmt = (d: string) =>
  new Date(d).toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" });

export default async function AssessmentPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/auth/login");

  // The student layout has already sent anyone without a student record away.
  const { data: student } = await supabase
    .from("students").select("id").eq("auth_user_id", user.id).single();
  const { data: portfolio } = await supabase
    .from("portfolios").select("id").eq("student_id", student?.id ?? "").single();

  // Filter by student: someone who is also staff can read other people's.
  const [{ data: entries }, { data: submissions, error }] = await Promise.all([
    supabase.from("journal_entries").select("id, title, entry_date, course_title")
      .eq("portfolio_id", portfolio?.id ?? "").order("entry_date", { ascending: false }),
    supabase.from("submissions").select("*, submission_entries(*)")
      .eq("student_id", student?.id ?? "").neq("status", "withdrawn")
      .order("submitted_at", { ascending: false }),
  ]);
  if (error) throw new Error(error.message);

  const courses = [...new Set((entries ?? []).map((e) => e.course_title?.trim()).filter((c): c is string => !!c))].sort();

  return (
    <div className="p-8 max-w-3xl">
      <h1 className="text-2xl font-bold text-[#000054]">Assessment</h1>
      <p className="text-sm text-gray-600 mt-1 mb-6">
        Choose the work you want staff to assess for a course. They see only what you submit here.
      </p>

      {(entries ?? []).length > 0 ? (
        <SubmitForm entries={entries ?? []} courses={courses} />
      ) : (
        <div className="bg-white rounded-xl border border-gray-200 p-8 text-sm text-gray-600">
          You need a journal entry before you can submit.{" "}
          <Link href="/journal/new" className="font-medium text-[#000054] underline">Write one</Link>
        </div>
      )}

      {(submissions ?? []).length > 0 && (
        <section className="mt-10 space-y-4">
          <h2 className="text-lg font-semibold text-gray-900">Submitted</h2>
          {(submissions ?? []).map((s) => (
            <article key={s.id} className="bg-white rounded-xl border border-gray-200 p-5 space-y-4">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h3 className="text-sm font-semibold text-gray-900">{s.course_title}</h3>
                  <p className="text-xs text-gray-500 mt-0.5">
                    Submitted {fmt(s.submitted_at)}
                    {s.responded_at ? ` · Feedback received ${fmt(s.responded_at)}` : " · Waiting for staff"}
                  </p>
                </div>
                {s.status === "submitted" && <WithdrawButton submissionId={s.id} />}
              </div>
              {s.feedback && (
                <div className="bg-gray-50 rounded-lg p-4">
                  <h4 className="text-xs font-semibold text-gray-600 mb-1">Feedback</h4>
                  <p className="text-sm text-gray-800 whitespace-pre-wrap">{s.feedback}</p>
                </div>
              )}
              <p className="text-sm text-gray-700 whitespace-pre-wrap">{s.statement}</p>
              <SubmittedEntries entries={[...s.submission_entries].sort((a, b) => a.position - b.position)} />
            </article>
          ))}
        </section>
      )}
    </div>
  );
}
