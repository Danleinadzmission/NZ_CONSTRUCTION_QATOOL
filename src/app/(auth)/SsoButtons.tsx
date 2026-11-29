// Microsoft and Google sign-in: placeholder only. See signInWithProvider in actions.ts.
// TODO (later stage): enable the providers in Supabase and wire these up.
export function SsoButtons() {
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-3 text-xs text-slate-500">
        <span className="h-px flex-1 bg-slate-200" />
        or
        <span className="h-px flex-1 bg-slate-200" />
      </div>
      {["Microsoft", "Google"].map((provider) => (
        <button
          key={provider}
          type="button"
          disabled
          className="flex w-full items-center justify-center gap-2 rounded-lg border border-slate-300 px-4 py-3 text-sm font-medium text-slate-500"
        >
          Continue with {provider}
          <span className="rounded bg-slate-100 px-1.5 py-0.5 text-xs">Coming soon</span>
        </button>
      ))}
    </div>
  );
}
