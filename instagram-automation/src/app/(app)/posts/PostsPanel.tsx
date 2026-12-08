"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useApp } from "@/components/AppContext";
import { IconPlus } from "@/components/icons";
import { PostThumb } from "@/components/PostThumb";
import { StatusBadge, TypeBadge } from "@/components/StatusBadge";
import { useToast } from "@/components/Toast";
import { api } from "@/lib/client/api";
import { fmtDateTime } from "@/lib/client/format";
import type { PostWithMedia } from "@/lib/types";

const TABS = [
  { key: "queue", label: "Na fila", status: "scheduled,publishing" },
  { key: "pending", label: "Aguardando aprovação", status: "pending_approval" },
  { key: "draft", label: "Rascunhos", status: "draft,rejected" },
  { key: "failed", label: "Com falha", status: "failed" },
  { key: "all", label: "Todas", status: "" },
];

export function PostsPanel() {
  const { timezone } = useApp();
  const toast = useToast();
  const [tab, setTab] = useState(TABS[0]);
  const [type, setType] = useState("");
  const [q, setQ] = useState("");
  const [posts, setPosts] = useState<PostWithMedia[]>([]);
  const [selected, setSelected] = useState<Set<number>>(new Set());

  const load = useCallback(() => {
    const qs = new URLSearchParams({ limit: "500" });
    if (tab.status) qs.set("status", tab.status);
    if (type) qs.set("type", type);
    if (q) qs.set("q", q);
    if (tab.key === "all") {
      qs.set("orderBy", "updated_at");
      qs.set("direction", "desc");
    }
    api<{ posts: PostWithMedia[] }>(`/api/posts?${qs}`).then((r) => { setPosts(r.posts); setSelected(new Set()); }).catch((e) => toast("error", e.message));
  }, [tab, type, q, toast]);

  useEffect(() => {
    const t = setTimeout(load, 200);
    return () => clearTimeout(t);
  }, [load]);

  async function bulk(action: string) {
    const ids = [...selected];
    let ok = 0;
    const errors: string[] = [];
    for (const id of ids) {
      try {
        await api(`/api/posts/${id}/actions`, { method: "POST", json: { action } });
        ok++;
      } catch (e) {
        errors.push(`#${id}: ${(e as Error).message}`);
      }
    }
    if (ok) toast("success", `${ok} publicação(ões) atualizada(s).`);
    if (errors.length) toast("error", errors.join("\n"));
    load();
  }

  const toggle = (id: number) => setSelected((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="page-title">Painel de agendamentos</h1>
          <p className="page-sub">Gerencie a fila automática, rascunhos e publicações com falha.</p>
        </div>
        <Link href="/posts/new" className="btn-primary"><IconPlus width={16} height={16} /> Nova publicação</Link>
      </div>

      <div className="flex flex-wrap gap-1 border-b border-slate-200">
        {TABS.map((t) => (
          <button key={t.key} onClick={() => setTab(t)} className={`-mb-px border-b-2 px-3 py-2 text-sm ${tab.key === t.key ? "border-accent font-medium text-slate-900" : "border-transparent text-slate-500 hover:text-slate-800"}`}>
            {t.label}
          </button>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <input className="input max-w-xs" placeholder="Buscar na legenda ou título..." value={q} onChange={(e) => setQ(e.target.value)} />
        <select className="input w-auto" value={type} onChange={(e) => setType(e.target.value)} aria-label="Filtrar por formato">
          <option value="">Todos os formatos</option>
          <option value="image">Imagem</option>
          <option value="carousel">Carrossel</option>
          <option value="reel">Reels</option>
        </select>
        {selected.size > 0 && (
          <div className="flex items-center gap-2">
            <span className="text-sm text-slate-500">{selected.size} selecionada(s):</span>
            {tab.key === "pending" && <button className="btn-primary btn-sm" onClick={() => bulk("approve")}>Aprovar</button>}
            {tab.key === "draft" && <button className="btn-primary btn-sm" onClick={() => bulk("submit")}>Enviar para a fila</button>}
            {tab.key === "failed" && <button className="btn-primary btn-sm" onClick={() => bulk("retry")}>Tentar novamente</button>}
            {["queue", "pending", "failed"].includes(tab.key) && <button className="btn-secondary btn-sm" onClick={() => bulk("draft")}>Voltar para rascunho</button>}
          </div>
        )}
      </div>

      <div className="card overflow-x-auto">
        <table className="table">
          <thead>
            <tr>
              <th className="w-8"><span className="sr-only">Selecionar</span></th>
              <th>Publicação</th>
              <th>Formato</th>
              <th>Status</th>
              <th>Agendada para</th>
              <th>Tentativas</th>
            </tr>
          </thead>
          <tbody>
            {posts.map((p) => (
              <tr key={p.id} className="hover:bg-slate-50">
                <td><input type="checkbox" checked={selected.has(p.id)} onChange={() => toggle(p.id)} aria-label={`Selecionar #${p.id}`} /></td>
                <td>
                  <Link href={`/posts/${p.id}`} className="flex items-center gap-3">
                    <PostThumb media={p.media} className="h-11 w-11" />
                    <span className="min-w-0">
                      <span className="block max-w-md truncate font-medium">{p.title || p.caption.slice(0, 70) || `Publicação #${p.id}`}</span>
                      <span className="block text-xs text-slate-500">#{p.id}{p.last_error && p.status !== "published" ? ` · ${p.last_error.slice(0, 80)}` : ""}</span>
                    </span>
                  </Link>
                </td>
                <td><TypeBadge type={p.type} /></td>
                <td><StatusBadge status={p.status} size="sm" /></td>
                <td className="whitespace-nowrap tabular-nums">{fmtDateTime(p.scheduled_at, timezone)}</td>
                <td className="tabular-nums">{p.attempts}</td>
              </tr>
            ))}
            {posts.length === 0 && (
              <tr><td colSpan={6} className="py-10 text-center text-slate-500">Nenhuma publicação nesta visão.</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
