import fs from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { readVideoMeta } from "@/lib/mp4";
import { resolveMediaPath } from "@/lib/storage";
import { makeImage, makeVideo, setupTestEnv } from "./helpers";

let env: ReturnType<typeof setupTestEnv>;
beforeAll(() => (env = setupTestEnv()));
afterAll(() => env.cleanup());

describe("armazenamento de mídia", () => {
  it("converte PNG para JPEG e gera miniatura", async () => {
    const m = await makeImage(1200, 1000, "png");
    expect(m.mime_type).toBe("image/jpeg");
    expect(m.file_name.endsWith(".jpg")).toBe(true);
    expect([m.width, m.height]).toEqual([1200, 1000]);
    const file = resolveMediaPath(m.file_name)!;
    const head = fs.readFileSync(file).subarray(0, 2);
    expect([...head]).toEqual([0xff, 0xd8]);
    expect(fs.existsSync(path.join(process.env.UPLOAD_DIR!, "thumbs", m.thumb_file_name!))).toBe(true);
  });

  it("lê duração e dimensões de MP4", async () => {
    const v = await makeVideo(12.5, 720, 1280);
    expect(v.duration_sec).toBeCloseTo(12.5);
    expect([v.width, v.height]).toEqual([720, 1280]);
    const meta = await readVideoMeta(resolveMediaPath(v.file_name)!);
    expect(meta.durationSec).toBeCloseTo(12.5);
  });

  it("impede path traversal", () => {
    expect(resolveMediaPath("../../etc/passwd")).toBeNull();
    expect(resolveMediaPath("abc.jpg")).not.toBeNull();
  });
});
