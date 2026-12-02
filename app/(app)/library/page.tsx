import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import { sortCategories } from "@/lib/toolkit";
import { signedUrls } from "@/lib/toolkit-files";
import LibraryBrowser, { type LibraryMethod } from "./LibraryBrowser";

export default async function LibraryPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/auth/login");

  const [{ data: methods }, { data: categories }, { data: levels }] = await Promise.all([
    supabase.from("methods")
      .select("id, title, category, categories, summary, description, image_path")
      .eq("published", true)
      .order("title"),
    supabase.from("method_categories").select("name, description"),
    // Empty for guests and staff: they hold no levels.
    supabase.from("method_levels").select("method_id, level"),
  ]);

  const urls = await signedUrls(supabase, (methods ?? []).map((m) => m.image_path));
  const levelBy = new Map((levels ?? []).map((l) => [l.method_id, l.level]));

  const rows: LibraryMethod[] = (methods ?? []).map((m) => ({
    id: m.id,
    title: m.title,
    categories: m.categories?.length ? m.categories : [m.category],
    blurb: m.summary ?? m.description,
    imageUrl: m.image_path ? urls.get(m.image_path) ?? null : null,
    level: levelBy.get(m.id) ?? null,
  }));

  const order = sortCategories(rows.flatMap((r) => r.categories));
  const descriptions = Object.fromEntries((categories ?? []).map((c) => [c.name, c.description]));

  return (
    <div className="p-8 max-w-6xl">
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-[#000054]">Regenerative Futures Toolkit</h1>
        <p className="text-sm text-gray-500 mt-1">
          {rows.length} methods across {order.length} categories
        </p>
      </div>
      <LibraryBrowser methods={rows} categories={order} descriptions={descriptions} />
    </div>
  );
}
