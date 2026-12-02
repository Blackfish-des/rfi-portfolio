"use server";

import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { revalidatePath } from "next/cache";

export type InviteResult = { ok: true } | { ok: false; error: string };

// Records the invitation (staff only, checked in the database), then asks
// Supabase to email the guest a link to set their password.
export async function inviteGuest(email: string, name: string): Promise<InviteResult> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Not signed in" };

  const { error } = await supabase.rpc("invite_guest", { p_email: email, p_name: name });
  if (error) return { ok: false, error: error.message };

  const base = process.env.NEXT_PUBLIC_BASE_URL ?? "http://localhost:3000";
  const { error: sendError } = await createAdminClient().auth.admin.inviteUserByEmail(
    email.trim().toLowerCase(),
    { data: { name: name.trim() }, redirectTo: `${base}/auth/confirm?next=/auth/reset-password` },
  );
  revalidatePath("/staff/guests");
  if (sendError) {
    return { ok: false, error: `Invitation recorded, but the email could not be sent: ${sendError.message}` };
  }
  return { ok: true };
}
