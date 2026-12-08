"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useApp } from "@/components/AppContext";
import { IconExternal } from "@/components/icons";
import { PostThumb } from "@/components/PostThumb";
import { StatusBadge, TypeBadge } from "@/components/StatusBadge";
import { useToast } from "@/components/Toast";
import { api } from "@/lib/client/api";
import { fmtDateTime } from "@/lib/client/format";
import type { PostWithMedia } from "@/lib/types";

export function History() {
  const { timezone } = useApp();
  const toast = useToast();
  const [show, setShow] = useState<"published" | "failed">("published");
  const [posts, setPosts] = useState<PostWithMedia[]>([]);
  const [q, setQ] = useState("");

  useEffect(() => {
    const qs = new URLSearchParams({ status: show, orderBy: show === "published" ? "published_at" : "updated_at", direction: "desc", limit: "500" });
    if (q) qs.set("q", q);
    const t = setTimeout(() => api<{ posts: PostWithMedia[] }>(`/api/posts?${qs}`).then((r) => setPosts(r.posts)).catch((e) => toast("error", e.message)), 200);
    return () => clearTimeout(t);
  }, [show, q, toast]);

  function exportCsv() {
    const rows = [["id", "tipo", "status", "agendada_para", "publicada_em", "ig_media_id", "link", "legenda"]];
    for (const p of posts) rows.push([String(p.id), p.type, p.status, p.scheduled_at ?? "", p.published_at ?? "", p.ig_media_id ?? "", p.ig_permalink ?? "", p.caption]);
    const csv = rows.map((r) => r.map((c) => `"${c.replace(/"/g, '""')}"`).join(",")).join("\n");
    const url = URL.createObjectURL(new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `historico-${show}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="page-title">Histórico de publicações</h1>
          <p className="page-sub">Tudo o que foi publicado (ou falhou definitivamente) pela plataforma.</p>
        </div>
        <button className="btn-secondary" onClick={exportCsv} disabled={!posts.length}>Exportar CSV</button>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <div className="inline-flex rounded-lg border border-slate-300 p-0.5">
          {(["published", "failed"] as const).map((s) => (
            <button key={s} onClick={() => setShow(s)} className={`rounded-md px-3 py-1 text-sm ${show === s ? "bg-slate-900 text-white" : "text-slate-600"}`}>
              {s === "published" ? "Publicadas" : "Falhas"}
            </button>
          ))}
        </div>
        <input className="input max-w-xs" placeholder="Buscar..." value={q} onChange={(e) => setQ(e.target.value)} />
        <span className="text-sm text-slate-500">{posts.length} registro(s)</span>
      </div>
      <div className="card overflow-x-auto">
        <table className="table">
          <thead>
            <tr><th>Publicação</th><th>Formato</th><th>Status</th><th>{show === "published" ? "Publicada em" : "Última atualização"}</th><th>Tentativas</th><th>Instagram</th></tr>
          </thead>
          <tbody>
            {posts.map((p) => (
              <tr key={p.id}>
                <td>
                  <Link href={`/posts/${p.id}`} className="flex items-center gap-3">
                    <PostThumb media={p.media} className="h-11 w-11" />
                    <span className="min-w-0">
                      <span className="block max-w-md truncate font-medium">{p.title || p.caption.slice(0, 70) || `#${p.id}`}</span>
                      {show === "failed" && p.last_error && <span className="block max-w-md truncate text-xs text-red-700">{p.last_error}</span>}
                    </span>
                  </Link>
                </td>
                <td><TypeBadge type={p.type} /></td>
                <td><StatusBadge status={p.status} size="sm" /></td>
                <td className="whitespace-nowrap tabular-nums">{fmtDateTime(show === "published" ? p.published_at : p.updated_at, timezone)}</td>
                <td className="tabular-nums">{p.attempts}</td>
                <td>
                  {p.ig_permalink ? (
                    <a className="inline-flex items-center gap-1 text-accent hover:underline" href={p.ig_permalink} target="_blank" rel="noreferrer">Abrir <IconExternal width={12} height={12} /></a>
                  ) : p.ig_media_id ? <span className="text-xs text-slate-500">{p.ig_media_id}</span> : "—"}
                </td>
              </tr>
            ))}
            {posts.length === 0 && <tr><td colSpan={6} className="py-10 text-center text-slate-500">Nenhum registro.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
