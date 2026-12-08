import { config } from "../config";
import { getDb, nowIso } from "../db";
import { logEvent } from "../logger";
import { publicUrlFor } from "../media";
import { computePostHash, getPost, getPostWithMedia } from "../posts";
import { getSettings } from "../settings";
import type { PostWithMedia } from "../types";
import { validatePostContent } from "../validation";
import { createGraphClientFromEnv, GraphApiError, type GraphClient } from "./graph";

export type PublishTrigger = "worker" | "manual" | "recovery";

export interface PublishDeps {
  client?: GraphClient;
  sleep?: (ms: number) => Promise<void>;
  dryRun?: boolean;
  now?: () => Date;
}

export interface PublishResult {
  outcome: "success" | "error" | "skipped" | "deferred";
  message: string;
  mediaId?: string | null;
  permalink?: string | null;
  retryAt?: string | null;
}

/** Erro interno do fluxo de publicação. */
export class PublishError extends Error {
  constructor(public step: string, message: string, public retryable: boolean, public code = "PUBLISH_ERROR") {
    super(message);
  }
}

class DeferError extends Error {
  constructor(message: string, public retryAt: Date) {
    super(message);
  }
}

function insertAttempt(postId: number, attemptNumber: number, trigger: string, outcome: string, message?: string) {
  const info = getDb()
    .prepare(
      `INSERT INTO publish_attempts (post_id, attempt_number, trigger, started_at, outcome, error_message, finished_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(postId, attemptNumber, trigger, nowIso(), outcome, message ?? null, outcome === "running" ? null : nowIso());
  return Number(info.lastInsertRowid);
}

function finishAttempt(
  attemptId: number,
  outcome: PublishResult["outcome"],
  data: { step?: string; code?: string; message?: string; details?: unknown } = {},
) {
  getDb()
    .prepare(
      `UPDATE publish_attempts SET finished_at = ?, outcome = ?, step = ?, error_code = ?, error_message = ?, details = ? WHERE id = ?`,
    )
    .run(
      nowIso(),
      outcome,
      data.step ?? null,
      data.code ?? null,
      data.message ?? null,
      data.details === undefined ? null : JSON.stringify(data.details),
      attemptId,
    );
}

function markPublished(postId: number, mediaId: string | null, permalink: string | null) {
  getDb()
    .prepare(
      `UPDATE posts SET status = 'published', ig_media_id = COALESCE(?, ig_media_id), ig_permalink = COALESCE(?, ig_permalink),
         published_at = COALESCE(published_at, ?), locked_at = NULL, next_retry_at = NULL, last_error = NULL, updated_at = ?
       WHERE id = ?`,
    )
    .run(mediaId, permalink, nowIso(), nowIso(), postId);
}

type Claim =
  | { kind: "claimed"; attemptId: number; attemptNumber: number }
  | { kind: "skip"; reason: string; attemptId?: number };

function claimPost(postId: number, trigger: PublishTrigger): Claim {
  const db = getDb();
  const settings = getSettings();
  return db
    .transaction((): Claim => {
      const post = getPost(postId);
      if (!post) return { kind: "skip", reason: "Publicação não encontrada." };
      if (post.status === "published" || post.ig_media_id) {
        const reason = "Ignorada: esta publicação já foi publicada (proteção contra duplicidade).";
        return { kind: "skip", reason, attemptId: insertAttempt(postId, post.attempts, trigger, "skipped", reason) };
      }
      if (post.status !== "scheduled") return { kind: "skip", reason: `Status atual "${post.status}" não permite publicar.` };
      if (settings.require_approval && !post.approved_at) return { kind: "skip", reason: "Publicação ainda não aprovada." };
      const r = db
        .prepare(
          `UPDATE posts SET status = 'publishing', locked_at = ?, attempts = attempts + 1, updated_at = ?
           WHERE id = ? AND status = 'scheduled' AND ig_media_id IS NULL`,
        )
        .run(nowIso(), nowIso(), postId);
      if (r.changes !== 1) return { kind: "skip", reason: "Publicação já está sendo processada." };
      const attemptNumber = post.attempts + 1;
      return { kind: "claimed", attemptNumber, attemptId: insertAttempt(postId, attemptNumber, trigger, "running") };
    })
    .immediate();
}

async function createContainer(client: GraphClient, p: PostWithMedia, waitOpts: Parameters<GraphClient["waitForContainer"]>[1]) {
  if (p.type === "image") {
    const m = p.media[0];
    return client.createImageContainer({ imageUrl: publicUrlFor(m), caption: p.caption, altText: m.alt_text });
  }
  if (p.type === "reel") {
    return client.createReelContainer({ videoUrl: publicUrlFor(p.media[0]), caption: p.caption, shareToFeed: Boolean(p.share_to_feed) });
  }
  // Carrossel: cria os itens, aguarda processamento e cria o contêiner pai.
  const children: string[] = [];
  for (const m of p.media) {
    const id =
      m.kind === "image"
        ? await client.createImageContainer({ imageUrl: publicUrlFor(m), isCarouselItem: true, altText: m.alt_text })
        : await client.createCarouselVideoItem({ videoUrl: publicUrlFor(m) });
    children.push(id);
  }
  for (const id of children) await client.waitForContainer(id, waitOpts);
  return client.createCarouselContainer({ children, caption: p.caption });
}

/**
 * Publica uma publicação agendada. É idempotente: reivindica a publicação de forma
 * atômica, reaproveita o contêiner já criado em tentativas anteriores e nunca publica
 * de novo um conteúdo que já foi enviado.
 */
export async function publishPost(postId: number, trigger: PublishTrigger, deps: PublishDeps = {}): Promise<PublishResult> {
  const claim = claimPost(postId, trigger);
  if (claim.kind === "skip") return { outcome: "skipped", message: claim.reason };

  const db = getDb();
  const { attemptId, attemptNumber } = claim;
  const dryRun = deps.dryRun ?? config.worker.dryRun;
  const waitOpts = {
    intervalMs: config.worker.containerPollIntervalMs,
    timeoutMs: config.worker.containerPollTimeoutMs,
    sleep: deps.sleep,
  };
  let step = "validate";

  try {
    const p = getPostWithMedia(postId)!;

    // 1) Validação dos arquivos e da legenda.
    const v = validatePostContent(p.type, p.caption, p.media, { checkFiles: true });
    if (v.errors.length) throw new PublishError(step, v.errors.join(" "), false, "VALIDATION");

    // 2) Proteção contra duplicidade por conteúdo.
    step = "dedup";
    const hash = computePostHash(p);
    db.prepare("UPDATE posts SET content_hash = ? WHERE id = ?").run(hash, postId);
    const windowH = config.worker.dedupWindowHours;
    if (windowH > 0) {
      const since = new Date(Date.now() - windowH * 3600_000).toISOString();
      const dup = db
        .prepare(
          `SELECT id FROM posts WHERE content_hash = ? AND id != ? AND status IN ('published','publishing') AND COALESCE(published_at, locked_at) >= ? LIMIT 1`,
        )
        .get(hash, postId, since) as { id: number } | undefined;
      if (dup) {
        throw new PublishError(step, `Conteúdo idêntico ao da publicação #${dup.id} já publicado nas últimas ${windowH}h.`, false, "DUPLICATE");
      }
    }

    if (dryRun) {
      const fakeId = `dryrun_${postId}_${Date.now()}`;
      markPublished(postId, fakeId, null);
      finishAttempt(attemptId, "success", { step: "publish", message: "Simulação (PUBLISH_DRY_RUN=true)", details: { mediaId: fakeId } });
      logEvent("info", "publisher", `Publicação #${postId} simulada (dry-run).`, { postId });
      return { outcome: "success", message: "Publicação simulada.", mediaId: fakeId };
    }

    const client = deps.client ?? createGraphClientFromEnv();

    // 3) Limite de publicações da conta (janela móvel de 24h).
    step = "quota";
    try {
      const limit = await client.getPublishingLimit();
      if (limit && limit.quota_usage >= limit.quota_total) {
        throw new DeferError(
          `Limite de publicações atingido (${limit.quota_usage}/${limit.quota_total} em 24h).`,
          new Date(Date.now() + 60 * 60_000),
        );
      }
    } catch (err) {
      if (err instanceof DeferError) throw err;
      if (err instanceof GraphApiError && err.isAuthError) throw err;
      logEvent("warn", "publisher", `Não foi possível consultar o limite de publicações: ${(err as Error).message}`, { postId });
    }

    // 4) Contêiner: reaproveita o da tentativa anterior se ainda for válido.
    step = "container";
    let containerId: string | null = null;
    if (p.ig_container_id) {
      const s = await client.getContainerStatus(p.ig_container_id).catch(() => null);
      if (s?.status_code === "PUBLISHED") {
        // Já publicado numa tentativa anterior (ex.: falha após o envio). Não publica de novo.
        const recovered = await findPublishedMedia(client, p);
        markPublished(postId, recovered?.id ?? null, recovered?.permalink ?? null);
        finishAttempt(attemptId, "success", { step, message: "Contêiner já publicado anteriormente; estado recuperado sem republicar." });
        return { outcome: "success", message: "Já publicado anteriormente.", mediaId: recovered?.id ?? null };
      }
      if (s?.status_code === "FINISHED" || s?.status_code === "IN_PROGRESS") containerId = p.ig_container_id;
    }
    if (!containerId) {
      containerId = await createContainer(client, p, waitOpts);
      db.prepare("UPDATE posts SET ig_container_id = ? WHERE id = ?").run(containerId, postId);
    }

    // 5) Aguarda processamento.
    step = "processing";
    const status = await client.waitForContainer(containerId, waitOpts);
    if (status === "PUBLISHED") {
      const recovered = await findPublishedMedia(client, p);
      markPublished(postId, recovered?.id ?? null, recovered?.permalink ?? null);
      finishAttempt(attemptId, "success", { step, message: "Contêiner já publicado; estado recuperado." });
      return { outcome: "success", message: "Já publicado anteriormente.", mediaId: recovered?.id ?? null };
    }

    // 6) Publica.
    step = "publish";
    const current = getPost(postId);
    if (!current || current.status !== "publishing" || current.ig_media_id) {
      throw new PublishError(step, "Estado da publicação mudou durante o envio; publicação abortada.", false, "STATE_CHANGED");
    }
    const mediaId = await client.publishContainer(containerId);
    markPublished(postId, mediaId, null);

    // 7) Link permanente (melhor esforço).
    step = "permalink";
    let permalink: string | null = null;
    try {
      permalink = (await client.getMedia(mediaId)).permalink ?? null;
      if (permalink) db.prepare("UPDATE posts SET ig_permalink = ? WHERE id = ?").run(permalink, postId);
    } catch (err) {
      logEvent("warn", "publisher", `Publicado, mas não foi possível obter o link: ${(err as Error).message}`, { postId });
    }

    finishAttempt(attemptId, "success", { step: "publish", details: { mediaId, containerId, permalink } });
    logEvent("info", "publisher", `Publicação #${postId} publicada (media id ${mediaId}).`, { postId });
    return { outcome: "success", message: "Publicado com sucesso.", mediaId, permalink };
  } catch (err) {
    return handleFailure(postId, attemptId, attemptNumber, step, err);
  }
}

