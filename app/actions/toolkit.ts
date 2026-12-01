"use server";

import { createClient } from "@/lib/supabase/server";
import { revalidatePath } from "next/cache";

// Every rule (who may set which level, what counts as evidence, who may
// confirm) is enforced in the database functions. These actions only check
// that someone is signed in and pass the request through.

export type ActionResult = { ok: true } | { ok: false; error: string };

async function signedIn() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error("Not authenticated");
  return supabase;
}

function fail(error: { message: string } | null): ActionResult {
  return error ? { ok: false, error: error.message } : { ok: true };
}

export async function setMethodLevel(methodId: string, level: 1 | 2 | null): Promise<ActionResult> {
  const supabase = await signedIn();
  const { error } = await supabase.rpc("set_method_level", { p_method_id: methodId, p_level: level });
  revalidatePath("/toolkit");
  return fail(error);
}

export async function requestMethodLevel(
  methodId: string,
  level: 3 | 4,
  note: string,
  entryIds: string[],
): Promise<ActionResult> {
  const supabase = await signedIn();
  const { error } = await supabase.rpc("request_method_level", {
    p_method_id: methodId,
    p_level: level,
    p_note: note,
    p_entry_ids: entryIds,
  });
  revalidatePath("/toolkit");
  return fail(error);
}

export async function withdrawMethodLevelRequest(requestId: string): Promise<ActionResult> {
  const supabase = await signedIn();
  const { error } = await supabase.rpc("withdraw_method_level_request", { p_request_id: requestId });
  revalidatePath("/toolkit");
  return fail(error);
}

export async function decideMethodLevelRequest(
  requestId: string,
  confirm: boolean,
  note: string,
): Promise<ActionResult> {
  const supabase = await signedIn();
  const { error } = await supabase.rpc("decide_method_level_request", {
    p_request_id: requestId,
    p_confirm: confirm,
    p_note: note.trim() || null,
  });
  revalidatePath("/staff/reviews");
  return fail(error);
}
