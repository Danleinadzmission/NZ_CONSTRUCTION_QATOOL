"use client";

import { useState, useTransition } from "react";
import type { NotificationKind } from "@/lib/email/notifications";
import { DAILY_SUMMARY, NOTIFICATION_TYPES, type NotificationType } from "@/lib/notification-prefs";
import { savePreference } from "./actions";

type Values = Record<NotificationKind, { email: boolean; inApp: boolean }>;

function Switch({
  label,
  checked,
  disabled,
  onChange,
}: {
  label: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <label className={`flex items-center gap-2 text-sm ${disabled ? "text-slate-400" : "text-slate-700"}`}>
      <input
        type="checkbox"
        role="switch"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
        className="h-5 w-5 accent-teal-700"
      />
      {label}
    </label>
  );
}

// Each switch saves straight away.
export function NotificationSettings({ initial }: { initial: Values }) {
  const [values, setValues] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<NotificationKind | null>(null);
  const [pending, startTransition] = useTransition();

  function change(type: NotificationType, next: { email: boolean; inApp: boolean }) {
    const before = values[type.kind];
    setValues({ ...values, [type.kind]: next });
    setError(null);
    startTransition(async () => {
      const res = await savePreference(type.kind, next.email, next.inApp);
      if (res.error) {
        setValues((v) => ({ ...v, [type.kind]: before }));
        setError(res.error);
      } else {
        setSaved(type.kind);
      }
    });
  }

  const row = (type: NotificationType) => {
    const value = values[type.kind];
    return (
      <li key={type.kind} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:gap-4">
        <div className="min-w-0 flex-1">
          <p className="font-medium">
            {type.label}
            {saved === type.kind && !pending && <span role="status" className="ml-2 text-xs font-normal text-teal-800">Saved</span>}
          </p>
          <p className="text-sm text-slate-600">{type.description}</p>
        </div>
        <div className="flex gap-5">
          {type.email !== null ? (
            <Switch
              label="Email"
              checked={value.email}
              onChange={(email) => change(type, { ...value, email })}
            />
          ) : (
            <span className="w-16 text-sm text-slate-400">No email</span>
          )}
          {type.inApp !== null && (
            <Switch label="In app" checked={value.inApp} onChange={(inApp) => change(type, { ...value, inApp })} />
          )}
        </div>
      </li>
    );
  };

  return (
    <div>
      {error && <p role="alert" className="mb-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{error}</p>}
      <ul className="divide-y divide-slate-100" aria-label="Notification types">
        {NOTIFICATION_TYPES.map(row)}
      </ul>
      <h3 className="mt-5 font-semibold">Daily summary email</h3>
      <ul className="divide-y divide-slate-100">{row(DAILY_SUMMARY)}</ul>
    </div>
  );
}
