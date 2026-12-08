import crypto from "node:crypto";
import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { ReadableStream as WebReadableStream } from "node:stream/web";
import sharp from "sharp";
import { config } from "./config";
import { readVideoMeta } from "./mp4";

export const IMAGE_INPUT_TYPES = ["image/jpeg", "image/png", "image/webp", "image/heic", "image/heif"];
export const VIDEO_INPUT_TYPES = ["video/mp4", "video/quicktime"];

const VIDEO_EXT: Record<string, string> = { "video/mp4": ".mp4", "video/quicktime": ".mov" };

export function uploadsDir() {
  return config.uploadDir;
}
export function thumbsDir() {
  return path.join(/*turbopackIgnore: true*/ config.uploadDir, "thumbs");
}

export function ensureStorage() {
  fs.mkdirSync(uploadsDir(), { recursive: true });
  fs.mkdirSync(thumbsDir(), { recursive: true });
}

/** Caminho absoluto seguro para um arquivo de mídia (impede path traversal). */
export function resolveMediaPath(fileName: string, thumb = false): string | null {
  if (!/^[a-zA-Z0-9_-]+\.(jpg|mp4|mov|webp)$/.test(fileName)) return null;
  return path.join(/*turbopackIgnore: true*/ thumb ? thumbsDir() : uploadsDir(), fileName);
}

export function publicMediaUrl(fileName: string): string {
  return `${config.publicBaseUrl}/media/${fileName}`;
}

export interface StoredFile {
  kind: "image" | "video";
  fileName: string;
  thumbFileName: string | null;
  mimeType: string;
  sizeBytes: number;
  width: number | null;
  height: number | null;
  durationSec: number | null;
  checksum: string;
}

async function sha256File(file: string): Promise<string> {
  const hash = crypto.createHash("sha256");
  await pipeline(fs.createReadStream(file), hash);
  return hash.digest("hex");
}

/**
 * Salva um arquivo enviado. Imagens são normalizadas para JPEG (exigência da API do
 * Instagram), com orientação EXIF aplicada e metadados removidos.
 */
export async function storeUpload(file: File): Promise<StoredFile> {
  ensureStorage();
  const mime = (file.type || "").toLowerCase();
  const maxBytes = config.maxUploadMb * 1024 * 1024;
  if (file.size > maxBytes) throw new Error(`Arquivo maior que o limite de ${config.maxUploadMb} MB.`);

  const id = crypto.randomUUID();
  const tmp = path.join(/*turbopackIgnore: true*/ uploadsDir(), `${id}.upload`);
  await pipeline(Readable.fromWeb(file.stream() as unknown as WebReadableStream), fs.createWriteStream(tmp));

  try {
    if (IMAGE_INPUT_TYPES.includes(mime)) {
      const fileName = `${id}.jpg`;
      const dest = path.join(/*turbopackIgnore: true*/ uploadsDir(), fileName);
      const img = sharp(tmp, { failOn: "error" }).rotate();
      const info = await img
        .flatten({ background: "#ffffff" })
        .jpeg({ quality: 90, mozjpeg: true })
        .toFile(dest);
      const thumbFileName = `${id}.webp`;
      await sharp(dest).resize({ width: 480, height: 480, fit: "inside" }).webp({ quality: 75 }).toFile(path.join(/*turbopackIgnore: true*/ thumbsDir(), thumbFileName));
      return {
        kind: "image",
        fileName,
        thumbFileName,
        mimeType: "image/jpeg",
        sizeBytes: info.size,
        width: info.width,
        height: info.height,
        durationSec: null,
        checksum: await sha256File(dest),
      };
    }
    if (VIDEO_INPUT_TYPES.includes(mime)) {
      const fileName = `${id}${VIDEO_EXT[mime]}`;
      const dest = path.join(/*turbopackIgnore: true*/ uploadsDir(), fileName);
      await fsp.rename(tmp, dest);
      const meta = await readVideoMeta(dest);
      const stat = await fsp.stat(dest);
      return {
        kind: "video",
        fileName,
        thumbFileName: null,
        mimeType: mime,
        sizeBytes: stat.size,
        width: meta.width,
        height: meta.height,
        durationSec: meta.durationSec,
        checksum: await sha256File(dest),
      };
    }
    throw new Error(`Tipo de arquivo não suportado: ${mime || "desconhecido"}. Use JPEG, PNG, WebP, HEIC, MP4 ou MOV.`);
  } finally {
    await fsp.rm(tmp, { force: true });
  }
}

export async function deleteStoredFiles(fileName: string, thumbFileName: string | null) {
  const p = resolveMediaPath(fileName);
  if (p) await fsp.rm(p, { force: true });
  if (thumbFileName) {
    const t = resolveMediaPath(thumbFileName, true);
    if (t) await fsp.rm(t, { force: true });
  }
}

/** Gera uma versão reduzida em base64 (para enviar à IA). */
export async function imageAsBase64Jpeg(fileName: string, maxSide = 1024): Promise<string | null> {
  const p = resolveMediaPath(fileName);
  if (!p || !fs.existsSync(/*turbopackIgnore: true*/ p)) return null;
  const buf = await sharp(p).resize({ width: maxSide, height: maxSide, fit: "inside" }).jpeg({ quality: 80 }).toBuffer();
  return buf.toString("base64");
}
