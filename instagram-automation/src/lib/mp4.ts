import fs from "node:fs/promises";

/**
 * Leitor mínimo de metadados MP4/MOV (ISO BMFF): duração e dimensões.
 * Evita depender de ffprobe para validar Reels (3s–15min).
 */
export interface VideoMeta {
  durationSec: number | null;
  width: number | null;
  height: number | null;
}

interface Box {
  type: string;
  start: number; // início do conteúdo (após o cabeçalho)
  end: number;
}

function readBoxes(buf: Buffer, start: number, end: number): Box[] {
  const boxes: Box[] = [];
  let off = start;
  while (off + 8 <= end) {
    let size = buf.readUInt32BE(off);
    const type = buf.toString("latin1", off + 4, off + 8);
    let header = 8;
    if (size === 1) {
      if (off + 16 > end) break;
      size = Number(buf.readBigUInt64BE(off + 8));
      header = 16;
    } else if (size === 0) {
      size = end - off;
    }
    if (size < header || off + size > end) break;
    boxes.push({ type, start: off + header, end: off + size });
    off += size;
  }
  return boxes;
}

async function findMoov(file: string): Promise<Buffer | null> {
  const fh = await fs.open(file, "r");
  try {
    const { size: fileSize } = await fh.stat();
    let off = 0;
    const head = Buffer.alloc(16);
    while (off + 8 <= fileSize) {
      const { bytesRead } = await fh.read(head, 0, 16, off);
      if (bytesRead < 8) break;
      let size = head.readUInt32BE(0);
      const type = head.toString("latin1", 4, 8);
      let header = 8;
      if (size === 1) {
        size = Number(head.readBigUInt64BE(8));
        header = 16;
      } else if (size === 0) {
        size = fileSize - off;
      }
      if (size < header) break;
      if (type === "moov") {
        if (size > 64 * 1024 * 1024) return null;
        const buf = Buffer.alloc(size - header);
        await fh.read(buf, 0, buf.length, off + header);
        return buf;
      }
      off += size;
    }
    return null;
  } finally {
    await fh.close();
  }
}

export async function readVideoMeta(file: string): Promise<VideoMeta> {
  const meta: VideoMeta = { durationSec: null, width: null, height: null };
  let moov: Buffer | null;
  try {
    moov = await findMoov(file);
  } catch {
    return meta;
  }
  if (!moov) return meta;

  for (const box of readBoxes(moov, 0, moov.length)) {
    if (box.type === "mvhd") {
      const version = moov.readUInt8(box.start);
      if (version === 1) {
        const timescale = moov.readUInt32BE(box.start + 20);
        const duration = Number(moov.readBigUInt64BE(box.start + 24));
        if (timescale) meta.durationSec = duration / timescale;
      } else {
        const timescale = moov.readUInt32BE(box.start + 12);
        const duration = moov.readUInt32BE(box.start + 16);
        if (timescale) meta.durationSec = duration / timescale;
      }
    } else if (box.type === "trak" && meta.width === null) {
      for (const sub of readBoxes(moov, box.start, box.end)) {
        if (sub.type !== "tkhd") continue;
        const version = moov.readUInt8(sub.start);
        // largura/altura ficam nos últimos 8 bytes do tkhd (ponto fixo 16.16)
        const w = moov.readUInt32BE(sub.end - 8) / 65536;
        const h = moov.readUInt32BE(sub.end - 4) / 65536;
        void version;
        if (w > 0 && h > 0) {
          meta.width = Math.round(w);
          meta.height = Math.round(h);
        }
      }
    }
  }
  return meta;
}
