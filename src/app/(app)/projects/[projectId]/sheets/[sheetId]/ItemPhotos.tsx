"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { AddPhotoButton } from "@/components/photos/AddPhotoButton";
import { Lightbox } from "@/components/photos/Lightbox";
import { PhotoStrip } from "@/components/photos/PhotoStrip";
import { usePhotoQueue } from "@/components/photos/PhotoQueue";
import { TradeTagBar } from "@/components/photos/TradeTagBar";
import { mostUsedTrades } from "@/lib/photos/stamp";
import type { QaItem, SheetPhoto } from "@/lib/types";
import { removePhoto, setItemTrade, setPhotoTrade } from "../photo-actions";

type Option = { value: string; label: string };

// An item's photos: add (camera or gallery), tag a trade, view full screen.
export function ItemPhotos({
  projectId,
  item,
  photos,
  trades,
  tradeUsage,
  myId,
  canAdd,
  canSetItemTrade,
  canRemove,
  isStaff,
}: {
  projectId: string;
  item: QaItem;
  photos: SheetPhoto[]; // saved photos on this item
  trades: Option[];
  tradeUsage: Record<string, number>;
  myId: string;
  canAdd: boolean;
  canSetItemTrade: boolean;
  canRemove: boolean;
  isStaff: boolean;
}) {
  const queue = usePhotoQueue();
  const router = useRouter();
  const [justAdded, setJustAdded] = useState<string[]>([]);
  const [viewing, setViewing] = useState<string | null>(null);
  const queued = queue.photos.filter((p) => p.ownerId === item.id && !p.commentId);

  function add(files: File[], source: "camera" | "gallery") {
    setJustAdded(queue.addFiles(files, { ownerId: item.id, source }));
  }

  async function pickTrade(tradeId: string, alsoSetItem: boolean) {
    queue.setTrade(justAdded, tradeId);
    setJustAdded([]);
    if (alsoSetItem) {
      await setItemTrade(projectId, item.id, tradeId);
      router.refresh();
    }
  }

  return (
    <section aria-labelledby={`photos-${item.id}`} className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <h4 id={`photos-${item.id}`} className="text-sm font-semibold text-slate-700">Photos</h4>
        {canAdd && <AddPhotoButton onFiles={add} />}
      </div>
      {justAdded.length > 0 && trades.length > 0 && (
        <TradeTagBar
          trades={mostUsedTrades(trades, tradeUsage)}
          count={justAdded.length}
          offerItemTrade={canSetItemTrade && !item.trade_id}
          onPick={pickTrade}
          onSkip={() => setJustAdded([])}
        />
      )}
      <PhotoStrip saved={photos} queued={queued} trades={trades} onOpen={setViewing} onRetry={queue.retry} />
      {photos.length === 0 && queued.length === 0 && <p className="text-sm text-slate-500">No photos yet.</p>}
      {viewing && (
        <Lightbox
          photos={photos}
          startId={viewing}
          trades={trades}
          canChangeTrade={(photo) => isStaff || photo.uploaded_by === myId}
          canRemove={canRemove}
          onTrade={(photoId, tradeId) => setPhotoTrade(projectId, [photoId], tradeId)}
          onRemove={(photoId, reason) => removePhoto(projectId, photoId, reason)}
          onClose={() => setViewing(null)}
        />
      )}
    </section>
  );
}
