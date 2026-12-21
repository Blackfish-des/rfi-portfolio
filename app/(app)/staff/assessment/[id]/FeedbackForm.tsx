"use client";

import { useState, useTransition } from "react";
import { respondToSubmission } from "@/app/actions/assessment";

export default function FeedbackForm({ submissionId }: { submissionId: string }) {
  const [feedback, setFeedback] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        setError(null);
        startTransition(async () => {
          const res = await respondToSubmission(submissionId, feedback);
          if (!res.ok) setError(res.error);
        });
      }}
      className="bg-white rounded-xl border border-gray-200 p-5 space-y-3"
    >
      <label htmlFor="feedback" className="block text-sm font-medium text-gray-900">Feedback for the student</label>
      <textarea id="feedback" rows={6} value={feedback} onChange={(e) => setFeedback(e.target.value)}
        className="w-full text-sm border border-gray-300 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-[#000054]" />
      <div className="flex items-center gap-4">
        <button type="submit" disabled={pending || !feedback.trim()}
          className="text-sm font-medium bg-[#000054] text-white px-4 py-2 rounded-lg disabled:opacity-40 shrink-0">
          {pending ? "Sending…" : "Send feedback"}
        </button>
        <p className="text-xs text-gray-500">You can&apos;t change it after sending.</p>
      </div>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
    </form>
  );
}
