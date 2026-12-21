import Link from "next/link";

// Access is by invitation only. RFI staff invite students and guests, and the
// invitation email has a link to set a password.
export default function SignupPage() {
  return (
    <main className="min-h-screen flex items-center justify-center bg-gray-50 px-4">
      <div className="w-full max-w-sm bg-white rounded-xl border border-gray-200 p-8 text-center">
        <h1 className="text-xl font-bold text-[#000054] mb-2">Access is by invitation</h1>
        <p className="text-sm text-gray-600 leading-relaxed">
          The RFI Student Portfolio is for students in Regenerative Futures Institute courses. Your course team will
          send you an invitation by email. Open the link in it to set your password.
        </p>
        <p className="text-sm text-gray-600 mt-4">
          Already set up?{" "}
          <Link href="/auth/login" className="text-[#000054] font-medium hover:underline">
            Sign in
          </Link>
        </p>
      </div>
    </main>
  );
}
