import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import sharp from "sharp";
import { getDb, openDatabase, setDbForTesting } from "@/lib/db";
import { insertMedia } from "@/lib/media";
import { storeUpload } from "@/lib/storage";
import type { MediaItem } from "@/lib/types";

export function setupTestEnv() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "iga-test-"));
  process.env.DATABASE_PATH = path.join(dir, "test.db");
  process.env.UPLOAD_DIR = path.join(dir, "uploads");
  process.env.PUBLIC_BASE_URL = "https://exemplo.test";
  process.env.SESSION_SECRET = "x".repeat(40);
  process.env.CONTAINER_POLL_INTERVAL_MS = "100";
  process.env.DEDUP_WINDOW_HOURS = "24";
  process.env.MAX_PUBLISH_ATTEMPTS = "3";
  process.env.PUBLISH_DRY_RUN = "false";
  setDbForTesting(openDatabase(process.env.DATABASE_PATH));
  return {
    dir,
    cleanup() {
      getDb().close();
      setDbForTesting(undefined);
      fs.rmSync(dir, { recursive: true, force: true });
    },
  };
}

let imgCounter = 0;
export async function makeImage(width = 1080, height = 1350, format: "png" | "jpeg" = "jpeg"): Promise<MediaItem> {
  imgCounter++;
  const buf = await sharp({
    create: { width, height, channels: 3, background: { r: (imgCounter * 40) % 255, g: 120, b: (imgCounter * 70) % 255 } },
  })
    [format]()
    .toBuffer();
  const file = new File([new Uint8Array(buf)], `img${imgCounter}.${format === "png" ? "png" : "jpg"}`, { type: `image/${format}` });
  const stored = await storeUpload(file);
  return insertMedia(stored, file.name, null);
}

/** MP4 mínimo (apenas ftyp + moov com mvhd/tkhd) — suficiente para validar metadados. */
export function buildMinimalMp4(durationSec: number, width: number, height: number): Buffer {
  const box = (type: string, payload: Buffer) => {
    const h = Buffer.alloc(8);
    h.writeUInt32BE(8 + payload.length, 0);
    h.write(type, 4, "latin1");
    return Buffer.concat([h, payload]);
  };
  const mvhd = Buffer.alloc(100);
  mvhd.writeUInt8(0, 0);
  mvhd.writeUInt32BE(1000, 12); // timescale
  mvhd.writeUInt32BE(Math.round(durationSec * 1000), 16);
  const tkhd = Buffer.alloc(84);
  tkhd.writeUInt32BE(width * 65536, 76);
  tkhd.writeUInt32BE(height * 65536, 80);
  const ftyp = box("ftyp", Buffer.from("isom\0\0\0\0isommp42", "latin1"));
  const moov = box("moov", Buffer.concat([box("mvhd", mvhd), box("trak", box("tkhd", tkhd))]));
  const mdat = box("mdat", Buffer.alloc(1024));
  return Buffer.concat([ftyp, mdat, moov]);
}

export async function makeVideo(durationSec = 15, width = 1080, height = 1920): Promise<MediaItem> {
  const buf = buildMinimalMp4(durationSec, width, height);
  const file = new File([new Uint8Array(buf)], "video.mp4", { type: "video/mp4" });
  const stored = await storeUpload(file);
  return insertMedia(stored, file.name, null);
}
