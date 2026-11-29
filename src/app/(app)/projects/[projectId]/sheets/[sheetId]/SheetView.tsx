"use client";

import { useEffect, useOptimistic, useState, useTransition } from "react";
import { FailBadge, ProgressBar } from "@/components/qa/badges";
import { rollUp } from "@/lib/qa/progress";
import { type QaRole, canEditItems, nextStatus } from "@/lib/qa/status";
import { PhotoQueueProvider, usePhotoQueue } from "@/components/photos/PhotoQueue";
import type { QaItem, QaSection, QaStatus, SheetPhoto, ItemReminder } from "@/lib/types";
import { setItemStatus } from "../actions";
import { AddSectionForm, SectionEditBar, SheetDetailsForm } from "./EditControls";
import { ItemDetail } from "./ItemDetail";
import { ItemRow } from "./ItemRow";

type Option = { value: string; label: string };
type AssigneeOption = Option & { group: "People" | "Trades" };

type Props = {
  projectId: string;
  sheet: { id: string; name: string; level_zone: string | null; project_trade_id: string | null; assigned_to: string | null };
  sections: QaSection[];
  items: QaItem[];
  role: QaRole;
  assignees: AssigneeOption[];
  trades: Option[];
  people: Option[];
  initialItemId: string | null; // from ?item= in the link
  photos: SheetPhoto[];
  reminders: ItemReminder[];
  tradeUsage: Record<string, number>;
  me: { id: string; name: string };
  projectName: string;
};

type Patch = { id: string; changes: Partial<QaItem> };

// The photo upload queue covers the whole sheet, so closing an item doesn't stop uploads.
export function SheetView(props: Props) {
  return (
    <PhotoQueueProvider projectId={props.projectId} sheetId={props.sheet.id} projectName={props.projectName} personName={props.me.name}>
      <SheetSections {...props} />
    </PhotoQueueProvider>
  );
}