function handleFailure(postId: number, attemptId: number, attemptNumber: number, step: string, err: unknown): PublishResult {
  const db = getDb();
  if (err instanceof DeferError) {
    db.prepare(
      `UPDATE posts SET status = 'scheduled', locked_at = NULL, attempts = MAX(attempts - 1, 0), next_retry_at = ?, last_error = ?, updated_at = ? WHERE id = ?`,
    ).run(err.retryAt.toISOString(), err.message, nowIso(), postId);
    finishAttempt(attemptId, "deferred", { step, code: "QUOTA", message: err.message });
    logEvent("warn", "publisher", `Publicação #${postId} adiada: ${err.message}`, { postId });
    return { outcome: "deferred", message: err.message, retryAt: err.retryAt.toISOString() };
  }

  let retryable = true;
  let code = "UNKNOWN";
  let message = err instanceof Error ? err.message : String(err);
  let details: unknown;
  if (err instanceof GraphApiError) {
    retryable = err.retryable;
    code = `GRAPH_${err.code ?? err.httpStatus}${err.subcode ? "_" + err.subcode : ""}`;
    details = err.toJSON();
    if (err.userMessage) message = `${message} — ${err.userMessage}`;
    if (err.isAuthError) message = `${message} (verifique o token de acesso e as permissões instagram_content_publish)`;
  } else if (err instanceof PublishError) {
    retryable = err.retryable;
    code = err.code;
  }

  const max = config.worker.maxAttempts;
  if (retryable && attemptNumber < max) {
    const delayMin = config.worker.retryBaseDelayMinutes * 2 ** (attemptNumber - 1);
    const retryAt = new Date(Date.now() + delayMin * 60_000).toISOString();
    db.prepare(
      `UPDATE posts SET status = 'scheduled', locked_at = NULL, next_retry_at = ?, last_error = ?, updated_at = ? WHERE id = ?`,
    ).run(retryAt, message, nowIso(), postId);
    finishAttempt(attemptId, "error", { step, code, message, details: { ...(details as object), willRetryAt: retryAt } });
    logEvent("warn", "publisher", `Falha na tentativa ${attemptNumber}/${max} da publicação #${postId} (${step}): ${message}. Nova tentativa em ${delayMin} min.`, { postId });
    return { outcome: "error", message, retryAt };
  }

  db.prepare(`UPDATE posts SET status = 'failed', locked_at = NULL, next_retry_at = NULL, last_error = ?, updated_at = ? WHERE id = ?`).run(
    message,
    nowIso(),
    postId,
  );
  finishAttempt(attemptId, "error", { step, code, message, details });
  logEvent("error", "publisher", `Publicação #${postId} falhou definitivamente (${step}): ${message}`, { postId });
  return { outcome: "error", message };
}

