import { logOut } from "@/app/(auth)/actions";

export function LogOutButton({ className = "" }: { className?: string }) {
  return (
    <form action={logOut}>
      <button
        type="submit"
        className={`rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 ${className}`}
      >
        Log out
      </button>
    </form>
  );
}
