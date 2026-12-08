"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useApp } from "@/components/AppContext";
import { IconAlert, IconCheckCircle, IconClock } from "@/components/icons";
import { useToast } from "@/components/Toast";
import { api } from "@/lib/client/api";
import { fmtDateTime } from "@/lib/client/format";
import type { EventLogEntry, PublishAttempt } from "@/lib/types";

const OUTCOME: Record<PublishAttempt["outcome"], { label: string; Icon: typeof IconAlert; cls: string }> = {
  success: { label: "Sucesso", Icon: IconCheckCircle, cls: "text-good" },
  error: { label: "Erro", Icon: IconAlert, cls: "text-critical" },
  running: { label: "Em andamento", Icon: IconClock, cls: "text-accent" },
  skipped: { label: "Ignorada", Icon: IconClock, cls: "text-slate-400" },
  deferred: { label: "Adiada", Icon: IconClock, cls: "text-warning" },
};
const LEVEL = { info: "text-accent", warn: "text-warning", error: "text-critical" };

export function Logs() {
  const { timezone } = useApp();
  const toast = useToast();
  const [view, setView] = useState<"attempts" | "events">("attempts");
  const [filter, setFilter] = useState("");
  const [attempts, setAttempts] = useState<PublishAttempt[]>([]);
  const [events, setEvents] = useState<EventLogEntry[]>([]);
  const [open, setOpen] = useState<number | null>(null);

  const load = useCallback(() => {
    if (view === "attempts") {
      api<{ attempts: PublishAttempt[] }>(`/api/attempts?limit=300${filter ? `&outcome=${filter}` : ""}`).then((r) => setAttempts(r.attempts)).catch((e) => toast("error", e.message));
    } else {
      api<{ events: EventLogEntry[] }>(`/api/events?limit=300${filter ? `&level=${filter}` : ""}`).then((r) => setEvents(r.events)).catch((e) => toast("error", e.message));
    }
  }, [view, filter, toast]);
  useEffect(load, [load]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="page-title">Logs e tentativas</h1>
          <p className="page-sub">Registro de cada tentativa de publicação e eventos do sistema.</p>
        </div>
        <button className="btn-secondary" onClick={load}>Atualizar</button>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <div className="inline-flex rounded-lg border border-slate-300 p-0.5">
          {(["attempts", "events"] as const).map((v) => (
            <button key={v} onClick={() => { setView(v); setFilter(""); }} className={`rounded-md px-3 py-1 text-sm ${view === v ? "bg-slate-900 text-white" : "text-slate-600"}`}>
              {v === "attempts" ? "Tentativas de publicação" : "Eventos do sistema"}
            </button>
          ))}
        </div>
        <select className="input w-auto" value={filter} onChange={(e) => setFilter(e.target.value)} aria-label="Filtro">
          <option value="">Todos</option>
          {view === "attempts"
            ? Object.entries(OUTCOME).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)
            : (["info", "warn", "error"] as const).map((l) => <option key={l} value={l}>{l}</option>)}
        </select>
      </div>

      {view === "attempts" ? (
        <div className="card overflow-x-auto">
          <table className="table">
            <thead><tr><th>Quando</th><th>Publicação</th><th>Tentativa</th><th>Resultado</th><th>Etapa / código</th><th>Mensagem</th></tr></thead>
            <tbody>
              {attempts.map((a) => {
                const o = OUTCOME[a.outcome];
                return (
                  <tr key={a.id} className="cursor-pointer hover:bg-slate-50" onClick={() => setOpen(open === a.id ? null : a.id)}>
                    <td className="whitespace-nowrap tabular-nums">{fmtDateTime(a.started_at, timezone, { second: "2-digit" })}</td>
                    <td><Link href={`/posts/${a.post_id}`} className="text-accent hover:underline" onClick={(e) => e.stopPropagation()}>#{a.post_id}</Link> <span className="text-slate-500">{a.post_title}</span></td>
                    <td className="tabular-nums">{a.attempt_number} <span className="text-xs text-slate-500">({a.trigger})</span></td>
                    <td><span className="inline-flex items-center gap-1.5"><o.Icon width={14} height={14} className={o.cls} />{o.label}</span></td>
                    <td className="text-xs text-slate-600">{a.step ?? "—"}{a.error_code ? ` · ${a.error_code}` : ""}</td>
                    <td className="max-w-md text-xs text-slate-700">
                      {a.error_message ?? "—"}
                      {open === a.id && a.details && <pre className="mt-2 max-h-60 overflow-auto rounded bg-slate-900 p-2 text-[11px] text-slate-100">{JSON.stringify(JSON.parse(a.details), null, 2)}</pre>}
                    </td>
                  </tr>
                );
              })}
              {attempts.length === 0 && <tr><td colSpan={6} className="py-10 text-center text-slate-500">Nenhuma tentativa registrada.</td></tr>}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="card divide-y divide-slate-100">
          {events.map((e) => (
            <div key={e.id} className="flex gap-3 px-4 py-2.5 text-sm">
              <span className="w-40 shrink-0 tabular-nums text-slate-500">{fmtDateTime(e.created_at, timezone, { second: "2-digit" })}</span>
              <span className={`w-12 shrink-0 text-xs font-semibold uppercase ${LEVEL[e.level]}`}>{e.level}</span>
              <span className="w-24 shrink-0 text-xs text-slate-500">{e.source}</span>
              <span className="flex-1 text-slate-800">
                {e.message}
                {e.post_id && <Link href={`/posts/${e.post_id}`} className="ml-2 text-accent hover:underline">#{e.post_id}</Link>}
              </span>
            </div>
          ))}
          {events.length === 0 && <p className="py-10 text-center text-sm text-slate-500">Nenhum evento.</p>}
        </div>
      )}
    </div>
  );
}
