import { DateTime } from "luxon";

export function fmtDateTime(iso: string | null | undefined, tz: string, opts: Intl.DateTimeFormatOptions = {}) {
  if (!iso) return "—";
  return new Intl.DateTimeFormat("pt-BR", {
    timeZone: tz,
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    ...opts,
  }).format(new Date(iso));
}

export function fmtTime(iso: string, tz: string) {
  return new Intl.DateTimeFormat("pt-BR", { timeZone: tz, hour: "2-digit", minute: "2-digit" }).format(new Date(iso));
}

export function fmtRelative(iso: string | null | undefined) {
  if (!iso) return "—";
  return DateTime.fromISO(iso).setLocale("pt-BR").toRelative() ?? "";
}

/** Converte ISO (UTC) para o valor de <input type="datetime-local"> no fuso configurado. */
export function isoToLocalInput(iso: string | null | undefined, tz: string) {
  if (!iso) return "";
  return DateTime.fromISO(iso, { zone: "utc" }).setZone(tz).toFormat("yyyy-MM-dd'T'HH:mm");
}

/** Converte o valor de <input type="datetime-local"> (no fuso configurado) para ISO UTC. */
export function localInputToIso(value: string, tz: string) {
  if (!value) return null;
  const dt = DateTime.fromISO(value, { zone: tz });
  return dt.isValid ? dt.toUTC().toISO() : null;
}

export function fmtBytes(n: number) {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

export function fmtDuration(sec: number | null) {
  if (sec == null) return "";
  const m = Math.floor(sec / 60);
  const s = Math.round(sec % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}
