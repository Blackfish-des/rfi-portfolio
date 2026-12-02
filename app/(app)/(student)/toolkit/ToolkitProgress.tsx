"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { ChevronDown, ChevronRight, ExternalLink, Clock } from "lucide-react";
import { MASTERY_LEVELS, levelLabel } from "@/lib/toolkit";
import { setMethodLevel, requestMethodLevel, withdrawMethodLevelRequest } from "@/app/actions/toolkit";

type Request = {
  id: string;
  level: number;
  note: string;
  status: string;
  created_at: string;
  decided_at: string | null;
  decision_note: string | null;
};

export type MethodRow = {
  id: string;
  title: string;
  categories: string[];
  description: string | null;
  purpose: string | null;
  resourceUrl: string | null;
  level: number | null;
  entries: { id: string; title: string; entry_date: string }[];
  pending: Request | null;
  lastDecision: Request | null;
};

const fmt = (d: string) =>
  new Date(d).toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" });

function Pips({ level }: { level: number | null }) {
  return (
    <div className="flex gap-0.5" aria-label={levelLabel(level)}>
      {[1, 2, 3, 4].map((l) => (
        <span
          key={l}
          className={`w-4 h-1.5 rounded-full ${level !== null && l <= level ? "bg-[#000054]" : "bg-gray-200"}`}
        />
      ))}
    </div>
  );
}

