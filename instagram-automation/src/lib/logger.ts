import { getDb, nowIso } from "./db";

type Level = "info" | "warn" | "error";

/** Registra no console e na tabela event_log (visível na tela de Logs). */
export function logEvent(
  level: Level,
  source: string,
  message: string,
  extra: { postId?: number; context?: unknown } = {},
) {
  const line = `[${new Date().toISOString()}] ${level.toUpperCase()} ${source}: ${message}`;
  if (level === "error") console.error(line);
  else if (level === "warn") console.warn(line);
  else console.log(line);
  try {
    getDb()
      .prepare("INSERT INTO event_log (level, source, message, post_id, context, created_at) VALUES (?, ?, ?, ?, ?, ?)")
      .run(
        level,
        source,
        message,
        extra.postId ?? null,
        extra.context === undefined ? null : JSON.stringify(extra.context),
        nowIso(),
      );
  } catch (err) {
    console.error("Falha ao gravar log no banco:", err);
  }
}
