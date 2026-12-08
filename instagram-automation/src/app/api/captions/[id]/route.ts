import { z } from "zod";
import { handler, readJson } from "@/lib/api";
import { HttpError } from "@/lib/auth";
import { getDb, nowIso } from "@/lib/db";
import type { CaptionTemplate } from "@/lib/types";

type P = { id: string };
const Patch = z.object({
  title: z.string().min(1).max(200).optional(),
  body: z.string().max(2200).optional(),
  hashtags: z.string().max(1500).optional(),
  category: z.string().max(100).optional(),
});

export const PATCH = handler<P>(async (req, { params }) => {
  const db = getDb();
  const cur = db.prepare("SELECT * FROM caption_templates WHERE id = ?").get(Number(params.id)) as CaptionTemplate | undefined;
  if (!cur) throw new HttpError(404, "Legenda não encontrada.");
  const b = Patch.parse(await readJson(req));
  db.prepare("UPDATE caption_templates SET title = ?, body = ?, hashtags = ?, category = ?, updated_at = ? WHERE id = ?").run(
    b.title ?? cur.title,
    b.body ?? cur.body,
    b.hashtags ?? cur.hashtags,
    b.category ?? cur.category,
    nowIso(),
    cur.id,
  );
  return { caption: db.prepare("SELECT * FROM caption_templates WHERE id = ?").get(cur.id) };
});

export const DELETE = handler<P>(async (_req, { params }) => {
  getDb().prepare("DELETE FROM caption_templates WHERE id = ?").run(Number(params.id));
  return { ok: true };
});
