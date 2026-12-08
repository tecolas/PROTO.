import { handler } from "@/lib/api";
import { HttpError } from "@/lib/auth";
import { logEvent } from "@/lib/logger";
import { findMediaByChecksum, insertMedia, listMedia } from "@/lib/media";
import { deleteStoredFiles, storeUpload } from "@/lib/storage";
import type { MediaItem } from "@/lib/types";

export const GET = handler(async (req) => {
  const sp = req.nextUrl.searchParams;
  return { media: listMedia({ kind: sp.get("kind") ?? undefined, q: sp.get("q") ?? undefined }) };
});

/** Upload de um ou mais arquivos (multipart/form-data, campo "files"). */
export const POST = handler(async (req, { user }) => {
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    throw new HttpError(400, "Envie os arquivos como multipart/form-data.");
  }
  const files = form.getAll("files").filter((f): f is File => f instanceof File);
  if (files.length === 0) throw new HttpError(400, "Nenhum arquivo enviado.");
  const tags = String(form.get("tags") ?? "").slice(0, 500);

  const created: MediaItem[] = [];
  const errors: { file: string; error: string }[] = [];
  for (const f of files) {
    try {
      const stored = await storeUpload(f);
      const existing = findMediaByChecksum(stored.checksum);
      if (existing) {
        await deleteStoredFiles(stored.fileName, stored.thumbFileName);
        created.push(existing);
        continue;
      }
      created.push(insertMedia(stored, f.name, user.id, { tags }));
    } catch (err) {
      errors.push({ file: f.name, error: (err as Error).message });
    }
  }
  if (created.length) logEvent("info", "media", `${created.length} arquivo(s) enviados por ${user.email}.`);
  return { media: created, errors };
});