// The drop-down sheet: sections open in place, items open in place. No separate pages.
function SheetSections({
  projectId,
  sheet,
  sections,
  items,
  role,
  assignees,
  trades,
  people,
  initialItemId,
  photos,
  reminders,
  tradeUsage,
  me,
}: Props) {
  const queue = usePhotoQueue();
  // Saved photos plus ones still uploading, for the counts on rows and headers.
  const photoCount = (itemId: string) => {
    const saved = photos.filter((p) => p.item_id === itemId);
    const savedIds = new Set(saved.map((p) => p.id));
    return saved.length + queue.photos.filter((q) => q.itemId === itemId && !savedIds.has(q.id) && q.state !== "failed").length;
  };
  // Status changes show straight away, then the server's copy replaces them.
  const [shownItems, applyPatch] = useOptimistic(items, (state: QaItem[], patch: Patch) =>
    state.map((item) => (item.id === patch.id ? { ...item, ...patch.changes } : item)),
  );
  const linkedItem = items.find((i) => i.id === initialItemId);
  const [openSections, setOpenSections] = useState<Set<string>>(
    () => new Set(linkedItem ? [linkedItem.section_id] : []),
  );
  const [openItem, setOpenItem] = useState<string | null>(linkedItem?.id ?? null);
  const [failPrompt, setFailPrompt] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [editing, setEditing] = useState(false);
  const [, startTransition] = useTransition();

  // A link with ?item= scrolls to that item once the page has loaded.
  useEffect(() => {
    if (linkedItem) document.getElementById(`item-${linkedItem.id}`)?.scrollIntoView({ block: "center" });
  }, [linkedItem]);

  function toggleSection(id: string) {
    setOpenSections((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function changeStatus(item: QaItem, tapped: QaStatus) {
    const status = nextStatus(item.status, tapped);
    if (status === "fail") {
      // Picking Fail opens the item and asks for a comment and an assignee.
      setOpenItem(item.id);
      setFailPrompt(item.id);
    } else if (failPrompt === item.id) {
      setFailPrompt(null);
    }
    startTransition(async () => {
      applyPatch({ id: item.id, changes: { status } });
      const result = await setItemStatus(projectId, item.id, status);
      setErrors((current) => ({ ...current, [item.id]: result.error ?? "" }));
    });
  }

  const progress = rollUp(shownItems);
  const isManager = canEditItems(role);
  // Subcontractors only see some items: hide sections with nothing in them for them.
  const visibleSections = isManager ? sections : sections.filter((s) => shownItems.some((i) => i.section_id === s.id));

  return (
    <div className="space-y-4">
      <div className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
        <ProgressBar progress={progress} />
        <p className="mt-2 flex flex-wrap gap-3 text-xs text-slate-600">
          <span>{progress.fails} failed</span>
          <span>{progress.inProgress} in progress</span>
          {role === "viewer" && <span>Read only</span>}
          {role === "subcontractor" && <span>You can comment and mark items In progress</span>}
        </p>
      </div>

      {isManager && (
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => setEditing(!editing)}
            className={`rounded-lg border px-4 py-2.5 text-sm font-medium ${
              editing ? "border-teal-700 bg-teal-700 text-white" : "border-slate-300 bg-white"
            }`}
          >
            {editing ? "Done editing" : "Edit sheet"}
          </button>
          {editing && <span className="text-sm text-slate-600">Add, edit, move or remove sections and items.</span>}
        </div>
      )}

      {editing && <SheetDetailsForm projectId={projectId} sheet={sheet} trades={trades} people={people} />}

      {visibleSections.length === 0 && (
        <p className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-600">
          {isManager ? "This sheet is empty. Use Edit sheet to add sections and items." : "Nothing to check on this sheet yet."}
        </p>
      )}

      {visibleSections.map((section, sectionIndex) => {
        const sectionItems = shownItems.filter((i) => i.section_id === section.id);
        const sectionProgress = rollUp(sectionItems);
        const open = openSections.has(section.id);
        return (
          <section key={section.id} className="overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-slate-200">
            <h3>
              <button
                type="button"
                onClick={() => toggleSection(section.id)}
                aria-expanded={open}
                className="flex w-full items-center gap-3 px-4 py-4 text-left hover:bg-slate-50"
              >
                <span aria-hidden className={`text-slate-400 transition-transform ${open ? "rotate-90" : ""}`}>▶</span>
                <span className="flex-1 font-semibold">{section.title}</span>
                {sectionItems.some((i) => photoCount(i.id) > 0) && (
                  <span className="whitespace-nowrap text-xs text-slate-500" aria-label="Photos in this section">
                    📷 {sectionItems.reduce((n, i) => n + photoCount(i.id), 0)}
                  </span>
                )}
                <FailBadge count={sectionProgress.fails} />
                <span className="whitespace-nowrap text-sm text-slate-600">
                  {sectionProgress.done} of {sectionProgress.total}
                </span>
              </button>
            </h3>

            {open && (
              <div className="border-t border-slate-200">
                {editing && (
                  <SectionEditBar
                    projectId={projectId}
                    sheetId={sheet.id}
                    section={section}
                    isFirst={sectionIndex === 0}
                    isLast={sectionIndex === visibleSections.length - 1}
                  />
                )}
                <ul className="divide-y divide-slate-100">
                  {sectionItems.map((item, itemIndex) => (
                    <li key={item.id} id={`item-${item.id}`} className={openItem === item.id ? "bg-slate-50" : ""}>
                      <ItemRow
                        item={item}
                        role={role}
                        assignees={assignees}
                        open={openItem === item.id}
                        error={errors[item.id]}
                        photoCount={photoCount(item.id)}
                        onToggle={() => setOpenItem(openItem === item.id ? null : item.id)}
                        onStatus={(status) => changeStatus(item, status)}
                      />
                      {openItem === item.id && (
                        <ItemDetail
                          projectId={projectId}
                          sheetId={sheet.id}
                          item={item}
                          role={role}
                          assignees={assignees}
                          failPrompt={failPrompt === item.id}
                          editing={editing}
                          isFirst={itemIndex === 0}
                          isLast={itemIndex === sectionItems.length - 1}
                          onStatus={(status) => changeStatus(item, status)}
                          onDismissPrompt={() => setFailPrompt(null)}
                          photos={photos.filter((p) => p.item_id === item.id)}
                          reminder={reminders.find((r) => r.item_id === item.id) ?? null}
                          trades={trades}
                          tradeUsage={tradeUsage}
                          myId={me.id}
                        />
                      )}
                    </li>
                  ))}
                  {sectionItems.length === 0 && <li className="px-4 py-3 text-sm text-slate-500">No items in this section.</li>}
                </ul>
              </div>
            )}
          </section>
        );
      })}

      {editing && <AddSectionForm projectId={projectId} sheetId={sheet.id} />}
    </div>
  );
}
