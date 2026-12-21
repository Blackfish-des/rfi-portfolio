"use server";

import { createClient } from "@/lib/supabase/server";
import { revalidatePath } from "next/cache";
import type { ActionResult } from "./toolkit";

// As with the Toolkit actions, the rules (whose entries, who may respond, what
// can still be withdrawn) are enforced in the database functions.

async function signedIn() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error("Not authenticated");
  return supabase;
}

function fail(error: { message: string } | null): ActionResult {
  return error ? { ok: false, error: error.message } : { ok: true };
}

export async function submitForAssessment(
  courseTitle: string,
  statement: string,
  entryIds: string[],
): Promise<ActionResult> {
  const supabase = await signedIn();
  const { error } = await supabase.rpc("submit_for_assessment", {
    p_course_title: courseTitle,
    p_statement: statement,
    p_entry_ids: entryIds,
  });
  revalidatePath("/assessment");
  return fail(error);
}

export async function withdrawSubmission(submissionId: string): Promise<ActionResult> {
  const supabase = await signedIn();
  const { error } = await supabase.rpc("withdraw_submission", { p_submission_id: submissionId });
  revalidatePath("/assessment");
  return fail(error);
}

export async function respondToSubmission(submissionId: string, feedback: string): Promise<ActionResult> {
  const supabase = await signedIn();
  const { error } = await supabase.rpc("respond_to_submission", {
    p_submission_id: submissionId,
    p_feedback: feedback,
  });
  revalidatePath("/staff/assessment");
  revalidatePath(`/staff/assessment/${submissionId}`);
  return fail(error);
}
