import { createClient } from "@/lib/supabase/server";
import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, ExternalLink, FileText } from "lucide-react";
import { levelLabel } from "@/lib/toolkit";
import { fileName, signedUrls } from "@/lib/toolkit-files";

export default async function LibraryMethodPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/auth/login");

  const { data: m } = await supabase
    .from("methods")
    .select("id, title, category, categories, description, purpose, summary, suggested_use, contributor_names, resource_url, image_path, document_paths, published")
    .eq("id", id)
    .maybeSingle();
  if (!m || !m.published) notFound();

  const [{ data: student }, urls] = await Promise.all([
    supabase.from("students").select("id").eq("auth_user_id", user.id).maybeSingle(),
    signedUrls(supabase, [m.image_path, ...(m.document_paths ?? [])]),
  ]);
  const { data: level } = student
    ? await supabase.from("method_levels").select("level").eq("method_id", m.id).maybeSingle()
    : { data: null };

  const categories = m.categories?.length ? m.categories : [m.category];
  const imageUrl = m.image_path ? urls.get(m.image_path) : null;

  const sections: [string, string | null][] = [
    ["Purpose", m.purpose],
    ["Description", m.description],
    ["Summary", m.summary],
    ["Suggested educational use", m.suggested_use],
  ];

  return (
    <div className="p-8 max-w-3xl space-y-6">
      <Link href="/library" className="inline-flex items-center gap-1 text-xs text-gray-500 hover:text-gray-800">
        <ArrowLeft size={12} /> Library
      </Link>

      <div>
        <p className="text-xs uppercase tracking-wide text-gray-400">{categories.join(" · ")}</p>
        <h1 className="text-2xl font-bold text-[#000054] mt-1">{m.title}</h1>
        {m.contributor_names?.length > 0 && (
          <p className="text-sm text-gray-500 mt-1">Contributed by {m.contributor_names.join(", ")}</p>
        )}
      </div>

      {student && (
        <div className="flex items-center justify-between bg-white border border-gray-200 rounded-xl px-4 py-3">
          <p className="text-sm text-gray-700">
            Your level: <span className="font-semibold text-[#000054]">{levelLabel(level?.level)}</span>
          </p>
          <Link href="/toolkit" className="text-xs font-medium text-[#000054] hover:underline">
            Update in My progress
          </Link>
        </div>
      )}

      {imageUrl && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={imageUrl} alt={`Visual example for ${m.title}`} className="w-full rounded-xl border border-gray-200" />
      )}

      <div className="space-y-5">
        {sections.filter(([, body]) => body).map(([heading, body]) => (
          <section key={heading}>
            <h2 className="text-sm font-semibold text-gray-900 mb-1">{heading}</h2>
            <p className="text-sm text-gray-700 leading-relaxed whitespace-pre-wrap">{body}</p>
          </section>
        ))}
      </div>

      {(m.resource_url || (m.document_paths?.length ?? 0) > 0) && (
        <section className="space-y-2">
          <h2 className="text-sm font-semibold text-gray-900">Resources</h2>
          {m.resource_url && (
            <a href={m.resource_url} target="_blank" rel="noopener noreferrer"
               className="flex items-center gap-2 text-sm text-[#000054] hover:underline">
              <ExternalLink size={14} /> {m.resource_url}
            </a>
          )}
          {(m.document_paths ?? []).map((p) => urls.get(p) && (
            <a key={p} href={urls.get(p)} target="_blank" rel="noopener noreferrer"
               className="flex items-center gap-2 text-sm text-[#000054] hover:underline">
              <FileText size={14} /> {fileName(p)}
            </a>
          ))}
        </section>
      )}
    </div>
  );
}