/** Procura, entre as mídias recentes da conta, a que corresponde à publicação. */
async function findPublishedMedia(client: GraphClient, p: PostWithMedia) {
  try {
    const norm = (s: string) => s.replace(/\s+/g, " ").trim();
    const recent = await client.listRecentMedia(25);
    return recent.find((m) => norm(m.caption ?? "") === norm(p.caption)) ?? null;
  } catch {
    return null;
  }
}

/**
 * Recupera publicações que ficaram presas em "publishing" (ex.: o processo caiu no meio).
 * Se o contêiner já foi publicado, marca como publicado sem repetir o envio.
 */
export async function recoverStalePosts(deps: PublishDeps = {}) {
  const db = getDb();
  const cutoff = new Date(Date.now() - config.worker.staleLockMinutes * 60_000).toISOString();
  const stale = db
    .prepare("SELECT id FROM posts WHERE status = 'publishing' AND (locked_at IS NULL OR locked_at < ?)")
    .all(cutoff) as { id: number }[];
  for (const { id } of stale) {
    const p = getPostWithMedia(id);
    if (!p) continue;
    let published = false;
    if (p.ig_container_id && !(deps.dryRun ?? config.worker.dryRun)) {
      try {
        const client = deps.client ?? createGraphClientFromEnv();
        const s = await client.getContainerStatus(p.ig_container_id);
        if (s.status_code === "PUBLISHED") {
          const m = await findPublishedMedia(client, p);
          markPublished(id, m?.id ?? null, m?.permalink ?? null);
          published = true;
        }
      } catch (err) {
        logEvent("warn", "recovery", `Não foi possível verificar o contêiner da publicação #${id}: ${(err as Error).message}`, { postId: id });
      }
    }
    if (published) {
      logEvent("warn", "recovery", `Publicação #${id} estava travada, mas já tinha sido publicada; estado corrigido.`, { postId: id });
    } else {
      db.prepare(
        "UPDATE posts SET status = 'scheduled', locked_at = NULL, next_retry_at = ?, updated_at = ? WHERE id = ? AND status = 'publishing'",
      ).run(nowIso(), nowIso(), id);
      db.prepare(
        "UPDATE publish_attempts SET outcome = 'error', finished_at = ?, error_message = 'Processo interrompido durante a publicação.' WHERE post_id = ? AND outcome = 'running'",
      ).run(nowIso(), id);
      logEvent("warn", "recovery", `Publicação #${id} travada em "publicando" foi devolvida à fila.`, { postId: id });
    }
  }
  return stale.length;
}
