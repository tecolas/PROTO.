"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { AiCaptionModal } from "@/components/AiCaptionModal";
import { useApp } from "@/components/AppContext";
import {
  IconAlert,
  IconCheck,
  IconChevronLeft,
  IconChevronRight,
  IconClock,
  IconCopy,
  IconExternal,
  IconImage,
  IconLayers,
  IconSend,
  IconSparkles,
  IconText,
  IconTrash,
  IconVideo,
  IconX,
} from "@/components/icons";
import { MediaPicker } from "@/components/MediaPicker";
import { Modal } from "@/components/Modal";
import { PostPreview } from "@/components/PostPreview";
import { MediaThumb } from "@/components/PostThumb";
import { StatusBadge } from "@/components/StatusBadge";
import { TemplatePicker } from "@/components/TemplatePicker";
import { useToast } from "@/components/Toast";
import { CAPTION_MAX, captionLength, countHashtags, countMentions, formatHashtags, HASHTAG_MAX, MENTION_MAX } from "@/lib/caption-utils";
import { api } from "@/lib/client/api";
import { fmtDateTime, fmtDuration, isoToLocalInput, localInputToIso } from "@/lib/client/format";
import type { MediaItem, PostType, PostWithMedia, PublishAttempt } from "@/lib/types";

interface Validation {
  errors: string[];
  warnings: string[];
}

const TYPES: { value: PostType; label: string; hint: string; Icon: typeof IconImage }[] = [
  { value: "image", label: "Imagem", hint: "1 imagem JPEG (4:5 a 1.91:1)", Icon: IconImage },
  { value: "carousel", label: "Carrossel", hint: "2 a 10 imagens/vídeos", Icon: IconLayers },
  { value: "reel", label: "Reels", hint: "1 vídeo (3 s a 15 min, 9:16)", Icon: IconVideo },
];

const OUTCOME_LABEL: Record<PublishAttempt["outcome"], string> = {
  running: "Em andamento",
  success: "Sucesso",
  error: "Erro",
  skipped: "Ignorada",
  deferred: "Adiada",
};

