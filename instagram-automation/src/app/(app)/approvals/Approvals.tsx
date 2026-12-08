"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useApp } from "@/components/AppContext";
import { IconCheck, IconX } from "@/components/icons";
import { PostPreview } from "@/components/PostPreview";
import { TypeBadge } from "@/components/StatusBadge";
import { useToast } from "@/components/Toast";
import { api } from "@/lib/client/api";
import { fmtDateTime } from "@/lib/client/format";
import type { PostWithMedia } from "@/lib/types";

export function Approvals() {
  const { timezone, requireApproval } = useApp();
  const toast = useToast();
  const [posts, setPosts] = useState<PostWithMedia[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(() => {
    api<{ posts: PostWithMedia[] }>("/api/posts?status=pending_approval")
      .then((r) => setPosts(r.posts))
      .catch((e) => toast("error", e.message))
      .finally(() => setLoading(false));
  }, [toast]);
  useEffect(load, [load]);

  async function act(p: PostWithMedia, action: "approve" | "reject") {
    let reason: string | undefined;
    if (action === "reject") {
      const r = prompt("Motivo da rejeição:");
      if (r === null) return;
      reason = r;
    }
    try {
      await api(`/api/posts/${p.id}/actions`, { method: "POST", json: { action, reason } });
      toast("success", action === "approve" ? `#${p.id} aprovada e agendada.` : `#${p.id} rejeitada.`);
      load();
    } catch (e) {
      toast("error", (e as Error).message);
    }
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="page-title">Aprovações</h1>
        <p className="page-sub">
          Revise cada publicação antes do envio.{" "}
          {requireApproval ? "A aprovação está obrigatória." : "A aprovação está opcional (ative em Configurações para torná-la obrigatória)."}
        </p>
      </div>
      {loading ? <p className="text-sm text-slate-500">Carregando...</p> : posts.length === 0 ? (
        <p className="card card-pad text-center text-sm text-slate-500">Nenhuma publicação aguardando aprovação.</p>
      ) : (
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
          {posts.map((p) => (
            <div key={p.id} className="card flex flex-col">
              <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
                <Link href={`/posts/${p.id}`} className="font-medium hover:underline">#{p.id} {p.title}</Link>
                <TypeBadge type={p.type} />
              </div>
              <div className="flex-1 p-4">
                <PostPreview type={p.type} media={p.media} caption={p.caption} />
                <p className="mt-3 text-sm text-slate-600">Agendada para <strong>{fmtDateTime(p.scheduled_at, timezone)}</strong></p>
              </div>
              <div className="flex gap-2 border-t border-slate-100 p-3">
                <button className="btn-primary flex-1" onClick={() => act(p, "approve")}><IconCheck width={15} height={15} /> Aprovar</button>
                <button className="btn-danger flex-1" onClick={() => act(p, "reject")}><IconX width={15} height={15} /> Rejeitar</button>
                <Link href={`/posts/${p.id}`} className="btn-secondary">Editar</Link>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
