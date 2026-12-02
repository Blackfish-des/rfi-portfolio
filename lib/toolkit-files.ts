import "server-only";
import type { createClient } from "@/lib/supabase/server";

type Client = Awaited<ReturnType<typeof createClient>>;

/** Short-lived links to Toolkit files for the signed-in viewer. */
export async function signedUrls(supabase: Client, paths: (string | null | undefined)[]) {
  const wanted = [...new Set(paths.filter((p): p is string => !!p))];
  const map = new Map<string, string>();
  if (wanted.length === 0) return map;
  const { data } = await supabase.storage.from("toolkit").createSignedUrls(wanted, 60 * 60);
  for (const d of data ?? []) {
    if (d.path && d.signedUrl) map.set(d.path, d.signedUrl);
  }
  return map;
}

export function fileName(path: string): string {
  const last = path.split("/").pop() ?? path;
  return last.replace(/^att[A-Za-z0-9]+-/, "");
}
