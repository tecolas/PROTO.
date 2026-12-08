import { handler } from "@/lib/api";
import { getDb } from "@/lib/db";
import type { EventLogEntry } from "@/lib/types";

export const GET = handler(async (req) => {
  const sp = req.nextUrl.searchParams;
  const level = sp.get("level");
  const limit = Math.min(Number(sp.get("limit") ?? 200) || 200, 1000);
  const rows = getDb()
    .prepare(
      `SELECT * FROM event_log ${level ? "WHERE level = ?" : ""} ORDER BY id DESC LIMIT ?`,
    )
    .all(...(level ? [level, limit] : [limit])) as EventLogEntry[];
  return { events: rows };
});
