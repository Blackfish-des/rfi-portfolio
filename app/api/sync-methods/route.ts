import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  type AirtableRecord,
  type Attachment,
  mapCategory,
  mapMethod,
  storagePath,
} from "@/lib/toolkit-sync";

// The first run copies every image and document, which takes a while.
export const maxDuration = 300;

const BUCKET = "toolkit";

export async function POST(req: Request) {
  // A shared secret authorises the sync. Set SYNC_SECRET on the server.
  if (!process.env.SYNC_SECRET || req.headers.get("x-sync-secret") !== process.env.SYNC_SECRET) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const baseId = process.env.AIRTABLE_BASE_ID;
  const methodsTable = process.env.AIRTABLE_METHODS_TABLE_ID;
  const categoriesTable = process.env.AIRTABLE_CATEGORIES_TABLE_ID ?? "Categories";
  const pat = process.env.AIRTABLE_PAT;
  if (!baseId || !methodsTable || !pat) {
    return NextResponse.json({ error: "Airtable env vars missing" }, { status: 500 });
  }

  // Signed-out callers have no table access, so the sync runs with the
  // service role. The shared secret above is what authorises it.
  const supabase = createAdminClient();
  const syncedAt = new Date().toISOString();
  const problems: string[] = [];

  async function fetchAll(table: string): Promise<AirtableRecord[]> {
    const records: AirtableRecord[] = [];
    let offset: string | undefined;
    do {
      const url = new URL(`https://api.airtable.com/v0/${baseId}/${encodeURIComponent(table)}`);
      url.searchParams.set("pageSize", "100");
      if (offset) url.searchParams.set("offset", offset);
      const res = await fetch(url, { headers: { Authorization: `Bearer ${pat}` }, cache: "no-store" });
      if (!res.ok) throw new Error(`Airtable ${table}: ${res.status}`);
      const data = (await res.json()) as { records: AirtableRecord[]; offset?: string };
      records.push(...data.records);
      offset = data.offset;
    } while (offset);
    return records;
  }

  // Airtable attachment links expire, so copy each file into storage once.
  async function copy(path: string, a: Attachment): Promise<string | null> {
    try {
      const res = await fetch(a.url, { cache: "no-store" });
      if (!res.ok) throw new Error(String(res.status));
      const { error } = await supabase.storage
        .from(BUCKET)
        .upload(path, await res.arrayBuffer(), { contentType: a.type ?? res.headers.get("content-type") ?? undefined, upsert: true });
      if (error) throw new Error(error.message);
      return path;
    } catch (e) {
      problems.push(`${path}: ${(e as Error).message}`);
      return null;
    }
  }

  let methodRecords: AirtableRecord[];
  let categoryRecords: AirtableRecord[];
  try {
    [methodRecords, categoryRecords] = await Promise.all([fetchAll(methodsTable), fetchAll(categoriesTable)]);
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 502 });
  }

  // Categories.
  const { data: existingCats } = await supabase
    .from("method_categories").select("airtable_id, image_path, image_source_id");
  const catById = new Map((existingCats ?? []).map((c) => [c.airtable_id, c]));
  const categoryRows = [];
  for (const c of categoryRecords.map(mapCategory)) {
    if (!c) continue;
    const prev = catById.get(c.airtable_id);
    let image_path = prev?.image_path ?? null;
    if (c.image && c.image.id !== prev?.image_source_id) {
      image_path = await copy(storagePath("categories", c.airtable_id, c.image), c.image);
    } else if (!c.image) {
      image_path = null;
    }
    categoryRows.push({
      airtable_id: c.airtable_id,
      name: c.name,
      description: c.description,
      active: c.active,
      image_path,
      image_source_id: image_path ? c.image?.id ?? null : null,
      synced_at: syncedAt,
    });
  }
  if (categoryRows.length > 0) {
    const { error } = await supabase.from("method_categories").upsert(categoryRows, { onConflict: "airtable_id" });
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  }

  // Methods.
  const { data: existing } = await supabase
    .from("methods").select("airtable_id, image_path, image_source_id, document_paths");
  const byId = new Map((existing ?? []).map((m) => [m.airtable_id, m]));
  const rows = [];
  for (const m of methodRecords.map(mapMethod)) {
    if (!m) continue;
    const prev = byId.get(m.airtable_id);

    let image_path = prev?.image_path ?? null;
    if (m.image && m.image.id !== prev?.image_source_id) {
      image_path = await copy(storagePath("methods", m.airtable_id, m.image), m.image);
    } else if (!m.image) {
      image_path = null;
    }

    const document_paths: string[] = [];
    for (const d of m.documents) {
      const path = storagePath("documents", m.airtable_id, d);
      if (prev?.document_paths?.includes(path)) document_paths.push(path);
      else {
        const copied = await copy(path, d);
        if (copied) document_paths.push(copied);
      }
    }

    rows.push({
      airtable_id: m.airtable_id,
      title: m.title,
      category: m.category,
      categories: m.categories,
      description: m.description,
      purpose: m.purpose,
      summary: m.summary,
      suggested_use: m.suggested_use,
      contributor_names: m.contributor_names,
      resource_url: m.resource_url,
      visual_url: null,
      image_path,
      image_source_id: image_path ? m.image?.id ?? null : null,
      document_paths,
      skill_domain_ids: m.skill_domain_ids,
      review_status: m.review_status,
      published: true,
      synced_at: syncedAt,
    });
  }

  const { error } = await supabase.from("methods").upsert(rows, { onConflict: "airtable_id" });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  // Hide methods that were deleted in Airtable. They stay in the database so
  // students' tags and levels still point at something.
  const live = new Set(rows.map((r) => r.airtable_id));
  const removed = (existing ?? [])
    .map((m) => m.airtable_id)
    .filter((id): id is string => !!id && !live.has(id));
  if (removed.length > 0) {
    const { error: hideError } = await supabase.from("methods").update({ published: false }).in("airtable_id", removed);
    if (hideError) problems.push(`hiding removed methods: ${hideError.message}`);
  }

  return NextResponse.json({
    synced: rows.length,
    categories: categoryRows.length,
    hidden: removed.length,
    problems,
    timestamp: syncedAt,
  });
}
