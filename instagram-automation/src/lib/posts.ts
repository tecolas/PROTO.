import { getDb, nowIso } from "./db";
import { getMediaByIds, toMediaItem } from "./media";
import { getSettings } from "./settings";
import type { MediaItem, Post, PostStatus, PostType, PostWithMedia, PublishAttempt } from "./types";
import { contentHash, validatePostContent, type ValidationResult } from "./validation";

export class PostError extends Error {
  constructor(message: string, public status = 400, public details?: unknown) {
    super(message);
  }
}

export const EDITABLE_STATUSES: PostStatus[] = ["draft", "pending_approval", "scheduled", "failed", "rejected"];

export function getPost(id: number): Post | null {
  return (getDb().prepare("SELECT * FROM posts WHERE id = ?").get(id) as Post | undefined) ?? null;
}

export function getPostMedia(postId: number): MediaItem[] {
  const rows = getDb()
    .prepare(`SELECT m.* FROM post_media pm JOIN media m ON m.id = pm.media_id WHERE pm.post_id = ? ORDER BY pm.position`)
    .all(postId) as Parameters<typeof toMediaItem>[0][];
  return rows.map(toMediaItem);
}

export function getPostWithMedia(id: number): PostWithMedia | null {
  const p = getPost(id);
  return p ? { ...p, media: getPostMedia(id) } : null;
}

export interface ListPostsQuery {
  status?: PostStatus[];
  type?: PostType;
  from?: string;
  to?: string;
  q?: string;
  limit?: number;
  orderBy?: "scheduled_at" | "published_at" | "updated_at";
  direction?: "asc" | "desc";
}

export function listPosts(q: ListPostsQuery = {}): PostWithMedia[] {
  const where: string[] = [];
  const args: unknown[] = [];
  if (q.status?.length) {
    where.push(`status IN (${q.status.map(() => "?").join(",")})`);
    args.push(...q.status);
  }
  if (q.type) {
    where.push("type = ?");
    args.push(q.type);
  }
  const dateCol = q.orderBy === "published_at" ? "published_at" : "COALESCE(scheduled_at, published_at, created_at)";
  if (q.from) {
    where.push(`${dateCol} >= ?`);
    args.push(q.from);
  }
  if (q.to) {
    where.push(`${dateCol} < ?`);
    args.push(q.to);
  }
  if (q.q) {
    where.push("(caption LIKE ? OR title LIKE ?)");
    args.push(`%${q.q}%`, `%${q.q}%`);
  }
  const order = q.orderBy ?? "scheduled_at";
  const dir = q.direction === "desc" ? "DESC" : "ASC";
  const limit = Math.min(Math.max(q.limit ?? 500, 1), 2000);
  const posts = getDb()
    .prepare(
      `SELECT * FROM posts ${where.length ? "WHERE " + where.join(" AND ") : ""}
       ORDER BY ${order} IS NULL, ${order} ${dir}, id ${dir} LIMIT ${limit}`,
    )
    .all(...args) as Post[];
  return attachMedia(posts);
}

function attachMedia(posts: Post[]): PostWithMedia[] {
  if (posts.length === 0) return [];
  const rows = getDb()
    .prepare(
      `SELECT pm.post_id, m.* FROM post_media pm JOIN media m ON m.id = pm.media_id
       WHERE pm.post_id IN (${posts.map(() => "?").join(",")}) ORDER BY pm.position`,
    )
    .all(...posts.map((p) => p.id)) as (Parameters<typeof toMediaItem>[0] & { post_id: number })[];
  const byPost = new Map<number, MediaItem[]>();
  for (const r of rows) {
    const { post_id, ...m } = r;
    if (!byPost.has(post_id)) byPost.set(post_id, []);
    byPost.get(post_id)!.push(toMediaItem(m));
  }
  return posts.map((p) => ({ ...p, media: byPost.get(p.id) ?? [] }));
}

export interface PostInput {
  type: PostType;
  title?: string;
  caption: string;
  media_ids: string[];
  scheduled_at?: string | null;
  share_to_feed?: boolean;
}

function setPostMedia(postId: number, mediaIds: string[]) {
  const db = getDb();
  const found = getMediaByIds(mediaIds);
  if (found.length !== mediaIds.length) throw new PostError("Uma ou mais mídias não foram encontradas.");
  db.prepare("DELETE FROM post_media WHERE post_id = ?").run(postId);
  const ins = db.prepare("INSERT INTO post_media (post_id, media_id, position) VALUES (?, ?, ?)");
  mediaIds.forEach((id, i) => ins.run(postId, id, i));
}

function normalizeDate(v: string | null | undefined): string | null {
  if (!v) return null;
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) throw new PostError("Data de agendamento inválida.");
  return d.toISOString();
}

