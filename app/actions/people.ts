"use server";

import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { revalidatePath } from "next/cache";

export type InviteResult = { ok: true } | { ok: false; error: string };
export type InviteRole = "student" | "guest";

// Nobody signs themselves up. Staff invite RFI students and guests here.
// The invitation is recorded first (staff only, checked in the database),
// then Supabase emails a link to set a password.
export async function invitePerson(email: string, name: string, role: InviteRole): Promise<InviteResult> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Not signed in" };

  const { error } = await supabase.rpc("invite_person", { p_email: email, p_name: name, p_role: role });
  if (error) return { ok: false, error: error.message };

  const base = process.env.NEXT_PUBLIC_BASE_URL ?? "http://localhost:3000";
  const { error: sendError } = await createAdminClient().auth.admin.inviteUserByEmail(
    email.trim().toLowerCase(),
    { data: { name: name.trim() }, redirectTo: `${base}/auth/confirm?next=/auth/reset-password` },
  );
  revalidatePath("/staff/people");
  if (sendError) {
    return { ok: false, error: `Invitation recorded, but the email could not be sent: ${sendError.message}` };
  }
  return { ok: true };
}
