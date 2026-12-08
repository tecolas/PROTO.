import crypto from "node:crypto";
import fs from "node:fs";
import { resolveMediaPath } from "./storage";
import { countHashtags, countMentions } from "./caption-utils";
import type { MediaItem, PostType } from "./types";

/** Limites da Instagram Graph API (publicação de conteúdo). */
export const LIMITS = {
  captionMaxChars: 2200,
  maxHashtags: 30,
  maxMentions: 20,
  imageMaxBytes: 8 * 1024 * 1024,
  imageMinRatio: 4 / 5, // 0.8 (retrato 4:5)
  imageMaxRatio: 1.91, // paisagem 1.91:1
  carouselMin: 2,
  carouselMax: 10,
  reelMaxBytes: 300 * 1024 * 1024,
  reelMinSec: 3,
  reelMaxSec: 15 * 60,
  carouselVideoMaxSec: 60,
};

export interface ValidationResult {
  errors: string[];
  warnings: string[];
}

export { countHashtags, countMentions };

export function validateCaption(caption: string): ValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  const len = [...caption].length;
  if (len > LIMITS.captionMaxChars) errors.push(`Legenda com ${len} caracteres (máximo ${LIMITS.captionMaxChars}).`);
  const tags = countHashtags(caption);
  if (tags > LIMITS.maxHashtags) errors.push(`Legenda com ${tags} hashtags (máximo ${LIMITS.maxHashtags}).`);
  const mentions = countMentions(caption);
  if (mentions > LIMITS.maxMentions) errors.push(`Legenda com ${mentions} menções (máximo ${LIMITS.maxMentions}).`);
  if (len === 0) warnings.push("Legenda vazia.");
  return { errors, warnings };
}

function validateImage(m: MediaItem, label: string, r: ValidationResult) {
  if (m.mime_type !== "image/jpeg") r.errors.push(`${label}: a API aceita apenas JPEG.`);
  if (m.size_bytes > LIMITS.imageMaxBytes) r.errors.push(`${label}: imagem acima de 8 MB.`);
  if (m.width && m.height) {
    const ratio = m.width / m.height;
    if (ratio < LIMITS.imageMinRatio - 0.005 || ratio > LIMITS.imageMaxRatio + 0.005) {
      r.errors.push(
        `${label}: proporção ${ratio.toFixed(2)}:1 fora do intervalo aceito (4:5 a 1.91:1). Recorte a imagem antes de publicar.`,
      );
    }
    if (m.width < 320) r.warnings.push(`${label}: largura de ${m.width}px; o Instagram ampliará para 320px.`);
  }
}

function validateVideo(m: MediaItem, label: string, r: ValidationResult, ctx: "reel" | "carousel") {
  if (!["video/mp4", "video/quicktime"].includes(m.mime_type)) r.errors.push(`${label}: use vídeo MP4 ou MOV.`);
  if (m.size_bytes > LIMITS.reelMaxBytes) r.errors.push(`${label}: vídeo acima de 300 MB.`);
  if (m.duration_sec != null) {
    if (m.duration_sec < LIMITS.reelMinSec) r.errors.push(`${label}: vídeo com menos de 3 segundos.`);
    const max = ctx === "reel" ? LIMITS.reelMaxSec : LIMITS.carouselVideoMaxSec;
    if (m.duration_sec > max) r.errors.push(`${label}: vídeo com ${Math.round(m.duration_sec)}s (máximo ${max}s).`);
  } else {
    r.warnings.push(`${label}: não foi possível ler a duração do vídeo; o Instagram fará a validação final.`);
  }
  if (ctx === "reel" && m.width && m.height) {
    const ratio = m.width / m.height;
    if (Math.abs(ratio - 9 / 16) > 0.05) r.warnings.push(`${label}: Reels ficam melhores em 9:16 (atual ${m.width}x${m.height}).`);
  }
}

export function validatePostContent(type: PostType, caption: string, media: MediaItem[], opts: { checkFiles?: boolean } = {}): ValidationResult {
  const r = validateCaption(caption);
  if (media.length === 0) {
    r.errors.push("Selecione ao menos uma mídia.");
    return r;
  }
  if (type === "image") {
    if (media.length !== 1) r.errors.push("Publicação de imagem deve ter exatamente 1 imagem.");
    if (media[0].kind !== "image") r.errors.push("Publicação de imagem requer um arquivo de imagem. Para vídeos use Reels.");
    else validateImage(media[0], "Imagem", r);
  } else if (type === "reel") {
    if (media.length !== 1) r.errors.push("Reels deve ter exatamente 1 vídeo.");
    if (media[0].kind !== "video") r.errors.push("Reels requer um arquivo de vídeo.");
    else validateVideo(media[0], "Vídeo", r, "reel");
  } else if (type === "carousel") {
    if (media.length < LIMITS.carouselMin || media.length > LIMITS.carouselMax) {
      r.errors.push(`Carrossel deve ter entre ${LIMITS.carouselMin} e ${LIMITS.carouselMax} itens (atual: ${media.length}).`);
    }
    media.forEach((m, i) => {
      const label = `Item ${i + 1}`;
      if (m.kind === "image") validateImage(m, label, r);
      else validateVideo(m, label, r, "carousel");
    });
  }
  if (opts.checkFiles) {
    for (const m of media) {
      const p = resolveMediaPath(m.file_name);
      if (!p || !fs.existsSync(p)) r.errors.push(`Arquivo ausente no servidor: ${m.original_name}.`);
    }
  }
  return r;
}

/** Impressão digital do conteúdo, usada para evitar publicações duplicadas. */
export function contentHash(type: PostType, caption: string, media: Pick<MediaItem, "checksum">[]): string {
  const normalized = caption.replace(/\s+/g, " ").trim().toLowerCase();
  return crypto
    .createHash("sha256")
    .update([type, ...media.map((m) => m.checksum), normalized].join("|"))
    .digest("hex");
}
