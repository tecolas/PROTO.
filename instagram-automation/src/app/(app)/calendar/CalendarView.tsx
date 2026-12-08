"use client";

import { DateTime } from "luxon";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useApp } from "@/components/AppContext";
import { IconChevronLeft, IconChevronRight, IconPlus } from "@/components/icons";
import { MediaThumb } from "@/components/PostThumb";
import { STATUS_BAR, StatusBadge } from "@/components/StatusBadge";
import { useToast } from "@/components/Toast";
import { api } from "@/lib/client/api";
import { STATUS_LABELS, type PostStatus, type PostWithMedia, type TimeSlot } from "@/lib/types";

type Mode = "month" | "week";
const WEEKDAYS = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];

function postDate(p: PostWithMedia) {
  return p.status === "published" ? p.published_at ?? p.scheduled_at : p.scheduled_at;
}

export function CalendarView() {
  const { timezone } = useApp();
  const toast = useToast();
  const [mode, setMode] = useState<Mode>("month");
  const [cursor, setCursor] = useState(() => DateTime.now().setZone(timezone).startOf("day"));
  const [posts, setPosts] = useState<PostWithMedia[]>([]);
  const [slots, setSlots] = useState<TimeSlot[]>([]);
  const [hidden, setHidden] = useState<Set<PostStatus>>(new Set());

  const range = useMemo(() => {
    if (mode === "week") {
      const start = cursor.startOf("week");
      return { start, end: start.plus({ days: 7 }) };
    }
    const start = cursor.startOf("month").startOf("week");
    return { start, end: start.plus({ weeks: 6 }) };
  }, [cursor, mode]);

  const load = useCallback(async () => {
    try {
      const qs = new URLSearchParams({ from: range.start.toUTC().toISO()!, to: range.end.toUTC().toISO()!, limit: "2000" });
      const r = await api<{ posts: PostWithMedia[] }>(`/api/posts?${qs}`);
      setPosts(r.posts);
    } catch (e) {
      toast("error", (e as Error).message);
    }
  }, [range, toast]);

  useEffect(() => {
    load();
  }, [load]);
  useEffect(() => {
    api<{ slots: TimeSlot[] }>("/api/settings").then((r) => setSlots(r.slots)).catch(() => {});
  }, []);

  const byDay = useMemo(() => {
    const map = new Map<string, PostWithMedia[]>();
    for (const p of posts) {
      if (hidden.has(p.status)) continue;
      const d = postDate(p);
      if (!d) continue;
      const key = DateTime.fromISO(d).setZone(timezone).toISODate()!;
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(p);
    }
    for (const list of map.values()) list.sort((a, b) => (postDate(a) ?? "").localeCompare(postDate(b) ?? ""));
    return map;
  }, [posts, timezone, hidden]);

  const days = useMemo(() => {
    const n = mode === "week" ? 7 : 42;
    return Array.from({ length: n }, (_, i) => range.start.plus({ days: i }));
  }, [range, mode]);

  const step = (dir: number) => setCursor((c) => (mode === "week" ? c.plus({ weeks: dir }) : c.plus({ months: dir })));
  const today = DateTime.now().setZone(timezone).toISODate();
  const title =
    mode === "week"
      ? `${range.start.setLocale("pt-BR").toFormat("dd LLL")} – ${range.end.minus({ days: 1 }).setLocale("pt-BR").toFormat("dd LLL yyyy")}`
      : cursor.setLocale("pt-BR").toFormat("LLLL 'de' yyyy").replace(/^./, (c) => c.toUpperCase());

  const toggle = (s: PostStatus) =>
    setHidden((h) => {
      const n = new Set(h);
      if (n.has(s)) n.delete(s);
      else n.add(s);
      return n;
    });

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="page-title">Calendário de publicações</h1>
          <p className="page-sub">Horários exibidos no fuso {timezone}.</p>
        </div>
        <Link href="/posts/new" className="btn-primary"><IconPlus width={16} height={16} /> Nova publicação</Link>
      </div>

      <div className="card flex flex-wrap items-center justify-between gap-3 px-4 py-3">
        <div className="flex items-center gap-2">
          <button className="btn-secondary btn-sm" onClick={() => step(-1)} aria-label="Anterior"><IconChevronLeft width={16} height={16} /></button>
          <button className="btn-secondary btn-sm" onClick={() => setCursor(DateTime.now().setZone(timezone).startOf("day"))}>Hoje</button>
          <button className="btn-secondary btn-sm" onClick={() => step(1)} aria-label="Próximo"><IconChevronRight width={16} height={16} /></button>
          <h2 className="ml-2 text-base font-semibold">{title}</h2>
        </div>
        <div className="inline-flex rounded-lg border border-slate-300 p-0.5" role="tablist">
          {(["week", "month"] as Mode[]).map((m) => (
            <button
              key={m}
              role="tab"
              aria-selected={mode === m}
              className={`rounded-md px-3 py-1 text-sm ${mode === m ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-100"}`}
              onClick={() => setMode(m)}
            >
              {m === "week" ? "Semana" : "Mês"}
            </button>
          ))}
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        {(Object.keys(STATUS_LABELS) as PostStatus[]).map((s) => (
          <button key={s} onClick={() => toggle(s)} className={`transition ${hidden.has(s) ? "opacity-40" : ""}`} aria-pressed={!hidden.has(s)}>
            <StatusBadge status={s} size="sm" />
          </button>
        ))}
      </div>

      {mode === "month" ? (
        <div className="card overflow-hidden">
          <div className="grid grid-cols-7 border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
            {WEEKDAYS.map((d) => <div key={d} className="px-2 py-2">{d}</div>)}
          </div>
          <div className="grid grid-cols-7">
            {days.map((d) => {
              const key = d.toISODate()!;
              const list = byDay.get(key) ?? [];
              const outside = d.month !== cursor.month;
              return (
                <div key={key} className={`group min-h-28 border-b border-r border-slate-100 p-1.5 ${outside ? "bg-slate-50/60" : ""}`}>
                  <div className="mb-1 flex items-center justify-between">
                    <span className={`grid h-6 w-6 place-items-center rounded-full text-xs ${key === today ? "bg-accent font-semibold text-white" : outside ? "text-slate-400" : "text-slate-700"}`}>
                      {d.day}
                    </span>
                    <Link href={`/posts/new?date=${key}`} className="invisible text-slate-400 hover:text-accent group-hover:visible" aria-label={`Criar em ${key}`}>
                      <IconPlus width={14} height={14} />
                    </Link>
                  </div>
                  <div className="space-y-1">
                    {list.slice(0, 3).map((p) => (
                      <Link
                        key={p.id}
                        href={`/posts/${p.id}`}
                        title={`${STATUS_LABELS[p.status]} — ${p.title || p.caption.slice(0, 80)}`}
                        className={`block truncate rounded border-l-[3px] bg-slate-50 px-1.5 py-0.5 text-[11px] hover:bg-slate-100 ${STATUS_BAR[p.status]}`}
                      >
                        <span className="font-medium tabular-nums">{DateTime.fromISO(postDate(p)!).setZone(timezone).toFormat("HH:mm")}</span>{" "}
                        {p.title || p.caption.slice(0, 40) || `#${p.id}`}
                      </Link>
                    ))}
                    {list.length > 3 && (
                      <button className="text-[11px] text-accent hover:underline" onClick={() => { setCursor(d); setMode("week"); }}>
                        +{list.length - 3} mais
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-7">
          {days.map((d) => {
            const key = d.toISODate()!;
            const list = byDay.get(key) ?? [];
            const daySlots = slots.filter((s) => s.enabled && s.weekday === d.weekday);
            const usedTimes = new Set(list.map((p) => DateTime.fromISO(postDate(p)!).setZone(timezone).toFormat("HH:mm")));
            const isPast = key < (today ?? "");
            const nowTime = DateTime.now().setZone(timezone).toFormat("HH:mm");
            return (
              <div key={key} className={`card flex min-h-64 flex-col ${key === today ? "ring-2 ring-accent/40" : ""}`}>
                <div className="flex items-center justify-between border-b border-slate-100 px-3 py-2">
                  <div>
                    <p className="text-xs uppercase text-slate-500">{WEEKDAYS[d.weekday - 1]}</p>
                    <p className="text-lg font-semibold leading-tight">{d.toFormat("dd/LL")}</p>
                  </div>
                  <Link href={`/posts/new?date=${key}`} className="btn-ghost btn-sm" aria-label="Criar publicação neste dia"><IconPlus width={14} height={14} /></Link>
                </div>
                <div className="flex-1 space-y-2 p-2">
                  {list.map((p) => (
                    <Link key={p.id} href={`/posts/${p.id}`} className={`block rounded-lg border border-l-4 border-slate-200 bg-white p-2 hover:shadow-sm ${STATUS_BAR[p.status]}`}>
                      <div className="flex items-center gap-2">
                        <MediaThumb media={p.media[0]} className="h-9 w-9" />
                        <div className="min-w-0">
                          <p className="text-xs font-semibold tabular-nums">{DateTime.fromISO(postDate(p)!).setZone(timezone).toFormat("HH:mm")}</p>
                          <p className="truncate text-xs text-slate-600">{p.title || p.caption.slice(0, 40) || `#${p.id}`}</p>
                        </div>
                      </div>
                      <div className="mt-1.5"><StatusBadge status={p.status} size="sm" /></div>
                    </Link>
                  ))}
                  {!isPast &&
                    daySlots
                      .filter((s) => !usedTimes.has(s.time) && !(key === today && s.time <= nowTime))
                      .map((s) => (
                        <Link
                          key={s.id}
                          href={`/posts/new?date=${key}&time=${s.time}`}
                          className="block rounded-lg border border-dashed border-slate-300 px-2 py-1.5 text-xs text-slate-500 hover:border-accent hover:text-accent"
                        >
                          {s.time} · horário livre
                        </Link>
                      ))}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
