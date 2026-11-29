"use client";

import { useState } from "react";

type Option = { value: string; label: string };

// Shown straight after photos are added: one tap tags them to a trade.
export function TradeTagBar({
  trades,
  count,
  offerItemTrade,
  onPick,
  onSkip,
}: {
  trades: Option[]; // already ordered, most used first
  count: number;
  offerItemTrade: boolean; // the item has no trade yet and this person can set it
  onPick: (tradeId: string, alsoSetItem: boolean) => void;
  onSkip: () => void;
}) {
  const [alsoItem, setAlsoItem] = useState(true);
  return (
    <div className="space-y-2 rounded-lg bg-teal-50 p-3" role="group" aria-label="Tag a trade">
      <p className="text-sm font-medium text-teal-900">
        Which trade {count === 1 ? "is this photo" : `are these ${count} photos`} for?
      </p>
      <div className="flex gap-2 overflow-x-auto pb-1">
        {trades.map((trade) => (
          <button
            key={trade.value}
            type="button"
            onClick={() => onPick(trade.value, offerItemTrade && alsoItem)}
            className="shrink-0 rounded-full border border-teal-700 bg-white px-3 py-2 text-sm font-medium text-teal-900"
          >
            {trade.label}
          </button>
        ))}
        <button type="button" onClick={onSkip} className="shrink-0 rounded-full px-3 py-2 text-sm text-slate-600 underline">
          Skip
        </button>
      </div>
      {offerItemTrade && (
        <label className="flex items-center gap-2 text-sm text-teal-900">
          <input type="checkbox" checked={alsoItem} onChange={(e) => setAlsoItem(e.target.checked)} className="h-4 w-4 accent-teal-700" />
          Also set this item&apos;s trade
        </label>
      )}
    </div>
  );
}