export function createPost(input: PostInput, userId: number | null): PostWithMedia {
  const db = getDb();
  const now = nowIso();
  const id = db.transaction(() => {
    const info = db
      .prepare(
        `INSERT INTO posts (type, title, caption, status, scheduled_at, share_to_feed, created_by, created_at, updated_at)
         VALUES (?, ?, ?, 'draft', ?, ?, ?, ?, ?)`,
      )
      .run(
        input.type,
        input.title ?? "",
        input.caption,
        normalizeDate(input.scheduled_at),
        input.share_to_feed === false ? 0 : 1,
        userId,
        now,
        now,
      );
    const postId = Number(info.lastInsertRowid);
    setPostMedia(postId, input.media_ids);
    return postId;
  })();
  return getPostWithMedia(id)!;
}

export function updatePost(id: number, input: Partial<PostInput>): PostWithMedia {
  const db = getDb();
  const post = getPost(id);
  if (!post) throw new PostError("Publicação não encontrada.", 404);
  if (!EDITABLE_STATUSES.includes(post.status)) {
    throw new PostError(`Não é possível editar uma publicação com status "${post.status}".`, 409);
  }
  const contentChanged =
    (input.caption !== undefined && input.caption !== post.caption) ||
    (input.type !== undefined && input.type !== post.type) ||
    input.media_ids !== undefined;
  const settings = getSettings();

  db.transaction(() => {
    db.prepare(
      `UPDATE posts SET type = ?, title = ?, caption = ?, scheduled_at = ?, share_to_feed = ?, updated_at = ? WHERE id = ?`,
    ).run(
      input.type ?? post.type,
      input.title ?? post.title,
      input.caption ?? post.caption,
      input.scheduled_at !== undefined ? normalizeDate(input.scheduled_at) : post.scheduled_at,
      input.share_to_feed === undefined ? post.share_to_feed : input.share_to_feed ? 1 : 0,
      nowIso(),
      id,
    );
    if (input.media_ids) setPostMedia(id, input.media_ids);
    // Contêiner criado com o conteúdo antigo não pode ser reaproveitado.
    if (contentChanged) db.prepare("UPDATE posts SET ig_container_id = NULL WHERE id = ?").run(id);
    // Conteúdo alterado após aprovação exige nova aprovação.
    if (contentChanged && post.approved_at) {
      const newStatus = post.status === "scheduled" && settings.require_approval ? "pending_approval" : post.status;
      db.prepare("UPDATE posts SET approved_at = NULL, approved_by = NULL, status = ? WHERE id = ?").run(newStatus, id);
    }
  })();
  return getPostWithMedia(id)!;
}

export function deletePost(id: number) {
  const post = getPost(id);
  if (!post) throw new PostError("Publicação não encontrada.", 404);
  if (post.status === "publishing") throw new PostError("A publicação está sendo enviada agora; aguarde.", 409);
  getDb().prepare("DELETE FROM posts WHERE id = ?").run(id);
}

export function validatePost(id: number, opts: { checkFiles?: boolean } = {}): ValidationResult {
  const p = getPostWithMedia(id);
  if (!p) throw new PostError("Publicação não encontrada.", 404);
  return validatePostContent(p.type, p.caption, p.media, opts);
}

function transition(id: number, from: PostStatus[], to: PostStatus, extra: Record<string, unknown> = {}) {
  const post = getPost(id);
  if (!post) throw new PostError("Publicação não encontrada.", 404);
  if (!from.includes(post.status)) {
    throw new PostError(`Ação não permitida para o status atual (${post.status}).`, 409);
  }
  const sets = ["status = ?", "updated_at = ?", ...Object.keys(extra).map((k) => `${k} = ?`)];
  getDb()
    .prepare(`UPDATE posts SET ${sets.join(", ")} WHERE id = ? AND status = ?`)
    .run(to, nowIso(), ...Object.values(extra), id, post.status);
  return getPostWithMedia(id)!;
}

/** Envia a publicação para a fila (ou para aprovação, se exigida). */
export function submitPost(id: number, userId: number): PostWithMedia {
  const post = getPost(id);
  if (!post) throw new PostError("Publicação não encontrada.", 404);
  if (!post.scheduled_at) throw new PostError("Defina a data e o horário da publicação antes de enviá-la para a fila.");
  const v = validatePost(id, { checkFiles: true });
  if (v.errors.length) throw new PostError("A publicação possui erros de validação.", 422, v.errors);
  const settings = getSettings();
  const needsApproval = settings.require_approval && !post.approved_at;
  void userId;
  return transition(id, ["draft", "rejected", "failed"], needsApproval ? "pending_approval" : "scheduled", {
    rejection_reason: null,
    attempts: 0,
    next_retry_at: null,
    last_error: null,
  });
}

export function approvePost(id: number, userId: number): PostWithMedia {
  const v = validatePost(id, { checkFiles: true });
  if (v.errors.length) throw new PostError("A publicação possui erros de validação.", 422, v.errors);
  return transition(id, ["pending_approval"], "scheduled", {
    approved_by: userId,
    approved_at: nowIso(),
    rejection_reason: null,
  });
}

