import { ResetPasswordForm } from "./ResetPasswordForm";

export const metadata = { title: "Set a new password" };

// Reached from the reset email. The link logs the person in first (see /auth/confirm).
export default function ResetPasswordPage() {
  return (
    <div className="space-y-6">
      <h1 className="text-xl font-semibold text-slate-900">Set a new password</h1>
      <ResetPasswordForm />
    </div>
  );
}
