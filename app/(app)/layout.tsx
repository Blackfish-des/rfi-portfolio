import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import NavBar from "@/components/layout/NavBar";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const supabase = await createClient();

  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/auth/login");

  const [{ data: student }, { data: isStaff }] = await Promise.all([
    supabase.from("students").select("name").eq("auth_user_id", user.id).single(),
    supabase.rpc("is_staff"),
  ]);

  return (
    <div className="flex h-screen overflow-hidden">
      <NavBar studentName={student?.name ?? user.email ?? "Student"} isStaff={isStaff === true} />
      <main className="flex-1 overflow-y-auto bg-gray-50">
        {children}
      </main>
    </div>
  );
}
