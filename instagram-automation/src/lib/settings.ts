import { getDb } from "./db";
import { config } from "./config";

export interface AppSettings {
  require_approval: boolean;
  queue_paused: boolean;
  timezone: string;
  default_hashtags: string;
}

const DEFAULTS: Record<keyof AppSettings, string> = {
  require_approval: "true",
  queue_paused: "false",
  timezone: "",
  default_hashtags: "",
};

export function getSetting(key: string): string | undefined {
  const row = getDb().prepare("SELECT value FROM settings WHERE key = ?").get(key) as { value: string } | undefined;
  return row?.value;
}

export function setSetting(key: string, value: string) {
  getDb()
    .prepare("INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value")
    .run(key, value);
}

export function getSettings(): AppSettings {
  const raw = (k: keyof AppSettings) => getSetting(k) ?? DEFAULTS[k];
  return {
    require_approval: raw("require_approval") === "true",
    queue_paused: raw("queue_paused") === "true",
    timezone: raw("timezone") || config.defaultTimezone,
    default_hashtags: raw("default_hashtags"),
  };
}

export function updateSettings(patch: Partial<AppSettings>) {
  for (const [k, v] of Object.entries(patch)) {
    if (v === undefined || !(k in DEFAULTS)) continue;
    setSetting(k, typeof v === "boolean" ? String(v) : String(v));
  }
}
