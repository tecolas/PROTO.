import { config } from "./config";
import { getDb, nowIso } from "./db";
import { logEvent } from "./logger";
import { publishPost, recoverStalePosts, type PublishDeps } from "./instagram/publisher";
import { getSettings, setSetting } from "./settings";

let running = false;

export interface TickSummary {
  skipped?: string;
  recovered: number;
  processed: { postId: number; outcome: string; message: string }[];
}

/** IDs de publicações cujo horário chegou e que podem ser publicadas agora. */
export function findDuePosts(now = new Date(), limit = config.worker.maxPostsPerTick): number[] {
  const settings = getSettings();
  const iso = now.toISOString();
  return (
    getDb()
      .prepare(
        `SELECT id FROM posts
         WHERE status = 'scheduled' AND scheduled_at IS NOT NULL AND scheduled_at <= ?
           AND (next_retry_at IS NULL OR next_retry_at <= ?)
           AND ig_media_id IS NULL
           AND (? = 0 OR approved_at IS NOT NULL)
         ORDER BY scheduled_at ASC, id ASC LIMIT ?`,
      )
      .all(iso, iso, settings.require_approval ? 1 : 0, limit) as { id: number }[]
  ).map((r) => r.id);
}

/** Um ciclo da fila: recupera travados e publica o que estiver vencido. */
export async function runQueueTick(deps: PublishDeps = {}, opts: { heartbeat?: boolean } = {}): Promise<TickSummary> {
  const summary: TickSummary = { recovered: 0, processed: [] };
  if (running) return { ...summary, skipped: "Ciclo anterior ainda em execução." };
  running = true;
  try {
    if (opts.heartbeat !== false) setSetting("worker_last_tick", nowIso());
    if (getSettings().queue_paused) return { ...summary, skipped: "Fila pausada." };
    summary.recovered = await recoverStalePosts(deps);
    for (const id of findDuePosts()) {
      const r = await publishPost(id, "worker", deps);
      summary.processed.push({ postId: id, outcome: r.outcome, message: r.message });
    }
    return summary;
  } catch (err) {
    logEvent("error", "worker", `Erro no ciclo da fila: ${(err as Error).message}`);
    throw err;
  } finally {
    running = false;
  }
}

export function workerStatus() {
  const db = getDb();
  const row = db.prepare("SELECT value FROM settings WHERE key = 'worker_last_tick'").get() as { value: string } | undefined;
  const last = row?.value ?? null;
  const online = last ? Date.now() - new Date(last).getTime() < 3 * 60_000 : false;
  return { lastTick: last, online };
}
