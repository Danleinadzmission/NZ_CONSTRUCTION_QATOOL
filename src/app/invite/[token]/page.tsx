import Link from "next/link";
import { COMPANY_ROLE_LABELS, PROJECT_ROLE_LABELS, formatNzDate, tradeLabel } from "@/lib/format";
import type { InviteDetails } from "@/lib/invites";
import { createClient } from "@/lib/supabase/server";
import { logOutAndReturn } from "./actions";
import { AcceptExistingForm, AcceptNewForm } from "./AcceptForms";

export const metadata = { title: "Accept invite" };

export default async function InvitePage({ params }: PageProps<"/invite/[token]">) {
  const { token } = await params;
  const supabase = await createClient();
  const [{ data }, { data: auth }] = await Promise.all([
    supabase.rpc("get_invite_details", { invite_token: token }).maybeSingle(),
    supabase.auth.getUser(),
  ]);
  const invite = data as InviteDetails | null;

  let body: React.ReactNode;
  if (!invite) {
    body = <Notice title="Invite not found">Check the link in your email, or ask for a new invite.</Notice>;
  } else if (invite.status === "accepted") {
    body = (
      <Notice title="Invite already accepted">
        <Link href="/login" className="text-teal-700 underline">Log in</Link> to continue.
      </Notice>
    );
  } else if (invite.status === "cancelled") {
    body = <Notice title="Invite cancelled">Ask {invite.invited_by_name ?? "the person who invited you"} to send a new one.</Notice>;
  } else if (invite.is_expired) {
    body = (
      <Notice title="Invite expired">
        It expired on {formatNzDate(invite.expires_at)}. Ask {invite.invited_by_name ?? "the person who invited you"} to resend it.
      </Notice>
    );
  } else if (auth.user && auth.user.email?.toLowerCase() !== invite.email) {
    body = (
      <div className="space-y-3">
        <p className="text-sm text-slate-700">
          You&apos;re logged in as <strong>{auth.user.email}</strong>, but this invite is for{" "}
          <strong>{invite.email}</strong>.
        </p>
        <form action={logOutAndReturn.bind(null, token)}>
          <button className="rounded-lg border border-slate-300 px-4 py-2.5 text-sm font-medium">Log out and continue</button>
        </form>
      </div>
    );
  } else if (auth.user) {
    body = <AcceptExistingForm token={token} />;
  } else if (invite.account_exists) {
    body = (
      <div className="space-y-3">
        <p className="text-sm text-slate-700">You already have an account. Log in as {invite.email} to accept.</p>
        <Link
          href={`/login?next=/invite/${token}`}
          className="block rounded-lg bg-teal-700 px-4 py-3 text-center font-semibold text-white"
        >
          Log in to accept
        </Link>
      </div>
    );
  } else {
    body = <AcceptNewForm token={token} email={invite.email} />;
  }

  return (
    <main className="flex min-h-dvh flex-col items-center justify-center bg-slate-50 px-4 py-10">
      <p className="mb-6 text-2xl font-bold text-teal-800">Site QA</p>
      <div className="w-full max-w-md space-y-6 rounded-2xl bg-white p-6 shadow-sm ring-1 ring-slate-200 sm:p-8">
        {invite && invite.status === "pending" && !invite.is_expired && <InviteSummary invite={invite} />}
        {body}
      </div>
    </main>
  );
}

function InviteSummary({ invite }: { invite: InviteDetails }) {
  const role = invite.project_role
    ? PROJECT_ROLE_LABELS[invite.project_role]
    : invite.company_role
      ? COMPANY_ROLE_LABELS[invite.company_role]
      : "";
  const rows = [
    { label: "Invited by", value: invite.invited_by_name },
    { label: "Company", value: invite.company_name },
    { label: "Project", value: invite.project_name },
    { label: "Role", value: role },
    {
      label: "Trade",
      value: invite.trade ? tradeLabel(invite.trade, invite.trade_company_name ?? "", invite.scope_note) : null,
    },
    { label: "Expires", value: formatNzDate(invite.expires_at) },
  ];
  return (
    <div>
      <h1 className="text-xl font-semibold">You&apos;re invited</h1>
      <dl className="mt-3 space-y-2">
        {rows
          .filter((row) => row.value)
          .map((row) => (
            <div key={row.label} className="flex justify-between gap-4 text-sm">
              <dt className="text-slate-500">{row.label}</dt>
              <dd className="text-right font-medium text-slate-900">{row.value}</dd>
            </div>
          ))}
      </dl>
    </div>
  );
}

function Notice({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="space-y-2">
      <h1 className="text-xl font-semibold">{title}</h1>
      <p className="text-sm text-slate-600">{children}</p>
    </div>
  );
}
