import "server-only";
import { tradeLabel } from "../format";
import { one } from "../rows";
import { createClient } from "../supabase/server";

type Option = { value: string; label: string };

// Drop-down options for a sheet's details: the project's trades and people.
export async function getSheetFormOptions(projectId: string): Promise<{ trades: Option[]; people: Option[] }> {
  const supabase = await createClient();
  const [{ data: trades }, { data: members }] = await Promise.all([
    supabase.from("project_trades").select("id, scope_note, trade_companies(trade, company_name)").eq("project_id", projectId),
    supabase.from("project_members").select("user_id, profiles(full_name, email)").eq("project_id", projectId),
  ]);
  return {
    trades: (trades ?? [])
      .map((t) => {
        const c = one(t.trade_companies);
        return { value: t.id, label: c ? tradeLabel(c.trade, c.company_name, t.scope_note) : "Trade" };
      })
      .sort((a, b) => a.label.localeCompare(b.label)),
    people: (members ?? [])
      .map((m) => {
        const p = one(m.profiles);
        return { value: m.user_id, label: p?.full_name || p?.email || "Someone" };
      })
      .sort((a, b) => a.label.localeCompare(b.label)),
  };
}