export default function ToolkitProgress({
  categories,
  methods,
}: {
  categories: string[];
  methods: MethodRow[];
}) {
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [activeMethod, setActiveMethod] = useState<string | null>(null);

  function toggle(cat: string) {
    setOpen((prev) => {
      const next = new Set(prev);
      if (next.has(cat)) next.delete(cat);
      else next.add(cat);
      return next;
    });
  }

  return (
    <div className="space-y-3">
      {categories.map((cat) => {
        const inCat = methods.filter((m) => m.categories.includes(cat));
        const started = inCat.filter((m) => m.level !== null).length;
        const isOpen = open.has(cat);
        return (
          <div key={cat} className="bg-white rounded-xl border border-gray-200 overflow-hidden">
            <button
              onClick={() => toggle(cat)}
              className="w-full flex items-center gap-3 px-5 py-3 hover:bg-gray-50 text-left"
            >
              {isOpen ? <ChevronDown size={14} className="text-gray-400" /> : <ChevronRight size={14} className="text-gray-400" />}
              <span className="text-sm font-medium text-gray-900 flex-1">{cat}</span>
              <span className="text-xs text-gray-500">{started} of {inCat.length} started</span>
              <span className="w-24 h-1.5 rounded-full bg-gray-100 overflow-hidden">
                <span
                  className="block h-full bg-[#000054]"
                  style={{ width: `${inCat.length ? (started / inCat.length) * 100 : 0}%` }}
                />
              </span>
            </button>

            {isOpen && (
              <div className="divide-y divide-gray-50 border-t border-gray-100">
                {inCat.map((m) => (
                  <MethodItem
                    key={m.id}
                    method={m}
                    active={activeMethod === m.id}
                    onToggle={() => setActiveMethod(activeMethod === m.id ? null : m.id)}
                  />
                ))}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

function MethodItem({
  method: m,
  active,
  onToggle,
}: {
  method: MethodRow;
  active: boolean;
  onToggle: () => void;
}) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const nextRequestLevel = (m.level ?? 0) >= 3 ? 4 : 3;
  const [requestLevel, setRequestLevel] = useState<3 | 4>(nextRequestLevel as 3 | 4);
  const [note, setNote] = useState("");
  const [chosen, setChosen] = useState<Set<string>>(new Set());

  const staffConfirmed = (m.level ?? 0) >= 3;

  function run(action: () => Promise<{ ok: boolean; error?: string }>, after?: () => void) {
    setError(null);
    startTransition(async () => {
      const res = await action();
      if (!res.ok) setError(res.error ?? "Something went wrong");
      else after?.();
    });
  }

  return (
    <div className="px-5 py-3">
      <button onClick={onToggle} className="w-full flex items-center gap-3 text-left">
        <span className="text-sm text-gray-800 flex-1">{m.title}</span>
        {m.pending && (
          <span className="inline-flex items-center gap-1 text-xs text-amber-700 bg-amber-50 px-2 py-0.5 rounded">
            <Clock size={11} /> {levelLabel(m.pending.level)} under review
          </span>
        )}
        <span className="text-xs text-gray-400">
          {m.entries.length} entr{m.entries.length === 1 ? "y" : "ies"}
        </span>
        <Pips level={m.level} />
        <span className="text-xs font-medium text-[#000054] w-20 text-right">{levelLabel(m.level)}</span>
      </button>

      {active && (
        <div className="mt-3 space-y-4 text-sm">
          {(m.description || m.purpose || m.resourceUrl) && (
            <div className="text-xs text-gray-500 space-y-1 leading-relaxed">
              {m.description && <p>{m.description}</p>}
              {m.purpose && <p><span className="font-medium text-gray-600">Purpose: </span>{m.purpose}</p>}
              {m.resourceUrl && (
                <a href={m.resourceUrl} target="_blank" rel="noopener noreferrer"
                   className="inline-flex items-center gap-1 text-[#000054] hover:underline">
                  <ExternalLink size={10} /> View resource
                </a>
              )}
            </div>
          )}

          {m.entries.length > 0 && (
            <div>
              <p className="text-xs font-medium text-gray-600 mb-1">Journal entries using this method</p>
              <div className="flex flex-wrap gap-1.5">
                {m.entries.map((e) => (
                  <Link key={e.id} href={`/journal/${e.id}`}
                        className="text-xs text-gray-600 bg-gray-50 hover:bg-gray-100 rounded px-2 py-0.5">
                    {fmt(e.entry_date)} · {e.title}
                  </Link>
                ))}
              </div>
            </div>
          )}

          {/* Levels students set themselves */}
          {!staffConfirmed && (
            <div>
              <p className="text-xs font-medium text-gray-600 mb-1.5">Set your level</p>
              <div className="flex flex-wrap gap-2">
                {MASTERY_LEVELS.filter((l) => !l.confirmedByStaff).map((l) => (
                  <button
                    key={l.level}
                    disabled={pending}
                    onClick={() => run(() => setMethodLevel(m.id, l.level as 1 | 2))}
                    className={`text-xs px-3 py-1.5 rounded-lg border ${
                      m.level === l.level
                        ? "bg-[#000054] text-white border-[#000054]"
                        : "border-gray-200 text-gray-700 hover:bg-gray-50"
                    }`}
                    title={l.description}
                  >
                    {l.label}
                  </button>
                ))}
                {m.level !== null && (
                  <button
                    disabled={pending}
                    onClick={() => run(() => setMethodLevel(m.id, null))}
                    className="text-xs px-3 py-1.5 text-gray-400 hover:text-gray-600"
                  >
                    Clear
                  </button>
                )}
              </div>
            </div>
          )}

          {m.lastDecision?.status === "declined" && !m.pending && (
            <div className="text-xs bg-gray-50 border border-gray-100 rounded-lg p-3">
              <p className="font-medium text-gray-700">
                {levelLabel(m.lastDecision.level)} not confirmed yet ({fmt(m.lastDecision.decided_at ?? m.lastDecision.created_at)})
              </p>
              {m.lastDecision.decision_note && <p className="text-gray-500 mt-1">{m.lastDecision.decision_note}</p>}
            </div>
          )}

          {/* Staff-confirmed levels */}
          {m.pending ? (
            <div className="text-xs bg-amber-50 border border-amber-100 rounded-lg p-3 space-y-2">
              <p className="text-amber-800">
                You asked for <strong>{levelLabel(m.pending.level)}</strong> on {fmt(m.pending.created_at)}. Staff can see
                your note and the entries you attached until they decide.
              </p>
              <button
                disabled={pending}
                onClick={() => run(() => withdrawMethodLevelRequest(m.pending!.id))}
                className="text-amber-800 underline"
              >
                Withdraw request
              </button>
            </div>
          ) : (m.level ?? 0) < 4 && (
            <div className="border border-gray-100 rounded-lg p-3 space-y-2">
              <p className="text-xs font-medium text-gray-600">Ask staff to confirm a higher level</p>
              {m.entries.length === 0 ? (
                <p className="text-xs text-gray-400">
                  Tag this method in a journal entry first. Staff confirm Adapted and Led from the entries you attach.
                </p>
              ) : (
                <>
                  <div className="flex gap-2">
                    {MASTERY_LEVELS.filter((l) => l.confirmedByStaff && l.level > (m.level ?? 0)).map((l) => (
                      <button
                        key={l.level}
                        onClick={() => setRequestLevel(l.level as 3 | 4)}
                        className={`text-xs px-3 py-1.5 rounded-lg border ${
                          requestLevel === l.level
                            ? "bg-[#000054] text-white border-[#000054]"
                            : "border-gray-200 text-gray-700 hover:bg-gray-50"
                        }`}
                        title={l.description}
                      >
                        {l.label}
                      </button>
                    ))}
                  </div>
                  <textarea
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    rows={3}
                    placeholder={requestLevel === 3
                      ? "How did you change this method for a new context, and why?"
                      : "Where did you lead or teach this method, and what happened?"}
                    className="w-full text-xs border border-gray-200 rounded-lg px-2.5 py-1.5 focus:outline-none focus:ring-1 focus:ring-gray-300"
                  />
                  <div>
                    <p className="text-xs text-gray-500 mb-1">
                      Attach evidence. Staff see only the entries you tick, and only while the request is open.
                    </p>
                    {m.entries.map((e) => (
                      <label key={e.id} className="flex items-center gap-2 text-xs text-gray-700 py-0.5">
                        <input
                          type="checkbox"
                          checked={chosen.has(e.id)}
                          onChange={() => setChosen((prev) => {
                            const next = new Set(prev);
                            if (next.has(e.id)) next.delete(e.id);
                            else next.add(e.id);
                            return next;
                          })}
                        />
                        {fmt(e.entry_date)} · {e.title}
                      </label>
                    ))}
                  </div>
                  <button
                    disabled={pending || !note.trim() || chosen.size === 0}
                    onClick={() => run(
                      () => requestMethodLevel(m.id, requestLevel, note, [...chosen]),
                      () => { setNote(""); setChosen(new Set()); },
                    )}
                    className="text-xs font-medium bg-[#000054] text-white px-3 py-1.5 rounded-lg disabled:opacity-40"
                  >
                    Send for review
                  </button>
                </>
              )}
            </div>
          )}

          {error && <p className="text-xs text-red-600">{error}</p>}
        </div>
      )}
    </div>
  );
}
