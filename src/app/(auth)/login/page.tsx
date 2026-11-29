import Link from "next/link";
import { LoginForm } from "./LoginForm";
import { SsoButtons } from "../SsoButtons";

export const metadata = { title: "Log in" };

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const { error, next } = await searchParams;
  return (
    <div className="space-y-6">
      <h1 className="text-xl font-semibold text-slate-900">Log in</h1>
      {error === "link" && (
        <p role="alert" className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
          That link has expired or was already used. Try again.
        </p>
      )}
      <LoginForm next={typeof next === "string" ? next : undefined} />
      <SsoButtons />
      <p className="text-center text-sm text-slate-600">
        New here?{" "}
        <Link href="/signup" className="font-medium text-teal-700 underline">
          Create an account
        </Link>
      </p>
    </div>
  );
}
