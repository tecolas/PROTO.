"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/client/api";
import { fmtDuration } from "@/lib/client/format";
import type { MediaItem } from "@/lib/types";
import { IconCheck } from "./icons";
import { MediaUploader } from "./MediaUploader";
import { Modal } from "./Modal";
import { MediaThumb } from "./PostThumb";

export function MediaPicker({
  open,
  onClose,
  onSelect,
  kind,
  multiple,
  initial = [],
}: {
  open: boolean;
  onClose: () => void;
  onSelect: (items: MediaItem[]) => void;
  kind?: "image" | "video";
  multiple?: boolean;
  initial?: MediaItem[];
}) {
  const [items, setItems] = useState<MediaItem[]>([]);
  const [selected, setSelected] = useState<MediaItem[]>(initial);
  const [q, setQ] = useState("");

  useEffect(() => {
    if (!open) return;
    setSelected(initial);
    const qs = new URLSearchParams();
    if (kind) qs.set("kind", kind);
    api<{ media: MediaItem[] }>(`/api/media?${qs}`).then((r) => setItems(r.media));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, kind]);

  const filtered = items.filter((m) => !q || `${m.original_name} ${m.tags}`.toLowerCase().includes(q.toLowerCase()));
  const toggle = (m: MediaItem) => {
    if (!multiple) return setSelected([m]);
    setSelected((s) => (s.some((x) => x.id === m.id) ? s.filter((x) => x.id !== m.id) : s.length >= 10 ? s : [...s, m]));
  };

  return (
    <Modal open={open} onClose={onClose} title="Selecionar mídia" wide>
      <div className="space-y-4">
        <MediaUploader compact onUploaded={(m) => {
          const ok = m.filter((x) => !kind || x.kind === kind);
          setItems((cur) => [...ok, ...cur.filter((c) => !ok.some((o) => o.id === c.id))]);
          if (multiple) setSelected((s) => [...s, ...ok.filter((o) => !s.some((x) => x.id === o.id))].slice(0, 10));
          else if (ok[0]) setSelected([ok[0]]);
        }} />
        <input className="input" placeholder="Buscar por nome ou tag..." value={q} onChange={(e) => setQ(e.target.value)} />
        <div className="grid grid-cols-3 gap-3 sm:grid-cols-5">
          {filtered.map((m) => {
            const idx = selected.findIndex((s) => s.id === m.id);
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => toggle(m)}
                className={`relative overflow-hidden rounded-lg border-2 text-left ${idx >= 0 ? "border-accent" : "border-transparent hover:border-slate-300"}`}
              >
                <MediaThumb media={m} className="aspect-square w-full" />
                {idx >= 0 && (
                  <span className="absolute right-1 top-1 grid h-6 w-6 place-items-center rounded-full bg-accent text-xs font-semibold text-white">
                    {multiple ? idx + 1 : <IconCheck width={14} height={14} />}
                  </span>
                )}
                <p className="truncate px-1 py-1 text-[11px] text-slate-600">
                  {m.original_name} {m.kind === "video" && `· ${fmtDuration(m.duration_sec)}`}
                </p>
              </button>
            );
          })}
          {filtered.length === 0 && <p className="col-span-full py-8 text-center text-sm text-slate-500">Nenhuma mídia encontrada.</p>}
        </div>
        <div className="flex items-center justify-between border-t border-slate-200 pt-4">
          <p className="text-sm text-slate-500">{selected.length} selecionada(s){multiple ? " · máx. 10" : ""}</p>
          <div className="flex gap-2">
            <button className="btn-secondary" onClick={onClose}>Cancelar</button>
            <button className="btn-primary" disabled={!selected.length} onClick={() => { onSelect(selected); onClose(); }}>
              Usar selecionada(s)
            </button>
          </div>
        </div>
      </div>
    </Modal>
  );
}
