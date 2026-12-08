import { z } from "zod";
import { handler, readJson } from "@/lib/api";
import { HttpError } from "@/lib/auth";
import { config } from "@/lib/config";
import { getDb } from "@/lib/db";
import { logEvent } from "@/lib/logger";
import { getSettings, updateSettings } from "@/lib/settings";
import { isValidTimezone, listSlots, replaceSlots } from "@/lib/slots";

function publicConfig() {
  // Somente informações não sensíveis — tokens nunca saem do servidor.
  return {
    instagramConfigured: config.instagram.configured,
    igUserId: config.instagram.userId ? config.instagram.userId.replace(/.(?=.{4})/g, "•") : "",
    apiBaseUrl: config.instagram.apiBaseUrl,
    apiVersion: config.instagram.apiVersion,
    appSecretProof: Boolean(config.instagram.appSecret),
    publicBaseUrl: config.publicBaseUrl,
    aiConfigured: config.ai.configured,
    aiModel: config.ai.model,
    workerCron: config.worker.cron,
    maxAttempts: config.worker.maxAttempts,
    retryBaseDelayMinutes: config.worker.retryBaseDelayMinutes,
    dedupWindowHours: config.worker.dedupWindowHours,
    dryRun: config.worker.dryRun,
    maxUploadMb: config.maxUploadMb,
  };
}

export const GET = handler(async () => ({ settings: getSettings(), slots: listSlots(), config: publicConfig() }));

const Body = z.object({
  require_approval: z.boolean().optional(),
  queue_paused: z.boolean().optional(),
  timezone: z.string().max(64).optional(),
  default_hashtags: z.string().max(1500).optional(),
  slots: z
    .array(
      z.object({
        weekday: z.number().int().min(1).max(7),
        time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
        enabled: z.boolean().optional(),
      }),
    )
    .max(200)
    .optional(),
});

export const PUT = handler(async (req, { user }) => {
  const b = Body.parse(await readJson(req));
  if (b.timezone && !isValidTimezone(b.timezone)) throw new HttpError(400, "Fuso horário inválido.");
  const before = getSettings();
  const { slots, ...settings } = b;
  updateSettings(settings);
  if (slots) replaceSlots(slots);
  // Ao ativar a aprovação obrigatória, itens ainda não aprovados voltam para aprovação.
  if (b.require_approval && !before.require_approval) {
    const r = getDb()
      .prepare("UPDATE posts SET status = 'pending_approval' WHERE status = 'scheduled' AND approved_at IS NULL")
      .run();
    if (r.changes) logEvent("info", "settings", `${r.changes} publicação(ões) movidas para aprovação.`);
  }
  logEvent("info", "settings", `Configurações atualizadas por ${user.email}.`, { context: { ...settings, slots: slots?.length } });
  return { settings: getSettings(), slots: listSlots(), config: publicConfig() };
});
