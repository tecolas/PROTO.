import fs from "node:fs";
import { Readable } from "node:stream";
import { NextRequest } from "next/server";
import { resolveMediaPath } from "@/lib/storage";

/**
 * Serve os arquivos de mídia publicamente. A API da Meta baixa as imagens/vídeos
 * a partir desta URL no momento da publicação, por isso ela não exige login.
 * Os nomes são UUIDs aleatórios (não enumeráveis) e só arquivos do diretório de
 * uploads podem ser lidos.
 */
const TYPES: Record<string, string> = { jpg: "image/jpeg", webp: "image/webp", mp4: "video/mp4", mov: "video/quicktime" };

export async function GET(req: NextRequest, ctx: { params: Promise<{ path: string[] }> }) {
  const { path: parts } = await ctx.params;
  const thumb = parts.length === 2 && parts[0] === "thumbs";
  if (!(parts.length === 1 || thumb)) return new Response("Not found", { status: 404 });
  const file = resolveMediaPath(parts[parts.length - 1], thumb);
  if (!file || !fs.existsSync(file)) return new Response("Not found", { status: 404 });

  const stat = fs.statSync(file);
  const ext = file.split(".").pop()!;
  const headers: Record<string, string> = {
    "Content-Type": TYPES[ext] ?? "application/octet-stream",
    "Accept-Ranges": "bytes",
    "Cache-Control": "public, max-age=31536000, immutable",
    "X-Content-Type-Options": "nosniff",
  };

  const range = req.headers.get("range");
  if (range) {
    const m = /^bytes=(\d*)-(\d*)$/.exec(range);
    if (m) {
      let start = m[1] ? Number(m[1]) : NaN;
      let end = m[2] ? Number(m[2]) : stat.size - 1;
      if (Number.isNaN(start)) {
        start = Math.max(0, stat.size - end);
        end = stat.size - 1;
      }
      end = Math.min(end, stat.size - 1);
      if (start > end || start >= stat.size) {
        return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${stat.size}` } });
      }
      const stream = Readable.toWeb(fs.createReadStream(file, { start, end })) as ReadableStream;
      return new Response(stream, {
        status: 206,
        headers: { ...headers, "Content-Range": `bytes ${start}-${end}/${stat.size}`, "Content-Length": String(end - start + 1) },
      });
    }
  }
  if (req.method === "HEAD") return new Response(null, { headers: { ...headers, "Content-Length": String(stat.size) } });
  const stream = Readable.toWeb(fs.createReadStream(file)) as ReadableStream;
  return new Response(stream, { headers: { ...headers, "Content-Length": String(stat.size) } });
}

export { GET as HEAD };