export function rejectPost(id: number, reason: string): PostWithMedia {
  return transition(id, ["pending_approval", "scheduled"], "rejected", {
    rejection_reason: reason || "Sem motivo informado.",
    approved_by: null,
    approved_at: null,
  });
}

export function returnToDraft(id: number): PostWithMedia {
  return transition(id, ["pending_approval", "scheduled", "rejected", "failed"], "draft", {
    approved_by: null,
    approved_at: null,
    next_retry_at: null,
  });
}

/** Recoloca na fila uma publicação que falhou. */
export function retryPost(id: number): PostWithMedia {
  const post = getPost(id);
  if (!post) throw new PostError("Publicação não encontrada.", 404);
  const settings = getSettings();
  const to: PostStatus = settings.require_approval && !post.approved_at ? "pending_approval" : "scheduled";
  return transition(id, ["failed"], to, {
    attempts: 0,
    next_retry_at: null,
    last_error: null,
    scheduled_at: post.scheduled_at && new Date(post.scheduled_at) > new Date() ? post.scheduled_at : nowIso(),
  });
}

export function duplicatePost(id: number, userId: number): PostWithMedia {
  const p = getPostWithMedia(id);
  if (!p) throw new PostError("Publicação não encontrada.", 404);
  return createPost(
    {
      type: p.type,
      title: p.title ? `${p.title} (cópia)` : "",
      caption: p.caption,
      media_ids: p.media.map((m) => m.id),
      scheduled_at: null,
      share_to_feed: Boolean(p.share_to_feed),
    },
    userId,
  );
}

export function computePostHash(p: PostWithMedia): string {
  return contentHash(p.type, p.caption, p.media);
}

export function listAttempts(opts: { postId?: number; outcome?: string; limit?: number } = {}): PublishAttempt[] {
  const where: string[] = [];
  const args: unknown[] = [];
  if (opts.postId) {
    where.push("a.post_id = ?");
    args.push(opts.postId);
  }
  if (opts.outcome) {
    where.push("a.outcome = ?");
    args.push(opts.outcome);
  }
  return getDb()
    .prepare(
      `SELECT a.*, p.title AS post_title, p.type AS post_type FROM publish_attempts a
       JOIN posts p ON p.id = a.post_id ${where.length ? "WHERE " + where.join(" AND ") : ""}
       ORDER BY a.id DESC LIMIT ?`,
    )
    .all(...args, Math.min(opts.limit ?? 200, 1000)) as PublishAttempt[];
}

export function getStats(timezone: string) {
  const db = getDb();
  const counts = Object.fromEntries(
    (db.prepare("SELECT status, COUNT(*) AS n FROM posts GROUP BY status").all() as { status: string; n: number }[]).map(
      (r) => [r.status, r.n],
    ),
  ) as Record<string, number>;
  const now = new Date();
  const weekAgo = new Date(now.getTime() - 7 * 86400000).toISOString();
  const publishedLast7 = (
    db.prepare("SELECT COUNT(*) AS n FROM posts WHERE status = 'published' AND published_at >= ?").get(weekAgo) as { n: number }
  ).n;
  const dueNow = (
    db
      .prepare(
        "SELECT COUNT(*) AS n FROM posts WHERE status = 'scheduled' AND scheduled_at <= ? AND (next_retry_at IS NULL OR next_retry_at <= ?)",
      )
      .get(now.toISOString(), now.toISOString()) as { n: number }
  ).n;
  const errors24h = (
    db
      .prepare("SELECT COUNT(*) AS n FROM publish_attempts WHERE outcome = 'error' AND started_at >= ?")
      .get(new Date(now.getTime() - 86400000).toISOString()) as { n: number }
  ).n;
  // Publicações por dia (últimos 14 dias) no fuso configurado.
  const since = new Date(now.getTime() - 14 * 86400000).toISOString();
  const published = db
    .prepare("SELECT published_at FROM posts WHERE status = 'published' AND published_at >= ?")
    .all(since) as { published_at: string }[];
  const fmt = new Intl.DateTimeFormat("en-CA", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit" });
  const perDay: { day: string; count: number }[] = [];
  for (let i = 13; i >= 0; i--) {
    perDay.push({ day: fmt.format(new Date(now.getTime() - i * 86400000)), count: 0 });
  }
  for (const p of published) {
    const key = fmt.format(new Date(p.published_at));
    const slot = perDay.find((d) => d.day === key);
    if (slot) slot.count++;
  }
  return {
    counts: {
      draft: counts.draft ?? 0,
      pending_approval: counts.pending_approval ?? 0,
      scheduled: counts.scheduled ?? 0,
      publishing: counts.publishing ?? 0,
      published: counts.published ?? 0,
      failed: counts.failed ?? 0,
      rejected: counts.rejected ?? 0,
    },
    publishedLast7,
    dueNow,
    errors24h,
    perDay,
  };
}
