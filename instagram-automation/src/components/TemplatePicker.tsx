"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/client/api";
import type { CaptionTemplate } from "@/lib/types";
import { Modal } from "./Modal";

export function TemplatePicker({ open, onClose, onUse }: { open: boolean; onClose: () => void; onUse: (t: CaptionTemplate, mode: "replace" | "append") => void }) {
  const [items, setItems] = useState<CaptionTemplate[]>([]);
  const [q, setQ] = useState("");
  useEffect(() => {
    if (open) api<{ captions: CaptionTemplate[] }>("/api/captions").then((r) => setItems(r.captions));
  }, [open]);
  const filtered = items.filter((t) => !q || `${t.title} ${t.body} ${t.category}`.toLowerCase().includes(q.toLowerCase()));
  return (
    <Modal open={open} onClose={onClose} title="Inserir legenda salva" wide>
      <input className="input mb-4" placeholder="Buscar..." value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="space-y-3">
        {filtered.map((t) => (
          <div key={t.id} className="rounded-lg border border-slate-200 p-3">
            <div className="flex items-center justify-between gap-2">
              <p className="font-medium">{t.title}</p>
              {t.category && <span className="rounded bg-slate-100 px-1.5 py-0.5 text-xs text-slate-600">{t.category}</span>}
            </div>
            <p className="mt-1 line-clamp-3 whitespace-pre-line text-sm text-slate-600">{t.body}</p>
            {t.hashtags && <p className="mt-1 truncate text-xs text-accent">{t.hashtags}</p>}
            <div className="mt-2 flex justify-end gap-2">
              <button className="btn-ghost btn-sm" onClick={() => { onUse(t, "append"); onClose(); }}>Adicionar ao final</button>
              <button className="btn-secondary btn-sm" onClick={() => { onUse(t, "replace"); onClose(); }}>Substituir legenda</button>
            </div>
          </div>
        ))}
        {filtered.length === 0 && <p className="py-6 text-center text-sm text-slate-500">Nenhuma legenda salva. Crie modelos em “Legendas”.</p>}
      </div>
    </Modal>
  );
}
