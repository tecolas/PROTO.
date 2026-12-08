"use client";

/* eslint-disable @next/next/no-img-element */
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { IconAlert, IconCheckCircle, IconPlus, IconX } from "@/components/icons";
import { useToast } from "@/components/Toast";
import { api } from "@/lib/client/api";
import { WEEKDAY_LABELS } from "@/lib/types";

interface SettingsResp {
  settings: { require_approval: boolean; queue_paused: boolean; timezone: string; default_hashtags: string };
  slots: { weekday: number; time: string; enabled: number }[];
  config: Record<string, string | number | boolean>;
}
interface IgStatus {
  configured: boolean;
  ok: boolean;
  error?: string;
  account?: { id: string; username?: string; name?: string; profile_picture_url?: string; followers_count?: number; media_count?: number };
  limit?: { quota_usage: number; quota_total: number } | null;
}

const TIMEZONES = ["America/Sao_Paulo", "America/Manaus", "America/Fortaleza", "America/Recife", "America/Belem", "America/Cuiaba", "America/Rio_Branco", "America/Noronha", "Europe/Lisbon", "UTC"];

export function Settings() {
  const toast = useToast();
  const router = useRouter();
  const [data, setData] = useState<SettingsResp | null>(null);
  const [slots, setSlots] = useState<{ weekday: number; time: string; enabled: boolean }[]>([]);
  const [ig, setIg] = useState<IgStatus | null>(null);
  const [newTime, setNewTime] = useState<Record<number, string>>({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    api<SettingsResp>("/api/settings").then((r) => {
      setData(r);
      setSlots(r.slots.map((s) => ({ ...s, enabled: Boolean(s.enabled) })));
    });
    api<IgStatus>("/api/instagram/status").then(setIg).catch((e) => setIg({ configured: false, ok: false, error: e.message }));
  }, []);

  if (!data) return <p className="text-sm text-slate-500">Carregando...</p>;
  const s = data.settings;
  const set = (patch: Partial<SettingsResp["settings"]>) => setData({ ...data, settings: { ...s, ...patch } });

  async function save() {
    setSaving(true);
    try {
      const r = await api<SettingsResp>("/api/settings", { method: "PUT", json: { ...s, slots } });
      setData(r);
      toast("success", "Configurações salvas.");
      router.refresh();
    } catch (e) {
      toast("error", (e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  function addSlot(weekday: number) {
    const time = newTime[weekday] || "09:00";
    if (slots.some((x) => x.weekday === weekday && x.time === time)) return;
    setSlots([...slots, { weekday, time, enabled: true }].sort((a, b) => a.weekday - b.weekday || a.time.localeCompare(b.time)));
  }
  function copyToWeekdays(from: number) {
    const times = slots.filter((x) => x.weekday === from).map((x) => x.time);
    const rest = slots.filter((x) => x.weekday > 5 || x.weekday === from);
    const copies = [1, 2, 3, 4, 5].filter((d) => d !== from).flatMap((d) => times.map((time) => ({ weekday: d, time, enabled: true })));
    setSlots([...rest, ...copies].sort((a, b) => a.weekday - b.weekday || a.time.localeCompare(b.time)));
  }

  const cfg = data.config;
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="page-title">Configurações</h1>
          <p className="page-sub">Conta do Instagram, regras da fila, dias e horários de publicação.</p>
        </div>
        <button className="btn-primary" onClick={save} disabled={saving}>{saving ? "Salvando..." : "Salvar configurações"}</button>
      </div>

      <section className="card card-pad">
        <h2 className="mb-4 text-sm font-semibold">Conta do Instagram (API oficial da Meta)</h2>
        {!ig ? <p className="text-sm text-slate-500">Verificando conexão...</p> : ig.ok && ig.account ? (
          <div className="flex flex-wrap items-center gap-4">
            {ig.account.profile_picture_url ? <img src={ig.account.profile_picture_url} alt="" className="h-14 w-14 rounded-full" /> : <div className="h-14 w-14 rounded-full bg-slate-200" />}
            <div className="flex-1">
              <p className="flex items-center gap-2 font-semibold"><IconCheckCircle width={16} height={16} className="text-good" /> @{ig.account.username ?? ig.account.id}</p>
              <p className="text-sm text-slate-500">{ig.account.name} · {ig.account.followers_count ?? "—"} seguidores · {ig.account.media_count ?? "—"} publicações</p>
            </div>
            {ig.limit && (
              <div className="min-w-48">
                <p className="text-xs text-slate-500">Limite de publicações (24h)</p>
                <p className="text-lg font-semibold tabular-nums">{ig.limit.quota_usage} / {ig.limit.quota_total}</p>
                <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-200">
                  <div className="h-full bg-accent" style={{ width: `${Math.min(100, (ig.limit.quota_usage / Math.max(1, ig.limit.quota_total)) * 100)}%` }} />
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-slate-800">
            <IconAlert width={16} height={16} className="mt-0.5 shrink-0 text-critical" />
            <div>
              <p className="font-medium">{ig.configured ? "Não foi possível conectar à conta." : "Conta não configurada."}</p>
              <p className="text-slate-600">{ig.error}</p>
              <p className="mt-1 text-xs text-slate-500">O token de acesso é lido somente das variáveis de ambiente do servidor e nunca é exibido nesta interface.</p>
            </div>
          </div>
        )}
      </section>

      <section className="card card-pad space-y-5">
        <h2 className="text-sm font-semibold">Fila e aprovação</h2>
        <Toggle checked={s.require_approval} onChange={(v) => set({ require_approval: v })} label="Exigir aprovação antes de publicar"
          hint="Cada publicação precisa ser aprovada manualmente para entrar na fila. Editar um conteúdo aprovado exige nova aprovação." />
        <Toggle checked={s.queue_paused} onChange={(v) => set({ queue_paused: v })} label="Pausar a fila"
          hint="Interrompe todos os envios automáticos (útil em manutenção ou crises de comunicação)." />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="tz">Fuso horário</label>
            <input id="tz" className="input" list="tzs" value={s.timezone} onChange={(e) => set({ timezone: e.target.value })} />
            <datalist id="tzs">{TIMEZONES.map((t) => <option key={t} value={t} />)}</datalist>
          </div>
        </div>
      </section>

      <section className="card card-pad">
        <h2 className="text-sm font-semibold">Dias e horários de publicação</h2>
        <p className="mb-4 mt-1 text-sm text-slate-500">Usados pelo botão “Próximo horário livre” e exibidos como espaços disponíveis no calendário semanal.</p>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
          {[1, 2, 3, 4, 5, 6, 7].map((d) => {
            const daySlots = slots.filter((x) => x.weekday === d);
            return (
              <div key={d} className="rounded-lg border border-slate-200 p-3">
                <div className="mb-2 flex items-center justify-between">
                  <p className="text-sm font-medium">{WEEKDAY_LABELS[d]}</p>
                  {d <= 5 && daySlots.length > 0 && <button className="text-xs text-accent hover:underline" onClick={() => copyToWeekdays(d)}>Copiar p/ dias úteis</button>}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {daySlots.map((x) => (
                    <span key={x.time} className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-sm tabular-nums ${x.enabled ? "border-accent/40 bg-accent-soft" : "border-slate-200 text-slate-400 line-through"}`}>
                      <button onClick={() => setSlots(slots.map((y) => (y === x ? { ...y, enabled: !y.enabled } : y)))} title={x.enabled ? "Desativar" : "Ativar"}>{x.time}</button>
                      <button onClick={() => setSlots(slots.filter((y) => y !== x))} aria-label={`Remover ${x.time}`} className="text-slate-400 hover:text-red-700"><IconX width={12} height={12} /></button>
                    </span>
                  ))}
                  {daySlots.length === 0 && <span className="text-xs text-slate-400">Sem horários</span>}
                </div>
                <div className="mt-2 flex gap-1.5">
                  <input type="time" className="input py-1" value={newTime[d] ?? "09:00"} onChange={(e) => setNewTime({ ...newTime, [d]: e.target.value })} aria-label={`Novo horário para ${WEEKDAY_LABELS[d]}`} />
                  <button className="btn-secondary btn-sm" onClick={() => addSlot(d)} aria-label="Adicionar horário"><IconPlus width={14} height={14} /></button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      <section className="card card-pad">
        <h2 className="mb-1 text-sm font-semibold">Configuração do servidor</h2>
        <p className="mb-4 text-sm text-slate-500">Definida por variáveis de ambiente (arquivo <code>.env</code>). Valores sensíveis não são exibidos.</p>
        <dl className="grid grid-cols-1 gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
          <Row k="Instagram configurado" v={cfg.instagramConfigured ? "Sim" : "Não"} />
          <Row k="ID da conta (IG_USER_ID)" v={String(cfg.igUserId || "—")} />
          <Row k="API" v={`${cfg.apiBaseUrl} (${cfg.apiVersion})`} />
          <Row k="appsecret_proof" v={cfg.appSecretProof ? "Ativo" : "Inativo"} />
          <Row k="URL pública das mídias" v={String(cfg.publicBaseUrl)} />
          <Row k="IA (legendas)" v={cfg.aiConfigured ? `Ativa (${cfg.aiModel})` : "Não configurada"} />
          <Row k="Agendamento do worker" v={String(cfg.workerCron)} />
          <Row k="Máx. tentativas / atraso base" v={`${cfg.maxAttempts} / ${cfg.retryBaseDelayMinutes} min`} />
          <Row k="Janela anti-duplicidade" v={`${cfg.dedupWindowHours} h`} />
          <Row k="Modo simulação" v={cfg.dryRun ? "Ativo" : "Inativo"} />
          <Row k="Limite de upload" v={`${cfg.maxUploadMb} MB`} />
        </dl>
      </section>
    </div>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex justify-between gap-4 border-b border-slate-100 py-1.5">
      <dt className="text-slate-500">{k}</dt>
      <dd className="truncate text-right font-medium">{v}</dd>
    </div>
  );
}

function Toggle({ checked, onChange, label, hint }: { checked: boolean; onChange: (v: boolean) => void; label: string; hint: string }) {
  return (
    <label className="flex cursor-pointer items-start gap-3">
      <button type="button" role="switch" aria-checked={checked} onClick={() => onChange(!checked)}
        className={`relative mt-0.5 h-5 w-9 shrink-0 rounded-full transition ${checked ? "bg-accent" : "bg-slate-300"}`}>
        <span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition ${checked ? "left-[18px]" : "left-0.5"}`} />
      </button>
      <span>
        <span className="block text-sm font-medium">{label}</span>
        <span className="block text-sm text-slate-500">{hint}</span>
      </span>
    </label>
  );
}
