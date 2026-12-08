import { DateTime } from "luxon";
import { getDb } from "./db";
import type { TimeSlot } from "./types";

export function listSlots(): TimeSlot[] {
  return getDb().prepare("SELECT * FROM time_slots ORDER BY weekday, time").all() as TimeSlot[];
}

export function replaceSlots(slots: { weekday: number; time: string; enabled?: boolean }[]) {
  const db = getDb();
  db.transaction(() => {
    db.prepare("DELETE FROM time_slots").run();
    const ins = db.prepare("INSERT OR IGNORE INTO time_slots (weekday, time, enabled) VALUES (?, ?, ?)");
    for (const s of slots) ins.run(s.weekday, s.time, s.enabled === false ? 0 : 1);
  })();
}

/**
 * Calcula o próximo horário livre a partir de `from`, segundo os dias/horários configurados
 * no fuso informado. `taken` contém instantes (ms) já ocupados por outras publicações.
 */
export function computeNextSlot(
  from: Date,
  timezone: string,
  slots: Pick<TimeSlot, "weekday" | "time" | "enabled">[],
  taken: Set<number>,
  horizonDays = 90,
): Date | null {
  const active = slots.filter((s) => s.enabled).sort((a, b) => a.time.localeCompare(b.time));
  if (active.length === 0) return null;
  const start = DateTime.fromJSDate(from, { zone: timezone });
  if (!start.isValid) throw new Error(`Fuso horário inválido: ${timezone}`);
  for (let d = 0; d <= horizonDays; d++) {
    const day = start.plus({ days: d }).startOf("day");
    for (const s of active) {
      if (s.weekday !== day.weekday) continue;
      const [h, m] = s.time.split(":").map(Number);
      const candidate = day.set({ hour: h, minute: m, second: 0, millisecond: 0 });
      if (candidate <= start) continue;
      const ms = candidate.toMillis();
      if (taken.has(ms)) continue;
      return candidate.toJSDate();
    }
  }
  return null;
}

/** Próximo horário livre, considerando publicações já agendadas/pendentes. */
export function nextFreeSlot(timezone: string, from = new Date(), excludePostId?: number): Date | null {
  const rows = getDb()
    .prepare(
      `SELECT scheduled_at FROM posts
       WHERE scheduled_at IS NOT NULL AND status IN ('pending_approval','scheduled','publishing') AND id != ?`,
    )
    .all(excludePostId ?? -1) as { scheduled_at: string }[];
  const taken = new Set(rows.map((r) => new Date(r.scheduled_at).setSeconds(0, 0)));
  return computeNextSlot(from, timezone, listSlots(), taken);
}

export function isValidTimezone(tz: string): boolean {
  return DateTime.local().setZone(tz).isValid;
}
