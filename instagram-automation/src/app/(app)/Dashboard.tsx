"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useApp } from "@/components/AppContext";
import { IconAlert, IconCheckCircle, IconClock, IconExternal, IconPlay, IconSend, IconText } from "@/components/icons";
import { PostThumb } from "@/components/PostThumb";
import { PublishedChart } from "@/components/PublishedChart";
import { StatusBadge, TypeBadge } from "@/components/StatusBadge";
import { useToast } from "@/components/Toast";
import { api } from "@/lib/client/api";
import { fmtDateTime, fmtRelative } from "@/lib/client/format";
import type { PostWithMedia, PublishAttempt } from "@/lib/types";

interface DashboardData {
  stats: {
    counts: Record<string, number>;
    publishedLast7: number;
    dueNow: number;
    errors24h: number;
    perDay: { day: string; count: number }[];
  };
  upcoming: PostWithMedia[];
  pendingApproval: PostWithMedia[];
  recentPublished: PostWithMedia[];
  recentErrors: PublishAttempt[];
  worker: { lastTick: string | null; online: boolean };
  settings: { require_approval: boolean; queue_paused: boolean };
  instagramConfigured: boolean;
  dryRun: boolean;
}

function Kpi({ label, value, hint, Icon, tone }: { label: string; value: number; hint?: string; Icon: typeof IconClock; tone: string }) {
  return (
    <div className="card card-pad">
      <div className="flex items-center justify-between">
        <p className="text-sm text-slate-500">{label}</p>
        <Icon width={18} height={18} className={tone} />
      </div>
      <p className="mt-2 text-3xl font-semibold tabular-nums tracking-tight">{value}</p>
      {hint && <p className="mt-1 text-xs text-slate-500">{hint}</p>}
    </div>
  );
}

