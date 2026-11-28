import Link from "next/link";
import { SignupForm } from "./SignupForm";
import { SsoButtons } from "../SsoButtons";

export const metadata = { title: "Sign up" };

export default function SignupPage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-slate-900">Create your company workspace</h1>
        <p className="mt-1 text-sm text-slate-600">You&apos;ll be the company admin and can add projects and people.</p>
      </div>
      <SignupForm />
      <SsoButtons />
      <p className="text-center text-sm text-slate-600">
        Already have an account?{" "}
        <Link href="/login" className="font-medium text-teal-700 underline">
          Log in
        </Link>
      </p>
    </div>
  );
}
