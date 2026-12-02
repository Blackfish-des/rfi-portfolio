"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Search, X } from "lucide-react";
import { levelLabel } from "@/lib/toolkit";

export type LibraryMethod = {
  id: string;
  title: string;
  categories: string[];
  blurb: string | null;
  imageUrl: string | null;
  level: number | null;
};

export default function LibraryBrowser({
  methods,
  categories,
  descriptions,
}: {
  methods: LibraryMethod[];
  categories: string[];
  descriptions: Record<string, string | null>;
}) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<string | null>(null);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return methods.filter(
      (m) =>
        (!category || m.categories.includes(category)) &&
        (!q || m.title.toLowerCase().includes(q) || (m.blurb ?? "").toLowerCase().includes(q)),
    );
  }, [methods, query, category]);

  return (
    <div className="space-y-5">
      <div className="relative max-w-md">
        <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search methods"
          className="w-full pl-9 pr-8 py-2 text-sm border border-gray-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-[#000054]/20"
        />
        {query && (
          <button onClick={() => setQuery("")} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400">
            <X size={14} />
          </button>
        )}
      </div>

      <div className="flex flex-wrap gap-2">
        <button
          onClick={() => setCategory(null)}
          className={`text-xs px-3 py-1.5 rounded-full border ${!category ? "bg-[#000054] text-white border-[#000054]" : "border-gray-200 text-gray-600 bg-white hover:bg-gray-50"}`}
        >
          All
        </button>
        {categories.map((c) => (
          <button
            key={c}
            onClick={() => setCategory(category === c ? null : c)}
            className={`text-xs px-3 py-1.5 rounded-full border ${category === c ? "bg-[#000054] text-white border-[#000054]" : "border-gray-200 text-gray-600 bg-white hover:bg-gray-50"}`}
          >
            {c}
          </button>
        ))}
      </div>

      {category && descriptions[category] && (
        <p className="text-sm text-gray-600 max-w-3xl">{descriptions[category]}</p>
      )}

      {shown.length === 0 ? (
        <p className="text-sm text-gray-500 py-12 text-center">No methods match.</p>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {shown.map((m) => (
            <Link
              key={m.id}
              href={`/library/${m.id}`}
              className="bg-white rounded-xl border border-gray-200 overflow-hidden hover:border-[#000054]/40 hover:shadow-sm transition"
            >
              <div className="aspect-[16/9] bg-gray-100">
                {m.imageUrl && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={m.imageUrl} alt="" className="w-full h-full object-cover" />
                )}
              </div>
              <div className="p-4 space-y-1.5">
                <p className="text-[11px] uppercase tracking-wide text-gray-400">{m.categories.join(" · ")}</p>
                <p className="text-sm font-semibold text-gray-900">{m.title}</p>
                {m.blurb && <p className="text-xs text-gray-500 line-clamp-3 leading-relaxed">{m.blurb}</p>}
                {m.level !== null && (
                  <p className="text-xs font-medium text-[#000054] pt-1">Your level: {levelLabel(m.level)}</p>
                )}
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