export function Dashboard() {
  const { timezone } = useApp();
  const toast = useToast();
  const [data, setData] = useState<DashboardData | null>(null);
  const [running, setRunning] = useState(false);

  const load = useCallback(() => api<DashboardData>("/api/dashboard").then(setData).catch((e) => toast("error", e.message)), [toast]);
  useEffect(() => {
    load();
    const t = setInterval(load, 30_000);
    return () => clearInterval(t);
  }, [load]);

  async function runQueue() {
    setRunning(true);
    try {
      const r = await api<{ summary: { processed: { outcome: string }[]; skipped?: string } }>("/api/queue/run", { method: "POST" });
      const s = r.summary;
      toast("info", s.skipped ?? `${s.processed.length} publicação(ões) processada(s).`);
      load();
    } catch (e) {
      toast("error", (e as Error).message);
    } finally {
      setRunning(false);
    }
  }

  if (!data) return <p className="text-sm text-slate-500">Carregando...</p>;
  const c = data.stats.counts;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="page-title">Dashboard</h1>
          <p className="page-sub">Visão geral das publicações e da fila automática.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${data.worker.online ? "bg-green-50" : "bg-red-50"}`}>
            {data.worker.online ? <IconCheckCircle width={14} height={14} className="text-good" /> : <IconAlert width={14} height={14} className="text-critical" />}
            Worker {data.worker.online ? "ativo" : "inativo"}
            <span className="font-normal text-slate-500">· último ciclo {fmtRelative(data.worker.lastTick)}</span>
          </span>
          <button className="btn-secondary btn-sm" onClick={runQueue} disabled={running}>
            <IconPlay width={14} height={14} /> {running ? "Processando..." : "Processar fila agora"}
          </button>
        </div>
      </div>

      {(!data.instagramConfigured || data.settings.queue_paused || data.dryRun) && (
        <div className="space-y-2">
          {!data.instagramConfigured && (
            <Banner>Instagram não configurado: defina <code>IG_USER_ID</code> e <code>IG_ACCESS_TOKEN</code> no <code>.env</code> do servidor. <Link className="underline" href="/settings">Ver configurações</Link></Banner>
          )}
          {data.settings.queue_paused && <Banner>A fila está <strong>pausada</strong>: nenhuma publicação será enviada até ser retomada em Configurações.</Banner>}
          {data.dryRun && <Banner>Modo simulação ativo (<code>PUBLISH_DRY_RUN=true</code>): nada é enviado ao Instagram.</Banner>}
        </div>
      )}

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Kpi label="Publicadas" value={c.published} hint={`${data.stats.publishedLast7} nos últimos 7 dias`} Icon={IconCheckCircle} tone="text-good" />
        <Kpi label="Agendadas na fila" value={c.scheduled + c.publishing} hint={data.stats.dueNow ? `${data.stats.dueNow} com horário vencido` : "Aguardando horário"} Icon={IconClock} tone="text-accent" />
        <Kpi label="Aguardando aprovação" value={c.pending_approval} hint={`${c.draft} rascunho(s)`} Icon={IconText} tone="text-warning" />
        <Kpi label="Falhas" value={c.failed} hint={`${data.stats.errors24h} erro(s) de tentativa em 24h`} Icon={IconAlert} tone="text-critical" />
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <section className="card card-pad lg:col-span-2">
          <h2 className="text-sm font-semibold">Publicações por dia</h2>
          <p className="mb-3 text-xs text-slate-500">Últimos 14 dias</p>
          <PublishedChart data={data.stats.perDay} />
        </section>
        <section className="card card-pad">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-semibold">Aguardando aprovação</h2>
            <Link href="/approvals" className="text-xs text-accent hover:underline">Ver todas</Link>
          </div>
          {data.pendingApproval.length === 0 ? (
            <Empty>Nenhuma publicação pendente.</Empty>
          ) : (
            <ul className="space-y-2">
              {data.pendingApproval.map((p) => <PostLine key={p.id} p={p} tz={timezone} compact />)}
            </ul>
          )}
        </section>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="card card-pad">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-semibold">Próximas publicações</h2>
            <Link href="/calendar" className="text-xs text-accent hover:underline">Abrir calendário</Link>
          </div>
          {data.upcoming.length === 0 ? <Empty>Nada agendado. <Link className="text-accent underline" href="/posts/new">Criar publicação</Link></Empty> : (
            <ul className="space-y-2">{data.upcoming.map((p) => <PostLine key={p.id} p={p} tz={timezone} />)}</ul>
          )}
        </section>
        <section className="card card-pad">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-semibold">Publicadas recentemente</h2>
            <Link href="/history" className="text-xs text-accent hover:underline">Histórico</Link>
          </div>
          {data.recentPublished.length === 0 ? <Empty>Nenhuma publicação realizada ainda.</Empty> : (
            <ul className="space-y-2">
              {data.recentPublished.map((p) => (
                <li key={p.id} className="flex items-center gap-3">
                  <PostThumb media={p.media} className="h-10 w-10" />
                  <Link href={`/posts/${p.id}`} className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{p.title || p.caption.slice(0, 60) || `Publicação #${p.id}`}</p>
                    <p className="text-xs text-slate-500">{fmtDateTime(p.published_at, timezone)}</p>
                  </Link>
                  {p.ig_permalink && (
                    <a href={p.ig_permalink} target="_blank" rel="noreferrer" className="btn-ghost btn-sm" title="Abrir no Instagram">
                      <IconExternal width={14} height={14} />
                    </a>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <section className="card card-pad">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-sm font-semibold">Erros recentes</h2>
          <Link href="/logs" className="text-xs text-accent hover:underline">Ver logs</Link>
        </div>
        {data.recentErrors.length === 0 ? <Empty>Sem erros registrados.</Empty> : (
          <ul className="divide-y divide-slate-100">
            {data.recentErrors.map((a) => (
              <li key={a.id} className="flex items-start gap-3 py-2.5">
                <IconAlert width={16} height={16} className="mt-0.5 shrink-0 text-critical" />
                <div className="min-w-0 flex-1">
                  <Link href={`/posts/${a.post_id}`} className="text-sm font-medium hover:underline">
                    #{a.post_id} {a.post_title} — tentativa {a.attempt_number} ({a.step})
                  </Link>
                  <p className="text-sm text-slate-600">{a.error_message}</p>
                </div>
                <span className="shrink-0 text-xs text-slate-500">{fmtRelative(a.started_at)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function PostLine({ p, tz, compact }: { p: PostWithMedia; tz: string; compact?: boolean }) {
  return (
    <li>
      <Link href={`/posts/${p.id}`} className="flex items-center gap-3 rounded-lg p-1.5 hover:bg-slate-50">
        <PostThumb media={p.media} className="h-10 w-10" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium">{p.title || p.caption.slice(0, 60) || `Publicação #${p.id}`}</p>
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
            <span className="inline-flex items-center gap-1"><IconSend width={12} height={12} /> {fmtDateTime(p.scheduled_at, tz)}</span>
            <TypeBadge type={p.type} />
          </p>
        </div>
        {!compact && <StatusBadge status={p.status} size="sm" />}
      </Link>
    </li>
  );
}

function Banner({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-sm text-slate-800">
      <IconAlert width={16} height={16} className="mt-0.5 shrink-0 text-warning" />
      <p>{children}</p>
    </div>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return <p className="rounded-lg bg-slate-50 px-3 py-6 text-center text-sm text-slate-500">{children}</p>;
}
