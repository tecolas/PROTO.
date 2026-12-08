import { getDb, nowIso } from "./db";
import { deleteStoredFiles, publicMediaUrl, type StoredFile } from "./storage";
import type { MediaItem } from "./types";

type MediaRow = Omit<MediaItem, "url" | "thumb_url">;

export function toMediaItem(row: MediaRow & { usage_count?: number }): MediaItem {
  return {
    ...row,
    // URL interna (autenticada pelo nome aleatório) para pré-visualização na interface.
    url: `/media/${row.file_name}`,
    thumb_url: row.thumb_file_name ? `/media/thumbs/${row.thumb_file_name}` : `/media/${row.file_name}`,
  };
}

export function publicUrlFor(m: Pick<MediaItem, "file_name">) {
  return publicMediaUrl(m.file_name);
}

export function listMedia(opts: { kind?: string; q?: string } = {}): MediaItem[] {
  const where: string[] = [];
  const args: unknown[] = [];
  if (opts.kind === "image" || opts.kind === "video") {
    where.push("m.kind = ?");
    args.push(opts.kind);
  }
  if (opts.q) {
    where.push("(m.original_name LIKE ? OR m.tags LIKE ? OR m.alt_text LIKE ?)");
    const like = `%${opts.q}%`;
    args.push(like, like, like);
  }
  const rows = getDb()
    .prepare(
      `SELECT m.*, (SELECT COUNT(*) FROM post_media pm WHERE pm.media_id = m.id) AS usage_count
       FROM media m ${where.length ? "WHERE " + where.join(" AND ") : ""}
       ORDER BY m.created_at DESC`,
    )
    .all(...args) as (MediaRow & { usage_count: number })[];
  return rows.map(toMediaItem);
}

export function getMedia(id: string): MediaItem | null {
  const row = getDb().prepare("SELECT * FROM media WHERE id = ?").get(id) as MediaRow | undefined;
  return row ? toMediaItem(row) : null;
}

export function getMediaByIds(ids: string[]): MediaItem[] {
  if (ids.length === 0) return [];
  const rows = getDb()
    .prepare(`SELECT * FROM media WHERE id IN (${ids.map(() => "?").join(",")})`)
    .all(...ids) as MediaRow[];
  const byId = new Map(rows.map((r) => [r.id, toMediaItem(r)]));
  return ids.map((id) => byId.get(id)).filter((m): m is MediaItem => Boolean(m));
}

export function insertMedia(stored: StoredFile, originalName: string, userId: number | null, extra: { alt_text?: string; tags?: string } = {}): MediaItem {
  const id = stored.fileName.replace(/\.[a-z0-9]+$/, "");
  getDb()
    .prepare(
      `INSERT INTO media (id, kind, original_name, file_name, thumb_file_name, mime_type, size_bytes, width, height,
         duration_sec, checksum, alt_text, tags, created_by, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      id,
      stored.kind,
      originalName.slice(0, 255),
      stored.fileName,
      stored.thumbFileName,
      stored.mimeType,
      stored.sizeBytes,
      stored.width,
      stored.height,
      stored.durationSec,
      stored.checksum,
      extra.alt_text ?? "",
      extra.tags ?? "",
      userId,
      nowIso(),
    );
  return getMedia(id)!;
}

export function findMediaByChecksum(checksum: string): MediaItem | null {
  const row = getDb().prepare("SELECT * FROM media WHERE checksum = ? LIMIT 1").get(checksum) as MediaRow | undefined;
  return row ? toMediaItem(row) : null;
}

export function updateMedia(id: string, patch: { alt_text?: string; tags?: string }) {
  const m = getMedia(id);
  if (!m) return null;
  getDb()
    .prepare("UPDATE media SET alt_text = ?, tags = ? WHERE id = ?")
    .run(patch.alt_text ?? m.alt_text, patch.tags ?? m.tags, id);
  return getMedia(id);
}

export async function deleteMedia(id: string): Promise<{ ok: boolean; reason?: string }> {
  const m = getMedia(id);
  if (!m) return { ok: false, reason: "Mídia não encontrada." };
  const used = getDb().prepare("SELECT COUNT(*) AS n FROM post_media WHERE media_id = ?").get(id) as { n: number };
  if (used.n > 0) return { ok: false, reason: "Esta mídia está vinculada a publicações. Remova-a das publicações antes de excluir." };
  getDb().prepare("DELETE FROM media WHERE id = ?").run(id);
  await deleteStoredFiles(m.file_name, m.thumb_file_name);
  return { ok: true };
}
