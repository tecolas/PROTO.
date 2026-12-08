import { z } from "zod";
import { handler, readJson } from "@/lib/api";
import { HttpError } from "@/lib/auth";
import { deleteMedia, getMedia, updateMedia } from "@/lib/media";

type P = { id: string };

export const GET = handler<P>(async (_req, { params }) => {
  const m = getMedia(params.id);
  if (!m) throw new HttpError(404, "Mídia não encontrada.");
  return { media: m };
});

const Patch = z.object({ alt_text: z.string().max(1000).optional(), tags: z.string().max(500).optional() });

export const PATCH = handler<P>(async (req, { params }) => {
  const m = updateMedia(params.id, Patch.parse(await readJson(req)));
  if (!m) throw new HttpError(404, "Mídia não encontrada.");
  return { media: m };
});

export const DELETE = handler<P>(async (_req, { params }) => {
  const r = await deleteMedia(params.id);
  if (!r.ok) throw new HttpError(409, r.reason ?? "Não foi possível excluir.");
  return { ok: true };
});
