"use client";

import { useState, useTransition } from "react";
import { decideMethodLevelRequest } from "@/app/actions/toolkit";

export default function DecisionForm({ requestId }: { requestId: string }) {
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function decide(confirm: boolean) {
    setError(null);
    startTransition(async () => {
      const res = await decideMethodLevelRequest(requestId, confirm, note);
      if (!res.ok) setError(res.error);
    });
  }

  return (
    <div className="space-y-2 border-t border-gray-100 pt-3">
      <textarea
        value={note}
        onChange={(e) => setNote(e.target.value)}
        rows={2}
        placeholder="Feedback for the student. Required if you decline."
        className="w-full text-xs border border-gray-200 rounded-lg px-2.5 py-1.5 focus:outline-none focus:ring-1 focus:ring-gray-300"
      />
      <div className="flex gap-2">
        <button
          disabled={pending}
          onClick={() => decide(true)}
          className="text-xs font-medium bg-[#000054] text-white px-3 py-1.5 rounded-lg disabled:opacity-40"
        >
          Confirm
        </button>
        <button
          disabled={pending || !note.trim()}
          onClick={() => decide(false)}
          className="text-xs font-medium border border-gray-200 text-gray-700 px-3 py-1.5 rounded-lg disabled:opacity-40"
        >
          Not yet
        </button>
      </div>
      {error && <p className="text-xs text-red-600">{error}</p>}
    </div>
  );
}
