import Anthropic from "@anthropic-ai/sdk";
import { config } from "./config";
import { getMediaByIds } from "./media";
import { imageAsBase64Jpeg } from "./storage";

/**
 * Integração opcional com IA (Claude, da Anthropic) para gerar legendas comerciais,
 * hashtags e descrições (texto alternativo). A chave fica apenas no servidor (ANTHROPIC_API_KEY).
 */

export interface CaptionRequest {
  brief: string;
  postType: "image" | "carousel" | "reel";
  tone?: string;
  audience?: string;
  callToAction?: string;
  language?: string;
  maxHashtags?: number;
  brandVoice?: string;
  existingCaption?: string;
  mediaIds?: string[];
  variations?: number;
}

export interface CaptionSuggestion {
  caption: string;
  hashtags: string[];
  description: string;
}

export class AiNotConfiguredError extends Error {
  constructor() {
    super("Integração com IA não configurada. Defina ANTHROPIC_API_KEY no .env do servidor.");
  }
}

const OUTPUT_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["suggestions"],
  properties: {
    suggestions: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["caption", "hashtags", "description"],
        properties: {
          caption: { type: "string", description: "Legenda pronta para o Instagram, sem as hashtags." },
          hashtags: { type: "array", items: { type: "string" }, description: "Hashtags sem o símbolo #." },
          description: { type: "string", description: "Descrição objetiva da mídia (texto alternativo / acessibilidade)." },
        },
      },
    },
  },
} as const;

const SYSTEM_PROMPT = `Você é um redator de marketing especializado em Instagram para negócios.
Escreva legendas comerciais claras, persuasivas e autênticas, adequadas ao público e ao tom pedidos.
Regras:
- A legenda deve ter no máximo 2.000 caracteres e não deve conter hashtags (elas vão em um campo separado).
- Use parágrafos curtos e, se fizer sentido, emojis com moderação.
- Inclua uma chamada para ação quando houver uma.
- Não invente preços, prazos, promoções ou dados que não foram informados.
- Hashtags: relevantes, específicas do nicho, sem espaços e sem o símbolo #.
- A descrição deve descrever objetivamente o conteúdo visual, para acessibilidade.
- Escreva no idioma solicitado.`;

let client: Anthropic | null = null;
function getClient() {
  if (!config.ai.configured) throw new AiNotConfiguredError();
  client ??= new Anthropic();
  return client;
}

export async function generateCaptions(req: CaptionRequest): Promise<CaptionSuggestion[]> {
  const anthropic = getClient();
  const variations = Math.min(Math.max(req.variations ?? 3, 1), 5);
  const maxHashtags = Math.min(Math.max(req.maxHashtags ?? 15, 0), 30);

  const content: Anthropic.Beta.BetaContentBlockParam[] = [];
  // Envia até 3 imagens reduzidas para a IA "ver" o conteúdo.
  const media = getMediaByIds(req.mediaIds ?? []).filter((m) => m.kind === "image").slice(0, 3);
  for (const m of media) {
    const data = await imageAsBase64Jpeg(m.file_name);
    if (data) content.push({ type: "image", source: { type: "base64", media_type: "image/jpeg", data } });
  }
  const typeLabel = { image: "post de imagem", carousel: "carrossel", reel: "Reels (vídeo)" }[req.postType];
  content.push({
    type: "text",
    text: [
      `Crie ${variations} opções de legenda para um ${typeLabel} no Instagram.`,
      `Briefing: ${req.brief}`,
      req.tone && `Tom de voz: ${req.tone}`,
      req.audience && `Público-alvo: ${req.audience}`,
      req.callToAction && `Chamada para ação: ${req.callToAction}`,
      req.brandVoice && `Diretrizes da marca: ${req.brandVoice}`,
      req.existingCaption && `Legenda atual (melhore-a mantendo a ideia central):\n${req.existingCaption}`,
      `Quantidade de hashtags por opção: até ${maxHashtags}.`,
      `Idioma: ${req.language || "português do Brasil"}.`,
      media.length ? "As imagens anexadas são a mídia da publicação; use-as como referência." : "",
    ]
      .filter(Boolean)
      .join("\n"),
  });

  const response = await anthropic.beta.messages.create({
    model: config.ai.model,
    max_tokens: 16000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    system: SYSTEM_PROMPT,
    output_config: { effort: "medium", format: { type: "json_schema", schema: OUTPUT_SCHEMA } },
    messages: [{ role: "user", content }],
  });

  if (response.stop_reason === "refusal") {
    throw new Error("A IA recusou este pedido. Reformule o briefing.");
  }
  const text = response.content.find((b) => b.type === "text");
  if (!text || text.type !== "text") throw new Error("A IA não retornou texto.");
  const parsed = JSON.parse(text.text) as { suggestions: CaptionSuggestion[] };
  return parsed.suggestions.map((s) => ({
    caption: s.caption.trim(),
    hashtags: s.hashtags.map((h) => h.replace(/^#/, "").replace(/\s+/g, "")).filter(Boolean).slice(0, maxHashtags),
    description: s.description.trim(),
  }));
}
