"use client";

import { useState, useTransition } from "react";
import type { FormState } from "@/lib/types";

// Small controls that run a server action and show any error next to them.

function useAction() {
  const [pending, startTransition] = useTransition();
  const [result, setResult] = useState<FormState>({});
  function run(fn: () => Promise<FormState>) {
    startTransition(async () => {
      setResult(await fn());
    });
  }
  return { pending, result, run };
}

function Feedback({ result }: { result: FormState }) {
  if (result.error) return <span role="alert" className="block text-xs text-red-700">{result.error}</span>;
  if (result.message) return <span role="status" className="block text-xs text-teal-800">{result.message}</span>;
  return null;
}

type ButtonProps = {
  action: () => Promise<FormState>;
  label: string;
  pendingLabel?: string;
  confirm?: string; // asks "are you sure?" first
  tone?: "default" | "danger" | "primary";
};

export function ActionButton({ action, label, pendingLabel, confirm, tone = "default" }: ButtonProps) {
  const { pending, result, run } = useAction();
  const toneClass =
    tone === "danger"
      ? "border-red-200 text-red-700 hover:bg-red-50"
      : tone === "primary"
        ? "border-teal-700 bg-teal-700 text-white hover:bg-teal-800"
        : "border-slate-300 text-slate-700 hover:bg-slate-100";
  return (
    <span className="inline-block">
      <button
        type="button"
        disabled={pending}
        onClick={() => {
          if (confirm && !window.confirm(confirm)) return;
          run(action);
        }}
        className={`rounded-lg border px-3 py-2 text-sm font-medium disabled:opacity-60 ${toneClass}`}
      >
        {pending ? (pendingLabel ?? "Saving…") : label}
      </button>
      <Feedback result={result} />
    </span>
  );
}

type SelectProps = {
  action: (value: string) => Promise<FormState>;
  value: string;
  options: { value: string; label: string }[];
  label: string; // for screen readers
};

export function SelectAction({ action, value, options, label }: SelectProps) {
  const { pending, result, run } = useAction();
  const [current, setCurrent] = useState(value);
  return (
    <span className="inline-block">
      <select
        aria-label={label}
        value={current}
        disabled={pending}
        onChange={(event) => {
          const next = event.target.value;
          const previous = current;
          setCurrent(next);
          run(async () => {
            const res = await action(next);
            if (res.error) setCurrent(previous);
            return res;
          });
        }}
        className="rounded-lg border border-slate-300 bg-white px-2 py-2 text-sm disabled:opacity-60"
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
      <Feedback result={result} />
    </span>
  );
}

type ToggleProps = {
  action: (checked: boolean) => Promise<FormState>;
  checked: boolean;
  label: string;
};

export function ToggleAction({ action, checked, label }: ToggleProps) {
  const { pending, result, run } = useAction();
  const [on, setOn] = useState(checked);
  return (
    <span className="inline-block">
      <label className="inline-flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={on}
          disabled={pending}
          onChange={(event) => {
            const next = event.target.checked;
            setOn(next);
            run(async () => {
              const res = await action(next);
              if (res.error) setOn(!next);
              return res;
            });
          }}
          className="h-5 w-5 accent-teal-700"
        />
        <span className="sr-only sm:not-sr-only">{label}</span>
      </label>
      <Feedback result={result} />
    </span>
  );
}
