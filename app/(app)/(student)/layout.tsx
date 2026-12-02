import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

// Pages here belong to a student's own portfolio. Guests and staff without a
// student record go to the parts of the platform meant for them.
export default async function StudentLayout({ children }: { children: React.ReactNode }) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/auth/login");

  const { data: student } = await supabase
    .from("students").select("id").eq("auth_user_id", user.id).maybeSingle();
  if (!student) {
    const { data: isStaff } = await supabase.rpc("is_staff");
    redirect(isStaff ? "/staff/reviews" : "/library");
  }

  return <>{children}</>;
}
