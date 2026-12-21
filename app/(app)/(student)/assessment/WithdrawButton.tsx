"use client";

import { useState, useTransition } from "react";
import { withdrawSubmission } from "@/app/actions/assessment";

export default function WithdrawButton({ submissionId }: { submissionId: string }) {
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  return (
    <div className="text-right">
      <button
        disabled={pending}
        onClick={() => {
          setError(null);
          startTransition(async () => {
            const res = await withdrawSubmission(submissionId);
            if (!res.ok) setError(res.error);
          });
        }}
        className="text-xs font-medium border border-gray-300 text-gray-700 px-3 py-1.5 rounded-lg hover:bg-gray-50 disabled:opacity-40"
      >
        {pending ? "Withdrawing…" : "Withdraw"}
      </button>
      {error && <p role="alert" className="text-xs text-red-700 mt-1">{error}</p>}
    </div>
  );
}
