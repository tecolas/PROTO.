"use client";

/* eslint-disable @next/next/no-img-element */
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { IconTrash } from "@/components/icons";
import { MediaUploader } from "@/components/MediaUploader";
import { Modal } from "@/components/Modal";
import { MediaThumb } from "@/components/PostThumb";
import { useToast } from "@/components/Toast";
import { api } from "@/lib/client/api";
import { fmtBytes, fmtDuration } from "@/lib/client/format";
import type { MediaItem } from "@/lib/types";

function ratioInfo(m: MediaItem) {
  if (!m.width || !m.height) return null;
  const r = m.width / m.height;
  const feedOk = r >= 0.795 && r <= 1.915;
  return { label: `${m.width}×${m.height}`, feedOk, reelOk: Math.abs(r - 9 / 16) < 0.05 };
}

export function MediaLibrary() {
  const toast = useToast();
  const [items, setItems] = useState<MediaItem[]>([]);
  const [kind, setKind] = useState<"" | "image" | "video">("");
  const [q, setQ] = useState("");
  const [editing, setEditing] = useState<MediaItem | null>(null);

  const load = useCallback(() => {
    const qs = new URLSearchParams();
    if (kind) qs.set("kind", kind);
    if (q) qs.set("q", q);
    api<{ media: MediaItem[] }>(`/api/media?${qs}`).then((r) => setItems(r.media)).catch((e) => toast("error", e.message));
  }, [kind, q, toast]);
  useEffect(() => {
    const t = setTimeout(load, 200);
    return () => clearTimeout(t);
  }, [load]);

  async function save() {
    if (!editing) return;
    try {
      await api(`/api/media/${editing.id}`, { method: "PATCH", json: { alt_text: editing.alt_text, tags: editing.tags } });
      toast("success", "Mídia atualizada.");
      setEditing(null);
      load();
    } catch (e) {
      toast("error", (e as Error).message);
    }
  }

  async function remove(m: MediaItem) {
    if (!confirm(`Excluir "${m.original_name}" definitivamente?`)) return;
    try {
      await api(`/api/media/${m.id}`, { method: "DELETE" });
      toast("success", "Mídia excluída.");
      setEditing(null);
      load();
    } catch (e) {
      toast("error", (e as Error).message);
    }
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="page-title">Biblioteca de mídias</h1>
        <p className="page-sub">Imagens e vídeos disponíveis para suas publicações.</p>
      </div>
      <MediaUploader onUploaded={load} />
      <div className="flex flex-wrap items-center gap-3">
        <input className="input max-w-xs" placeholder="Buscar por nome, tag ou descrição..." value={q} onChange={(e) => setQ(e.target.value)} />
        <div className="inline-flex rounded-lg border border-slate-300 p-0.5">
          {([["", "Todas"], ["image", "Imagens"], ["video", "Vídeos"]] as const).map(([k, l]) => (
            <button key={k} className={`rounded-md px-3 py-1 text-sm ${kind === k ? "bg-slate-900 text-white" : "text-slate-600"}`} onClick={() => setKind(k)}>
              {l}
            </button>
          ))}
        </div>
        <span className="text-sm text-slate-500">{items.length} item(ns)</span>
      </div>
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
        {items.map((m) => {
          const r = ratioInfo(m);
          return (
            <button key={m.id} type="button" onClick={() => setEditing({ ...m })} className="card overflow-hidden text-left transition hover:shadow-md">
              <MediaThumb media={m} className="aspect-square w-full rounded-none" />
              <div className="space-y-0.5 p-2.5">
                <p className="truncate text-sm font-medium">{m.original_name}</p>
                <p className="text-xs text-slate-500">
                  {m.kind === "video" ? `Vídeo ${fmtDuration(m.duration_sec)}` : "Imagem"} · {fmtBytes(m.size_bytes)}
                </p>
                <p className="text-xs text-slate-500">
                  {r?.label}
                  {m.kind === "image" && r && !r.feedOk && <span className="ml-1 text-red-700">· proporção fora do feed</span>}
                  {(m.usage_count ?? 0) > 0 && <span> · em {m.usage_count} post(s)</span>}
                </p>
              </div>
            </button>
          );
        })}
      </div>
      {items.length === 0 && <p className="py-10 text-center text-sm text-slate-500">Nenhuma mídia ainda. Envie arquivos acima.</p>}

      <Modal open={!!editing} onClose={() => setEditing(null)} title="Detalhes da mídia" wide>
        {editing && (
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
            <div className="overflow-hidden rounded-lg bg-slate-900">
              {editing.kind === "image" ? (
                <img src={editing.url} alt={editing.alt_text} className="max-h-[60vh] w-full object-contain" />
              ) : (
                <video src={editing.url} controls className="max-h-[60vh] w-full" />
              )}
            </div>
            <div className="space-y-4">
              <dl className="grid grid-cols-2 gap-2 text-sm">
                <dt className="text-slate-500">Arquivo</dt><dd className="truncate">{editing.original_name}</dd>
                <dt className="text-slate-500">Tipo</dt><dd>{editing.mime_type}</dd>
                <dt className="text-slate-500">Tamanho</dt><dd>{fmtBytes(editing.size_bytes)}</dd>
                <dt className="text-slate-500">Dimensões</dt><dd>{editing.width ? `${editing.width}×${editing.height}` : "—"}</dd>
                {editing.kind === "video" && (<><dt className="text-slate-500">Duração</dt><dd>{fmtDuration(editing.duration_sec) || "—"}</dd></>)}
              </dl>
              <div>
                <label className="label" htmlFor="alt">Descrição / texto alternativo</label>
                <textarea id="alt" className="input min-h-24" value={editing.alt_text} onChange={(e) => setEditing({ ...editing, alt_text: e.target.value })} />
                <p className="mt-1 text-xs text-slate-500">Enviado como texto alternativo em imagens (acessibilidade).</p>
              </div>
              <div>
                <label className="label" htmlFor="tags">Tags (para busca)</label>
                <input id="tags" className="input" value={editing.tags} onChange={(e) => setEditing({ ...editing, tags: e.target.value })} placeholder="produto, verão, promoção" />
              </div>
              <div className="flex flex-wrap justify-between gap-2 pt-2">
                <button className="btn-danger" onClick={() => remove(editing)}><IconTrash width={15} height={15} /> Excluir</button>
                <div className="flex gap-2">
                  <Link className="btn-secondary" href={`/posts/new?media=${editing.id}`}>Criar publicação</Link>
                  <button className="btn-primary" onClick={save}>Salvar</button>
                </div>
              </div>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
