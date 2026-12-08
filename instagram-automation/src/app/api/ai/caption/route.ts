import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { handler, readJson } from "@/lib/api";
import { AiNotConfiguredError, generateCaptions } from "@/lib/ai";
import { HttpError } from "@/lib/auth";
import { logEvent } from "@/lib/logger";

const Body = z.object({
  brief: z.string().min(3).max(4000),
  postType: z.enum(["image", "carousel", "reel"]).default("image"),
  tone: z.string().max(200).optional(),
  audience: z.string().max(300).optional(),
  callToAction: z.string().max(300).optional(),
  language: z.string().max(60).optional(),
  maxHashtags: z.number().int().min(0).max(30).optional(),
  brandVoice: z.string().max(2000).optional(),
  existingCaption: z.string().max(2200).optional(),
  mediaIds: z.array(z.string().max(64)).max(10).optional(),
  variations: z.number().int().min(1).max(5).optional(),
});

export const POST = handler(async (req, { user }) => {
  const body = Body.parse(await readJson(req));
  try {
    const suggestions = await generateCaptions(body);
    logEvent("info", "ai", `${suggestions.length} sugestão(ões) de legenda geradas para ${user.email}.`);
    return { suggestions };
  } catch (err) {
    if (err instanceof AiNotConfiguredError) throw new HttpError(503, err.message);
    if (err instanceof Anthropic.RateLimitError) throw new HttpError(429, "Limite de uso da IA atingido. Tente novamente em instantes.");
    if (err instanceof Anthropic.AuthenticationError) throw new HttpError(502, "Chave da API de IA inválida (ANTHROPIC_API_KEY).");
    if (err instanceof Anthropic.APIError) {
      logEvent("error", "ai", `Erro da API de IA (${err.status}): ${err.message}`);
      throw new HttpError(502, "Erro ao gerar legenda com a IA.");
    }
    throw err;
  }
});
