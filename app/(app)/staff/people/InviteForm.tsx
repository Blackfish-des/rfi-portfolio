"use client";

import { useState, useTransition } from "react";
import { invitePerson, type InviteRole } from "@/app/actions/people";

export default function InviteForm() {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<InviteRole>("student");
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, startTransition] = useTransition();

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setMessage(null);
    startTransition(async () => {
      const res = await invitePerson(email, name, role);
      if (res.ok) {
        setMessage({ ok: true, text: `Invitation sent to ${email.trim()}.` });
        setName("");
        setEmail("");
      } else {
        setMessage({ ok: false, text: res.error });
      }
    });
  }

  return (
    <form onSubmit={submit} className="bg-white rounded-xl border border-gray-200 p-5 space-y-3">
      <p className="text-sm font-semibold text-gray-900">Invite someone</p>
      <div className="flex gap-2">
        {([
          ["student", "RFI student", "Gets a portfolio, journal and the library"],
          ["guest", "Guest", "Library only"],
        ] as const).map(([value, label, hint]) => (
          <button
            key={value}
            type="button"
            onClick={() => setRole(value)}
            className={`flex-1 text-left px-3 py-2 rounded-lg border ${
              role === value ? "border-[#000054] bg-[#000054]/5" : "border-gray-200 hover:bg-gray-50"
            }`}
          >
            <p className="text-sm font-medium text-gray-900">{label}</p>
            <p className="text-xs text-gray-500">{hint}</p>
          </button>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-3">
        <input
          required
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Name"
          className="text-sm border border-gray-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-[#000054]/20"
        />
        <input
          required
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="Email"
          className="text-sm border border-gray-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-[#000054]/20"
        />
      </div>
      <button
        disabled={pending}
        className="text-sm font-medium bg-[#000054] text-white px-4 py-2 rounded-lg disabled:opacity-40"
      >
        {pending ? "Sending…" : "Send invitation"}
      </button>
      {message && (
        <p className={`text-xs ${message.ok ? "text-green-700" : "text-red-600"}`}>{message.text}</p>
      )}
    </form>
  );
}