export function PostEditor({ postId }: { postId?: number }) {
  const router = useRouter();
  const search = useSearchParams();
  const { timezone, requireApproval } = useApp();
  const toast = useToast();

  const [post, setPost] = useState<PostWithMedia | null>(null);
  const [type, setType] = useState<PostType>("image");
  const [title, setTitle] = useState("");
  const [caption, setCaption] = useState("");
  const [media, setMedia] = useState<MediaItem[]>([]);
  const [scheduleLocal, setScheduleLocal] = useState("");
  const [shareToFeed, setShareToFeed] = useState(true);
  const [validation, setValidation] = useState<Validation | null>(null);
  const [attempts, setAttempts] = useState<PublishAttempt[]>([]);
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);
  const [tplOpen, setTplOpen] = useState(false);
  const [rejectOpen, setRejectOpen] = useState(false);
  const [rejectReason, setRejectReason] = useState("");
  const [loaded, setLoaded] = useState(!postId);

  const applyPost = useCallback(
    (p: PostWithMedia) => {
      setPost(p);
      setType(p.type);
      setTitle(p.title);
      setCaption(p.caption);
      setMedia(p.media);
      setScheduleLocal(isoToLocalInput(p.scheduled_at, timezone));
      setShareToFeed(Boolean(p.share_to_feed));
      setDirty(false);
    },
    [timezone],
  );

  const load = useCallback(async () => {
    if (!postId) return;
    try {
      const r = await api<{ post: PostWithMedia; validation: Validation; attempts: PublishAttempt[] }>(`/api/posts/${postId}`);
      applyPost(r.post);
      setValidation(r.validation);
      setAttempts(r.attempts);
    } catch (e) {
      toast("error", (e as Error).message);
    } finally {
      setLoaded(true);
    }
  }, [postId, applyPost, toast]);

  useEffect(() => {
    load();
  }, [load]);

  // Pré-preenchimento a partir do calendário / biblioteca.
  useEffect(() => {
    if (postId) return;
    const date = search.get("date");
    if (date) setScheduleLocal(`${date}T${search.get("time") ?? "09:00"}`);
    const mediaId = search.get("media");
    if (mediaId) {
      api<{ media: MediaItem }>(`/api/media/${mediaId}`).then((r) => {
        setMedia([r.media]);
        setType(r.media.kind === "video" ? "reel" : "image");
      });
    }
  }, [postId, search]);

  // Atualiza a lista periodicamente enquanto a publicação está sendo enviada.
  useEffect(() => {
    if (post?.status !== "publishing") return;
    const t = setInterval(load, 4000);
    return () => clearInterval(t);
  }, [post?.status, load]);

  const readOnly = post ? ["publishing", "published"].includes(post.status) : false;
  const len = captionLength(caption);
  const tags = countHashtags(caption);
  const mentions = countMentions(caption);

  const localIssues = useMemo(() => {
    const issues: string[] = [];
    if (type === "image" && media.length > 1) issues.push("Imagem simples aceita apenas 1 arquivo.");
    if (type === "image" && media[0]?.kind === "video") issues.push("Para vídeos, use o tipo Reels.");
    if (type === "reel" && media[0] && media[0].kind !== "video") issues.push("Reels requer um vídeo.");
    if (type === "carousel" && media.length > 0 && media.length < 2) issues.push("Carrossel precisa de pelo menos 2 itens.");
    return issues;
  }, [type, media]);

  function payload() {
    return {
      type,
      title,
      caption,
      media_ids: media.map((m) => m.id),
      scheduled_at: localInputToIso(scheduleLocal, timezone),
      share_to_feed: shareToFeed,
    };
  }

  async function save(silent = false): Promise<PostWithMedia | null> {
    setBusy(true);
    try {
      if (!post) {
        const r = await api<{ post: PostWithMedia }>("/api/posts", { method: "POST", json: payload() });
        if (!silent) toast("success", "Rascunho criado.");
        router.replace(`/posts/${r.post.id}`);
        return r.post;
      }
      const r = await api<{ post: PostWithMedia; validation: Validation }>(`/api/posts/${post.id}`, { method: "PATCH", json: payload() });
      applyPost(r.post);
      setValidation(r.validation);
      if (!silent) toast("success", "Alterações salvas.");
      return r.post;
    } catch (e) {
      toast("error", (e as Error).message);
      return null;
    } finally {
      setBusy(false);
    }
  }

  async function action(name: string, extra: Record<string, unknown> = {}, confirmMsg?: string) {
    if (confirmMsg && !confirm(confirmMsg)) return;
    let target = post;
    if (dirty || !target) {
      target = await save(true);
      if (!target) return;
    }
    setBusy(true);
    try {
      const r = await api<{ post: PostWithMedia; result?: { outcome: string; message: string } }>(`/api/posts/${target.id}/actions`, {
        method: "POST",
        json: { action: name, ...extra },
      });
      if (name === "duplicate") {
        toast("success", "Cópia criada como rascunho.");
        router.push(`/posts/${r.post.id}`);
        return;
      }
      if (r.result) toast(r.result.outcome === "success" ? "success" : r.result.outcome === "skipped" ? "info" : "error", r.result.message);
      else toast("success", ACTION_DONE[name] ?? "Pronto.");
      if (target.id !== post?.id) router.replace(`/posts/${target.id}`);
      else await load();
    } catch (e) {
      toast("error", (e as Error).message);
      await load();
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!post || !confirm("Excluir esta publicação? Esta ação não pode ser desfeita.")) return;
    try {
      await api(`/api/posts/${post.id}`, { method: "DELETE" });
      toast("success", "Publicação excluída.");
      router.push("/posts");
    } catch (e) {
      toast("error", (e as Error).message);
    }
  }

  async function nextSlot() {
    try {
      const r = await api<{ next: string | null }>(`/api/slots/next${post ? `?exclude=${post.id}` : ""}`);
      if (!r.next) return toast("error", "Nenhum horário livre. Configure dias e horários em Configurações.");
      setScheduleLocal(isoToLocalInput(r.next, timezone));
      setDirty(true);
    } catch (e) {
      toast("error", (e as Error).message);
    }
  }

  function change<T>(setter: (v: T) => void) {
    return (v: T) => {
      setter(v);
      setDirty(true);
    };
  }

  function move(i: number, dir: number) {
    const j = i + dir;
    if (j < 0 || j >= media.length) return;
    const next = [...media];
    [next[i], next[j]] = [next[j], next[i]];
    change(setMedia)(next);
  }

  if (!loaded) return <p className="text-sm text-slate-500">Carregando...</p>;
  if (postId && !post) return <p className="text-sm text-slate-500">Publicação não encontrada. <Link href="/posts" className="text-accent underline">Voltar</Link></p>;

  const status = post?.status;
  const scheduledIso = localInputToIso(scheduleLocal, timezone);
  const isPastSchedule = scheduledIso ? new Date(scheduledIso) < new Date() : false;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Link href="/posts" className="text-sm text-slate-500 hover:text-slate-800">← Agendamentos</Link>
          <h1 className="page-title mt-1 flex items-center gap-3">
            {post ? `Publicação #${post.id}` : "Nova publicação"}
            {status && <StatusBadge status={status} />}
          </h1>
          {post && <p className="page-sub">Criada em {fmtDateTime(post.created_at, timezone)} · atualizada em {fmtDateTime(post.updated_at, timezone)}</p>}
        </div>
        {post && (
          <div className="flex flex-wrap gap-2">
            <button className="btn-secondary btn-sm" onClick={() => action("duplicate")} disabled={busy}><IconCopy width={14} height={14} /> Duplicar</button>
            {status !== "publishing" && <button className="btn-danger btn-sm" onClick={remove} disabled={busy}><IconTrash width={14} height={14} /> Excluir</button>}
          </div>
        )}
      </div>

      {status === "rejected" && post?.rejection_reason && (
        <Notice tone="serious" Icon={IconX} title="Publicação rejeitada">{post.rejection_reason}</Notice>
      )}
      {status === "failed" && post?.last_error && (
        <Notice tone="critical" Icon={IconAlert} title="Falha na publicação">{post.last_error}</Notice>
      )}
      {status === "scheduled" && post?.next_retry_at && (
        <Notice tone="warning" Icon={IconClock} title="Nova tentativa agendada">
          Próxima tentativa em {fmtDateTime(post.next_retry_at, timezone)}. Último erro: {post.last_error}
        </Notice>
      )}
      {status === "published" && (
        <Notice tone="good" Icon={IconCheck} title="Publicado no Instagram">
          Em {fmtDateTime(post?.published_at, timezone)}.{" "}
          {post?.ig_permalink && <a className="inline-flex items-center gap-1 underline" href={post.ig_permalink} target="_blank" rel="noreferrer">Ver publicação <IconExternal width={12} height={12} /></a>}
        </Notice>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="space-y-5">
          <section className="card card-pad space-y-4">
            <div>
              <p className="label">Formato</p>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                {TYPES.map((t) => (
                  <button
                    key={t.value}
                    type="button"
                    disabled={readOnly}
                    onClick={() => change(setType)(t.value)}
                    className={`flex items-start gap-3 rounded-lg border p-3 text-left transition ${type === t.value ? "border-accent bg-accent-soft" : "border-slate-200 hover:border-slate-300"}`}
                  >
                    <t.Icon className={type === t.value ? "text-accent" : "text-slate-400"} />
                    <span>
                      <span className="block text-sm font-medium">{t.label}</span>
                      <span className="block text-xs text-slate-500">{t.hint}</span>
                    </span>
                  </button>
                ))}
              </div>
            </div>
            <div>
              <label className="label" htmlFor="title">Título interno (opcional)</label>
              <input id="title" className="input" disabled={readOnly} value={title} onChange={(e) => change(setTitle)(e.target.value)} placeholder="Ex.: Lançamento coleção verão" />
            </div>
          </section>

          <section className="card card-pad">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-semibold">Mídias</h2>
              {!readOnly && <button className="btn-secondary btn-sm" onClick={() => setPickerOpen(true)}>Selecionar da biblioteca / enviar</button>}
            </div>
            {media.length === 0 ? (
              <button type="button" disabled={readOnly} onClick={() => setPickerOpen(true)} className="w-full rounded-lg border-2 border-dashed border-slate-300 p-8 text-sm text-slate-500 hover:border-accent hover:text-accent">
                Nenhuma mídia selecionada. Clique para escolher.
              </button>
            ) : (
              <ol className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {media.map((m, i) => (
                  <li key={m.id} className="rounded-lg border border-slate-200 p-1.5">
                    <MediaThumb media={m} className="aspect-square w-full" />
                    <div className="mt-1.5 flex items-center justify-between gap-1">
                      <span className="truncate text-[11px] text-slate-600">{i + 1}. {m.kind === "video" ? fmtDuration(m.duration_sec) : `${m.width}×${m.height}`}</span>
                      {!readOnly && (
                        <span className="flex shrink-0">
                          {type === "carousel" && (
                            <>
                              <button type="button" className="p-0.5 text-slate-500 hover:text-slate-900" onClick={() => move(i, -1)} aria-label="Mover para a esquerda"><IconChevronLeft width={14} height={14} /></button>
                              <button type="button" className="p-0.5 text-slate-500 hover:text-slate-900" onClick={() => move(i, 1)} aria-label="Mover para a direita"><IconChevronRight width={14} height={14} /></button>
                            </>
                          )}
                          <button type="button" className="p-0.5 text-slate-500 hover:text-red-700" onClick={() => change(setMedia)(media.filter((x) => x.id !== m.id))} aria-label="Remover"><IconX width={14} height={14} /></button>
                        </span>
                      )}
                    </div>
                  </li>
                ))}
              </ol>
            )}
            {localIssues.length > 0 && (
              <ul className="mt-3 space-y-1 text-sm text-red-700">{localIssues.map((x) => <li key={x}>• {x}</li>)}</ul>
            )}
          </section>

          <section className="card card-pad">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold">Legenda</h2>
              {!readOnly && (
                <div className="flex gap-2">
                  <button className="btn-secondary btn-sm" onClick={() => setTplOpen(true)}><IconText width={14} height={14} /> Legendas salvas</button>
                  <button className="btn-secondary btn-sm" onClick={() => setAiOpen(true)}><IconSparkles width={14} height={14} /> Gerar com IA</button>
                </div>
              )}
            </div>
            <textarea
              className="input min-h-56 font-[450] leading-relaxed"
              disabled={readOnly}
              value={caption}
              onChange={(e) => change(setCaption)(e.target.value)}
              placeholder="Escreva a legenda, com hashtags e menções..."
              aria-describedby="caption-counters"
            />
            <div id="caption-counters" className="mt-2 flex flex-wrap gap-4 text-xs">
              <Counter label="Caracteres" value={len} max={CAPTION_MAX} />
              <Counter label="Hashtags" value={tags} max={HASHTAG_MAX} />
              <Counter label="Menções" value={mentions} max={MENTION_MAX} />
            </div>
          </section>

          <section className="card card-pad space-y-4">
            <h2 className="text-sm font-semibold">Agendamento</h2>
            <div className="flex flex-wrap items-end gap-3">
              <div>
                <label className="label" htmlFor="when">Data e hora ({timezone})</label>
                <input id="when" type="datetime-local" className="input w-auto" disabled={readOnly} value={scheduleLocal} onChange={(e) => change(setScheduleLocal)(e.target.value)} />
              </div>
              {!readOnly && <button className="btn-secondary" onClick={nextSlot}><IconClock width={15} height={15} /> Próximo horário livre</button>}
            </div>
            {scheduleLocal && isPastSchedule && !readOnly && (
              <p className="text-xs text-slate-600">O horário já passou: ao entrar na fila, a publicação será enviada no próximo ciclo do worker.</p>
            )}
            {type === "reel" && (
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" disabled={readOnly} checked={shareToFeed} onChange={(e) => change(setShareToFeed)(e.target.checked)} />
                Exibir o Reels também no feed do perfil
              </label>
            )}
          </section>

          {!readOnly && (
            <section className="card card-pad">
              <div className="flex flex-wrap items-center gap-2">
                <button className="btn-secondary" onClick={() => save()} disabled={busy}>{post ? "Salvar alterações" : "Salvar rascunho"}</button>
                {(!status || status === "draft" || status === "rejected") && (
                  <button className="btn-primary" onClick={() => action("submit")} disabled={busy || !scheduleLocal}>
                    <IconSend width={15} height={15} /> {requireApproval ? "Enviar para aprovação" : "Agendar na fila"}
                  </button>
                )}
                {status === "pending_approval" && (
                  <>
                    <button className="btn-primary" onClick={() => action("approve")} disabled={busy}><IconCheck width={15} height={15} /> Aprovar</button>
                    <button className="btn-danger" onClick={() => setRejectOpen(true)} disabled={busy}><IconX width={15} height={15} /> Rejeitar</button>
                  </>
                )}
                {status === "failed" && <button className="btn-primary" onClick={() => action("retry")} disabled={busy}>Tentar novamente</button>}
                {status && ["pending_approval", "scheduled", "rejected", "failed"].includes(status) && (
                  <button className="btn-ghost" onClick={() => action("draft")} disabled={busy}>Voltar para rascunho</button>
                )}
                {status && (status === "scheduled" || (!requireApproval && ["draft", "rejected"].includes(status))) && (
                  <button className="btn-secondary ml-auto" onClick={() => action("publish_now", {}, "Publicar agora no Instagram?")} disabled={busy}>
                    Publicar agora
                  </button>
                )}
              </div>
              {dirty && post && <p className="mt-2 text-xs text-slate-500">Há alterações não salvas.{post.approved_at ? " Alterar conteúdo aprovado exige nova aprovação." : ""}</p>}
            </section>
          )}
        </div>

        <aside className="space-y-5">
          <section className="card card-pad">
            <h2 className="mb-3 text-sm font-semibold">Pré-visualização</h2>
            <PostPreview type={type} media={media} caption={caption} />
          </section>

          {validation && (validation.errors.length > 0 || validation.warnings.length > 0) && (
            <section className="card card-pad space-y-2">
              <h2 className="text-sm font-semibold">Validação para a API</h2>
              {validation.errors.map((e) => (
                <p key={e} className="flex gap-2 text-sm text-slate-800"><IconAlert width={15} height={15} className="mt-0.5 shrink-0 text-critical" />{e}</p>
              ))}
              {validation.warnings.map((w) => (
                <p key={w} className="flex gap-2 text-sm text-slate-600"><IconAlert width={15} height={15} className="mt-0.5 shrink-0 text-warning" />{w}</p>
              ))}
            </section>
          )}
          {validation && validation.errors.length === 0 && validation.warnings.length === 0 && post && !dirty && (
            <section className="card card-pad">
              <p className="flex items-center gap-2 text-sm text-slate-700"><IconCheck width={15} height={15} className="text-good" /> Conteúdo válido para publicação.</p>
            </section>
          )}

          {post && (
            <section className="card card-pad">
              <h2 className="mb-3 text-sm font-semibold">Tentativas de publicação</h2>
              {attempts.length === 0 ? (
                <p className="text-sm text-slate-500">Nenhuma tentativa ainda.</p>
              ) : (
                <ol className="space-y-3">
                  {attempts.map((a) => (
                    <li key={a.id} className="text-sm">
                      <p className="flex items-center justify-between gap-2">
                        <span className="font-medium">#{a.attempt_number} · {OUTCOME_LABEL[a.outcome]}</span>
                        <span className="text-xs text-slate-500">{fmtDateTime(a.started_at, timezone)}</span>
                      </p>
                      <p className="text-xs text-slate-500">Origem: {a.trigger}{a.step ? ` · etapa: ${a.step}` : ""}{a.error_code ? ` · ${a.error_code}` : ""}</p>
                      {a.error_message && <p className="mt-0.5 text-xs text-slate-700">{a.error_message}</p>}
                    </li>
                  ))}
                </ol>
              )}
              {post.approved_at && <p className="mt-3 border-t border-slate-100 pt-3 text-xs text-slate-500">Aprovada em {fmtDateTime(post.approved_at, timezone)}</p>}
              {post.ig_media_id && <p className="mt-1 text-xs text-slate-500">ID da mídia no Instagram: {post.ig_media_id}</p>}
            </section>
          )}
        </aside>
      </div>

      <MediaPicker
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        multiple={type === "carousel"}
        kind={type === "image" ? "image" : type === "reel" ? "video" : undefined}
        initial={media}
        onSelect={(items) => change(setMedia)(type === "carousel" ? items : items.slice(0, 1))}
      />
      <AiCaptionModal
        open={aiOpen}
        onClose={() => setAiOpen(false)}
        postType={type}
        mediaIds={media.map((m) => m.id)}
        currentCaption={caption}
        onUse={(s) => change(setCaption)(`${s.caption}\n\n${formatHashtags(s.hashtags)}`.trim())}
      />
      <TemplatePicker
        open={tplOpen}
        onClose={() => setTplOpen(false)}
        onUse={(t, mode) => {
          const text = [t.body, t.hashtags ? formatHashtags(t.hashtags) : ""].filter(Boolean).join("\n\n");
          change(setCaption)(mode === "replace" ? text : [caption, text].filter(Boolean).join("\n\n"));
        }}
      />
      <Modal open={rejectOpen} onClose={() => setRejectOpen(false)} title="Rejeitar publicação">
        <label className="label" htmlFor="reason">Motivo (visível para a equipe)</label>
        <textarea id="reason" className="input min-h-24" value={rejectReason} onChange={(e) => setRejectReason(e.target.value)} />
        <div className="mt-4 flex justify-end gap-2">
          <button className="btn-secondary" onClick={() => setRejectOpen(false)}>Cancelar</button>
          <button className="btn-danger" onClick={() => { setRejectOpen(false); action("reject", { reason: rejectReason }); }}>Rejeitar</button>
        </div>
      </Modal>
    </div>
  );
}

