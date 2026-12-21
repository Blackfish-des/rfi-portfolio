import { createClient } from "@/lib/supabase/server";
import { notFound, redirect } from "next/navigation";
import InviteForm from "./InviteForm";

const fmt = (d: string) =>
  new Date(d).toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" });

function status(i: { accepted_at: string | null; expires_at: string }) {
  if (i.accepted_at) return "Joined";
  return new Date(i.expires_at).getTime() < Date.now() ? "Expired" : "Invited";
}

export default async function StaffPeoplePage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/auth/login");

  const { data: isStaff } = await supabase.rpc("is_staff");
  if (!isStaff) notFound();

  const { data: invites } = await supabase
    .from("invites")
    .select("email, name, role, created_at, expires_at, accepted_at")
    .order("created_at", { ascending: false });

  return (
    <div className="p-8 max-w-3xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#000054]">People</h1>
        <p className="text-sm text-gray-500 mt-1">
          Access is by invitation only. RFI students get a portfolio and the Toolkit library. Guests get the library
          only and can&apos;t see anything students write. Invitations last 14 days.
        </p>
      </div>

      <InviteForm />

      <div className="bg-white rounded-xl border border-gray-200 divide-y divide-gray-100">
        {(invites ?? []).length === 0 && (
          <p className="p-6 text-sm text-gray-500 text-center">No one invited yet.</p>
        )}
        {(invites ?? []).map((i) => (
          <div key={i.email} className="flex items-center justify-between px-5 py-3">
            <div>
              <p className="text-sm font-medium text-gray-900">
                {i.name}
                <span className="ml-2 text-[10px] uppercase tracking-wide text-gray-400">
                  {i.role === "student" ? "Student" : "Guest"}
                </span>
              </p>
              <p className="text-xs text-gray-500">{i.email}</p>
            </div>
            <div className="text-right">
              <p className="text-xs font-medium text-gray-700">{status(i)}</p>
              <p className="text-xs text-gray-400">
                {i.accepted_at ? fmt(i.accepted_at) : `Sent ${fmt(i.created_at)}`}
              </p>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
