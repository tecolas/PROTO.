import { z } from "zod";
import { handler, readJson } from "@/lib/api";
import { getDb, nowIso } from "@/lib/db";
import type { CaptionTemplate } from "@/lib/types";

const CaptionBody = z.object({
  title: z.string().min(1).max(200),
  body: z.string().max(2200),
  hashtags: z.string().max(1500).default(""),
  category: z.string().max(100).default(""),
});

export const GET = handler(async (req) => {
  const q = req.nextUrl.searchParams.get("q");
  const rows = getDb()
    .prepare(
      `SELECT * FROM caption_templates ${q ? "WHERE title LIKE ? OR body LIKE ? OR category LIKE ?" : ""} ORDER BY updated_at DESC`,
    )
    .all(...(q ? [`%${q}%`, `%${q}%`, `%${q}%`] : [])) as CaptionTemplate[];
  return { captions: rows };
});

export const POST = handler(async (req) => {
  const b = CaptionBody.parse(await readJson(req));
  const now = nowIso();
  const info = getDb()
    .prepare("INSERT INTO caption_templates (title, body, hashtags, category, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)")
    .run(b.title, b.body, b.hashtags, b.category, now, now);
  return { caption: getDb().prepare("SELECT * FROM caption_templates WHERE id = ?").get(info.lastInsertRowid) };
});
