import { describe, expect, it } from "vitest";
import type { MediaItem } from "@/lib/types";
import { contentHash, validateCaption, validatePostContent } from "@/lib/validation";

const img = (w: number, h: number, extra: Partial<MediaItem> = {}): MediaItem => ({
  id: Math.random().toString(36),
  kind: "image",
  original_name: "a.jpg",
  file_name: "a.jpg",
  thumb_file_name: null,
  mime_type: "image/jpeg",
  size_bytes: 1000,
  width: w,
  height: h,
  duration_sec: null,
  checksum: "abc",
  alt_text: "",
  tags: "",
  created_at: "",
  url: "",
  thumb_url: "",
  ...extra,
});
const vid = (sec: number): MediaItem => ({ ...img(1080, 1920), kind: "video", mime_type: "video/mp4", duration_sec: sec });

describe("validação", () => {
  it("limita hashtags e tamanho da legenda", () => {
    const tags = Array.from({ length: 31 }, (_, i) => `#tag${i}`).join(" ");
    expect(validateCaption(tags).errors[0]).toMatch(/31 hashtags/);
    expect(validateCaption("a".repeat(2201)).errors[0]).toMatch(/2201 caracteres/);
    expect(validateCaption("Olá #mundo").errors).toHaveLength(0);
  });

  it("rejeita proporção de imagem fora de 4:5 a 1.91:1", () => {
    expect(validatePostContent("image", "x", [img(1080, 1350)]).errors).toHaveLength(0);
    expect(validatePostContent("image", "x", [img(1080, 1920)]).errors.join()).toMatch(/proporção/);
    expect(validatePostContent("image", "x", [img(1080, 1080, { mime_type: "image/png" })]).errors.join()).toMatch(/JPEG/);
  });

  it("valida carrossel e reels", () => {
    expect(validatePostContent("carousel", "x", [img(1080, 1080)]).errors.join()).toMatch(/entre 2 e 10/);
    expect(validatePostContent("carousel", "x", [img(1080, 1080), vid(30)]).errors).toHaveLength(0);
    expect(validatePostContent("carousel", "x", [img(1080, 1080), vid(90)]).errors.join()).toMatch(/máximo 60s/);
    expect(validatePostContent("reel", "x", [vid(2)]).errors.join()).toMatch(/menos de 3/);
    expect(validatePostContent("reel", "x", [img(1080, 1080)]).errors.join()).toMatch(/vídeo/);
  });

  it("hash de conteúdo ignora espaços e caixa", () => {
    const m = [img(1, 1)];
    expect(contentHash("image", "Olá  Mundo", m)).toBe(contentHash("image", "olá mundo ", m));
    expect(contentHash("image", "Olá", m)).not.toBe(contentHash("reel", "Olá", m));
  });
});
