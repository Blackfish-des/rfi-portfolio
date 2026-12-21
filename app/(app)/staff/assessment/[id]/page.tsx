import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import SubmittedEntries from "@/components/assessment/SubmittedEntries";
import FeedbackForm from "./FeedbackForm";

const fmt = (d: string) =>
  new Date(d).toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" });

export default async function StaffSubmissionPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/auth/login");
  const { data: isStaff } = await supabase.rpc("is_staff");
  if (!isStaff) notFound();

  const [{ data: list }, { data: submission }] = await Promise.all([
    supabase.rpc("list_submissions"),
    supabase.from("submissions").select("*, submission_entries(*)").eq("id", id).maybeSingle(),
  ]);
  const summary = (list ?? []).find((s) => s.id === id);
  if (!summary || !submission) notFound();

  return (
    <div className="p-8 max-w-3xl space-y-6">
      <div>
        <Link href="/staff/assessment" className="text-xs text-gray-600 hover:underline">← All submissions</Link>
        <h1 className="text-2xl font-bold text-[#000054] mt-3">{summary.student_name}</h1>
        <p className="text-sm text-gray-600 mt-1">{submission.course_title} · submitted {fmt(submission.submitted_at)}</p>
      </div>
      <section>
        <h2 className="text-sm font-semibold text-gray-900 mb-1">What the student says this shows</h2>
        <p className="text-sm text-gray-700 whitespace-pre-wrap">{submission.statement}</p>
      </section>
      <SubmittedEntries open entries={[...submission.submission_entries].sort((a, b) => a.position - b.position)} />
      {submission.status === "submitted" ? (
        <FeedbackForm submissionId={submission.id} />
      ) : (
        <section className="bg-white rounded-xl border border-gray-200 p-5">
          <h2 className="text-sm font-semibold text-gray-900 mb-1">
            Feedback{submission.responded_at ? `, ${fmt(submission.responded_at)}` : ""}
          </h2>
          <p className="text-sm text-gray-700 whitespace-pre-wrap">{submission.feedback}</p>
        </section>
      )}
    </div>
  );
}
