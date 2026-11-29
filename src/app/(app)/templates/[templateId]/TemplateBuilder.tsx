"use client";

import { useState, useTransition } from "react";
import type { FormState } from "@/lib/types";
import { type BuilderItem, type BuilderSection, deleteTemplate, saveTemplate, setTemplatePublished } from "../actions";

// Local copies get a key so React can track rows while they move around.
type Item = BuilderItem & { key: string };
type Section = { key: string; title: string; items: Item[] };
type DragFrom = { section: number; item: number | null }; // item null = dragging a whole section

let nextKey = 0;
const key = () => `k${nextKey++}`;

function move<T>(list: T[], from: number, to: number): T[] {
  const copy = [...list];
  const [moved] = copy.splice(from, 1);
  copy.splice(to, 0, moved);
  return copy;
}

const inputClass = "block w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-base";

export function TemplateBuilder({
  templateId,
  initialName,
  initialDescription,
  initialSections,
  published,
}: {
  templateId: string;
  initialName: string;
  initialDescription: string;
  initialSections: BuilderSection[];
  published: boolean;
}) {
  const [name, setName] = useState(initialName);
  const [description, setDescription] = useState(initialDescription);
  const [sections, setSections] = useState<Section[]>(() =>
    initialSections.map((s) => ({ key: key(), title: s.title, items: s.items.map((i) => ({ ...i, key: key() })) })),
  );
  const [dirty, setDirty] = useState(false);
  const [result, setResult] = useState<FormState>({});
  const [pending, startTransition] = useTransition();
  const [dragFrom, setDragFrom] = useState<DragFrom | null>(null);

  function update(next: Section[]) {
    setSections(next);
    setDirty(true);
    setResult({});
  }

  function updateSection(index: number, change: Partial<Section>) {
    update(sections.map((s, i) => (i === index ? { ...s, ...change } : s)));
  }

  function updateItem(sectionIndex: number, itemIndex: number, change: Partial<Item>) {
    updateSection(sectionIndex, {
      items: sections[sectionIndex].items.map((item, i) => (i === itemIndex ? { ...item, ...change } : item)),
    });
  }

  function moveItem(sectionIndex: number, itemIndex: number, to: number) {
    const items = sections[sectionIndex].items;
    if (to < 0 || to >= items.length) return;
    updateSection(sectionIndex, { items: move(items, itemIndex, to) });
  }

  // Drop handler for drag and drop on laptop. Items can move into another section.
  function drop(target: DragFrom) {
    if (!dragFrom) return;
    if (dragFrom.item === null) {
      if (target.item === null && target.section !== dragFrom.section) update(move(sections, dragFrom.section, target.section));
    } else {
      const next = sections.map((s) => ({ ...s, items: [...s.items] }));
      const [moved] = next[dragFrom.section].items.splice(dragFrom.item, 1);
      const toIndex = target.item ?? next[target.section].items.length;
      next[target.section].items.splice(toIndex, 0, moved);
      update(next);
    }
    setDragFrom(null);
  }

  function toPayload(): BuilderSection[] {
    return sections.map((s) => ({
      title: s.title,
      items: s.items.map(({ title, requirement, source, is_hold_point }) => ({ title, requirement, source, is_hold_point })),
    }));
  }

  function save(thenPublish?: boolean) {
    startTransition(async () => {
      const saved = await saveTemplate(templateId, name, description, toPayload());
      if (saved.error || thenPublish === undefined) {
        setResult(saved);
        if (!saved.error) setDirty(false);
        return;
      }
      setDirty(false);
      setResult(await setTemplatePublished(templateId, thenPublish));
    });
  }

  return (
    <div className="space-y-6 pb-24 lg:pb-0">
      <section className="space-y-3 rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
        <label className="block">
          <span className="mb-1 block text-sm font-medium text-slate-700">Template name</span>
          <input value={name} onChange={(e) => { setName(e.target.value); setDirty(true); }} className={inputClass} />
        </label>
        <label className="block">
          <span className="mb-1 block text-sm font-medium text-slate-700">Description</span>
          <input
            value={description}
            onChange={(e) => { setDescription(e.target.value); setDirty(true); }}
            className={inputClass}
            placeholder="Optional"
          />
        </label>
      </section>

      <p className="hidden text-sm text-slate-500 lg:block">Drag sections and items by the ⠿ handle to reorder them.</p>

      {sections.map((section, si) => (
        <section
          key={section.key}
          className={`rounded-2xl bg-white shadow-sm ring-1 ${dragFrom ? "ring-dashed ring-slate-300" : "ring-slate-200"}`}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.stopPropagation();
            drop({ section: si, item: null });
          }}
        >
          <div className="flex items-center gap-2 border-b border-slate-200 p-3 sm:p-4">
            <span
              draggable
              onDragStart={() => setDragFrom({ section: si, item: null })}
              className="hidden cursor-grab select-none text-xl text-slate-400 lg:inline"
              aria-hidden
            >
              ⠿
            </span>
            <input
              value={section.title}
              onChange={(e) => updateSection(si, { title: e.target.value })}
              aria-label="Section title"
              placeholder="Section title"
              className={`${inputClass} font-semibold`}
            />
            <div className="flex shrink-0 gap-1 lg:hidden">
              <IconButton label="Move section up" onClick={() => si > 0 && update(move(sections, si, si - 1))}>↑</IconButton>
              <IconButton label="Move section down" onClick={() => si < sections.length - 1 && update(move(sections, si, si + 1))}>↓</IconButton>
            </div>
            <IconButton
              label="Delete section"
              onClick={() => {
                if (section.items.length === 0 || window.confirm(`Delete "${section.title || "this section"}" and its items?`)) {
                  update(sections.filter((_, i) => i !== si));
                }
              }}
            >
              ✕
            </IconButton>
          </div>

          <ul className="divide-y divide-slate-100">
            {section.items.map((item, ii) => (
              <li
                key={item.key}
                className="flex gap-2 p-3 sm:p-4"
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.stopPropagation();
                  drop({ section: si, item: ii });
                }}
              >
                <span
                  draggable
                  onDragStart={(e) => {
                    e.stopPropagation();
                    setDragFrom({ section: si, item: ii });
                  }}
                  className="hidden cursor-grab select-none pt-2 text-xl text-slate-400 lg:inline"
                  aria-hidden
                >
                  ⠿
                </span>
                <div className="grid flex-1 gap-2 sm:grid-cols-2">
                  <input
                    value={item.title}
                    onChange={(e) => updateItem(si, ii, { title: e.target.value })}
                    aria-label="What's checked"
                    placeholder="What's checked, e.g. Concrete cover to mesh"
                    className={`${inputClass} sm:col-span-2`}
                  />
                  <input
                    value={item.requirement}
                    onChange={(e) => updateItem(si, ii, { requirement: e.target.value })}
                    aria-label="Requirement"
                    placeholder="Requirement, e.g. 50mm min"
                    className={inputClass}
                  />
                  <input
                    value={item.source}
                    onChange={(e) => updateItem(si, ii, { source: e.target.value })}
                    aria-label="Source"
                    placeholder="Source, e.g. Spec 3101 cl. 4.3"
                    className={inputClass}
                  />
                  <label className="flex items-center gap-2 text-sm text-slate-700">
                    <input
                      type="checkbox"
                      checked={item.is_hold_point}
                      onChange={(e) => updateItem(si, ii, { is_hold_point: e.target.checked })}
                      className="h-5 w-5 accent-teal-700"
                    />
                    Hold point
                  </label>
                </div>
                <div className="flex shrink-0 flex-col gap-1">
                  <span className="flex flex-col gap-1 lg:hidden">
                    <IconButton label="Move item up" onClick={() => moveItem(si, ii, ii - 1)}>↑</IconButton>
                    <IconButton label="Move item down" onClick={() => moveItem(si, ii, ii + 1)}>↓</IconButton>
                  </span>
                  <IconButton
                    label="Delete item"
                    onClick={() => updateSection(si, { items: section.items.filter((_, i) => i !== ii) })}
                  >
                    ✕
                  </IconButton>
                </div>
              </li>
            ))}
          </ul>
          <div className="p-3 sm:p-4">
            <button
              type="button"
              onClick={() =>
                updateSection(si, {
                  items: [...section.items, { key: key(), title: "", requirement: "", source: "", is_hold_point: false }],
                })
              }
              className="text-sm font-medium text-teal-700 underline"
            >
              Add item
            </button>
          </div>
        </section>
      ))}

      <button
        type="button"
        onClick={() => update([...sections, { key: key(), title: "", items: [] }])}
        className="w-full rounded-2xl border border-dashed border-slate-300 bg-white p-4 text-sm font-medium text-teal-700"
      >
        Add section
      </button>

      {/* Save bar: sticks above the bottom navigation on phone */}
      <div className="fixed inset-x-0 bottom-16 z-10 border-t border-slate-200 bg-white p-3 lg:static lg:rounded-2xl lg:border lg:p-4">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-3">
          <button
            type="button"
            disabled={pending}
            onClick={() => save()}
            className="rounded-lg bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-60"
          >
            {pending ? "Saving…" : "Save"}
          </button>
          <button
            type="button"
            disabled={pending}
            onClick={() => save(!published)}
            className="rounded-lg border border-slate-300 px-4 py-2.5 text-sm font-medium disabled:opacity-60"
          >
            {published ? "Move back to draft" : "Save and publish"}
          </button>
          <span className="text-sm">
            {result.error ? (
              <span role="alert" className="text-red-700">{result.error}</span>
            ) : result.message ? (
              <span role="status" className="text-teal-800">{result.message}</span>
            ) : dirty ? (
              <span className="text-amber-800">Unsaved changes</span>
            ) : null}
          </span>
          <button
            type="button"
            disabled={pending}
            onClick={() => {
              if (window.confirm("Delete this template? Sheets already made from it keep their own copy.")) {
                startTransition(async () => setResult(await deleteTemplate(templateId)));
              }
            }}
            className="ml-auto text-sm text-red-700 underline"
          >
            Delete template
          </button>
        </div>
      </div>
    </div>
  );
}

function IconButton({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className="flex h-10 w-10 items-center justify-center rounded-lg border border-slate-300 text-slate-700 hover:bg-slate-100"
    >
      {children}
    </button>
  );
}
