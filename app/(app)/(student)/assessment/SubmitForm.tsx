"use client";

import { useState, useTransition } from "react";
import { submitForAssessment } from "@/app/actions/assessment";

export type EntryOption = { id: string; title: string; entry_date: string; course_title: string | null };

const fmt = (d: string) =>
  new Date(d).toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" });

export default function SubmitForm({ entries, courses }: { entries: EntryOption[]; courses: string[] }) {
  const [course, setCourse] = useState("");
  const [statement, setStatement] = useState("");
  const [chosen, setChosen] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  // Entries from the named course come first; work from any course can be used.
  const inCourse = (e: EntryOption) =>
    !!course.trim() && e.course_title?.trim().toLowerCase() === course.trim().toLowerCase();
  const sorted = [...entries].sort((a, b) => Number(inCourse(b)) - Number(inCourse(a)));

  function toggle(id: string) {
    setChosen((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    startTransition(async () => {
      const res = await submitForAssessment(course, statement, chosen);
      if (!res.ok) { setError(res.error); return; }
      setCourse(""); setStatement(""); setChosen([]);
    });
  }

  const ready = course.trim() && statement.trim() && chosen.length > 0;
  const field = "w-full text-sm border border-gray-300 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-[#000054]";

  return (
    <form onSubmit={submit} className="bg-white rounded-xl border border-gray-200 p-6 space-y-5">
      <div>
        <label htmlFor="course" className="block text-sm font-medium text-gray-900 mb-1">Course</label>
        <input id="course" list="course-titles" value={course} maxLength={200}
          onChange={(e) => setCourse(e.target.value)} className={field} />
        <datalist id="course-titles">{courses.map((c) => <option key={c} value={c} />)}</datalist>
      </div>

      <fieldset>
        <legend className="text-sm font-medium text-gray-900">Journal entries</legend>
        <p className="text-xs text-gray-500 mb-2">Work from any course can count. Staff read them in the order you tick them.</p>
        <div className="border border-gray-200 rounded-lg divide-y divide-gray-100 max-h-72 overflow-y-auto">
          {sorted.map((e) => {
            const place = chosen.indexOf(e.id);
            return (
              <label key={e.id} className="flex items-start gap-3 px-3 py-2.5 cursor-pointer hover:bg-gray-50">
                <input type="checkbox" checked={place >= 0} onChange={() => toggle(e.id)} className="mt-1 accent-[#000054]" />
                <span className="flex-1 min-w-0">
                  <span className="block text-sm text-gray-900">{e.title}</span>
                  <span className="block text-xs text-gray-500">
                    {fmt(e.entry_date)}{e.course_title ? ` · ${e.course_title}` : ""}
                  </span>
                </span>
                {place >= 0 && <span className="text-xs font-medium text-[#000054]">{place + 1}</span>}
              </label>
            );
          })}
        </div>
      </fieldset>

      <div>
        <label htmlFor="statement" className="block text-sm font-medium text-gray-900 mb-1">What does this work show?</label>
        <textarea id="statement" rows={5} value={statement} maxLength={5000}
          onChange={(e) => setStatement(e.target.value)} className={field} />
      </div>

      <div className="flex items-center gap-4">
        <button type="submit" disabled={pending || !ready}
          className="text-sm font-medium bg-[#000054] text-white px-4 py-2 rounded-lg disabled:opacity-40 shrink-0">
          {pending ? "Submitting…" : "Submit for assessment"}
        </button>
        <p className="text-xs text-gray-500">
          Staff get a copy of these entries as they are now, including AI use notes. Later edits won&apos;t change it.
        </p>
      </div>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
    </form>
  );
}