const ACTION_DONE: Record<string, string> = {
  submit: "Publicação enviada para a fila.",
  approve: "Publicação aprovada e agendada.",
  reject: "Publicação rejeitada.",
  draft: "Publicação voltou para rascunho.",
  retry: "Publicação recolocada na fila.",
};

function Counter({ label, value, max }: { label: string; value: number; max: number }) {
  const over = value > max;
  return (
    <span className={`tabular-nums ${over ? "font-semibold text-red-700" : "text-slate-500"}`}>
      {label}: {value}/{max}
      {over && " — acima do limite"}
    </span>
  );
}

function Notice({ tone, Icon, title, children }: { tone: "good" | "warning" | "serious" | "critical"; Icon: typeof IconCheck; title: string; children: React.ReactNode }) {
  const colors = { good: "border-green-200 bg-green-50 text-good", warning: "border-amber-200 bg-amber-50 text-warning", serious: "border-orange-200 bg-orange-50 text-serious", critical: "border-red-200 bg-red-50 text-critical" }[tone];
  return (
    <div className={`flex items-start gap-3 rounded-lg border px-4 py-3 ${colors}`}>
      <Icon width={18} height={18} className="mt-0.5 shrink-0" />
      <div className="text-sm text-slate-800">
        <p className="font-semibold">{title}</p>
        <p className="mt-0.5 whitespace-pre-line">{children}</p>
      </div>
    </div>
  );
}

