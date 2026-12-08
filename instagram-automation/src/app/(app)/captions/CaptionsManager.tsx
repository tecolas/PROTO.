"use client";

import { useCallback, useEffect, useState } from "react";
import { AiCaptionModal } from "@/components/AiCaptionModal";
import { IconCopy, IconPlus, IconSparkles, IconTrash } from "@/components/icons";
import { Modal } from "@/components/Modal";
import { useToast } from "@/components/Toast";
import { CAPTION_MAX, captionLength, countHashtags, formatHashtags } from "@/lib/caption-utils";
import { api } from "@/lib/client/api";
import type { CaptionTemplate } from "@/lib/types";

type Draft = Pick<CaptionTemplate, "title" | "body" | "hashtags" | "category"> & { id?: number };
const EMPTY: Draft = { title: "", body: "", hashtags: "", category: "" };

export function CaptionsManager() {
  const toast = useToast();
  const [items, setItems] = useState<CaptionTemplate[]>([]);
  const [q, setQ] = useState("");
  const [editing, setEditing] = useState<Draft | null>(null);
  const [aiOpen, setAiOpen] = useState(false);

  const load = useCallback(() => {
    api<{ captions: CaptionTemplate[] }>(`/api/captions${q ? `?q=${encodeURIComponent(q)}` : ""}`).then((r) => setItems(r.captions)).catch((e) => toast("error", e.message));
  }, [q, toast]);
  useEffect(() => {
    const t = setTimeout(load, 200);
    return () => clearTimeout(t);
  }, [load]);

  async function save() {
    if (!editing) return;
    try {
      const body = { ...editing, hashtags: editing.hashtags ? formatHashtags(editing.hashtags) : "" };
      if (editing.id) await api(`/api/captions/${editing.id}`, { method: "PATCH", json: body });
      else await api("/api/captions", { method: "POST", json: body });
      toast("success", "Legenda salva.");
      setEditing(null);
      load();
    } catch (e) {
      toast("error", (e as Error).message);
    }
  }

  async function remove(t: CaptionTemplate) {
    if (!confirm(`Excluir “${t.title}”?`)) return;
    await api(`/api/captions/${t.id}`, { method: "DELETE" });
    load();
  }

  const categories = [...new Set(items.map((i) => i.category).filter(Boolean))];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="page-title">Gerenciador de legendas</h1>
          <p className="page-sub">Modelos reutilizáveis de legendas e grupos de hashtags.</p>
        </div>
        <div className="flex gap-2">
          <button className="btn-secondary" onClick={() => setAiOpen(true)}><IconSparkles width={16} height={16} /> Criar com IA</button>
          <button className="btn-primary" onClick={() => setEditing({ ...EMPTY })}><IconPlus width={16} height={16} /> Nova legenda</button>
        </div>
      </div>
      <input className="input max-w-sm" placeholder="Buscar..." value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        {items.map((t) => (
          <div key={t.id} className="card card-pad flex flex-col">
            <div className="flex items-start justify-between gap-2">
              <h3 className="font-semibold">{t.title}</h3>
              {t.category && <span className="rounded bg-slate-100 px-1.5 py-0.5 text-xs text-slate-600">{t.category}</span>}
            </div>
            <p className="mt-2 line-clamp-5 flex-1 whitespace-pre-line text-sm text-slate-700">{t.body}</p>
            {t.hashtags && <p className="mt-2 line-clamp-2 text-xs text-accent">{t.hashtags}</p>}
            <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-3">
              <span className="text-xs text-slate-500">{captionLength(t.body)} car. · {countHashtags(t.hashtags)} hashtags</span>
              <div className="flex gap-1">
                <button className="btn-ghost btn-sm" title="Copiar" onClick={() => { navigator.clipboard.writeText([t.body, t.hashtags].filter(Boolean).join("\n\n")); toast("success", "Copiada."); }}><IconCopy width={14} height={14} /></button>
                <button className="btn-ghost btn-sm" onClick={() => setEditing({ ...t })}>Editar</button>
                <button className="btn-ghost btn-sm text-red-700" title="Excluir" onClick={() => remove(t)}><IconTrash width={14} height={14} /></button>
              </div>
            </div>
          </div>
        ))}
        {items.length === 0 && <p className="col-span-full py-10 text-center text-sm text-slate-500">Nenhuma legenda salva.</p>}
      </div>

      <Modal open={!!editing} onClose={() => setEditing(null)} title={editing?.id ? "Editar legenda" : "Nova legenda"} wide>
        {editing && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-[2fr_1fr]">
              <div>
                <label className="label" htmlFor="t">Título</label>
                <input id="t" className="input" value={editing.title} onChange={(e) => setEditing({ ...editing, title: e.target.value })} />
              </div>
              <div>
                <label className="label" htmlFor="c">Categoria</label>
                <input id="c" className="input" list="cats" value={editing.category} onChange={(e) => setEditing({ ...editing, category: e.target.value })} placeholder="Promoção, Institucional..." />
                <datalist id="cats">{categories.map((c) => <option key={c} value={c} />)}</datalist>
              </div>
            </div>
            <div>
              <label className="label" htmlFor="b">Texto</label>
              <textarea id="b" className="input min-h-48" value={editing.body} onChange={(e) => setEditing({ ...editing, body: e.target.value })} />
              <p className="mt-1 text-xs text-slate-500">{captionLength(editing.body)}/{CAPTION_MAX} caracteres</p>
            </div>
            <div>
              <label className="label" htmlFor="h">Hashtags</label>
              <textarea id="h" className="input min-h-20" value={editing.hashtags} onChange={(e) => setEditing({ ...editing, hashtags: e.target.value })} placeholder="#marca #produto #promoção" />
            </div>
            <div className="flex justify-end gap-2">
              <button className="btn-secondary" onClick={() => setEditing(null)}>Cancelar</button>
              <button className="btn-primary" onClick={save} disabled={!editing.title.trim()}>Salvar</button>
            </div>
          </div>
        )}
      </Modal>
      <AiCaptionModal
        open={aiOpen}
        onClose={() => setAiOpen(false)}
        postType="image"
        mediaIds={[]}
        currentCaption=""
        onUse={(s) => setEditing({ title: s.caption.split("\n")[0].slice(0, 60), body: s.caption, hashtags: formatHashtags(s.hashtags), category: "" })}
      />
    </div>
  );
}
