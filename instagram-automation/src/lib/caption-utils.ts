// Funções puras (sem dependências de Node) usadas no servidor e no navegador.

export const CAPTION_MAX = 2200;
export const HASHTAG_MAX = 30;
export const MENTION_MAX = 20;

export function countHashtags(caption: string) {
  return (caption.match(/(^|\s)#[\p{L}\p{N}_]+/gu) ?? []).length;
}

export function countMentions(caption: string) {
  return (caption.match(/(^|\s)@[\w.]+/g) ?? []).length;
}

export function captionLength(caption: string) {
  return [...caption].length;
}

export function formatHashtags(tags: string[] | string) {
  const list = Array.isArray(tags) ? tags : tags.split(/[\s,]+/);
  return list
    .map((t) => t.trim().replace(/^#+/, ""))
    .filter(Boolean)
    .map((t) => `#${t}`)
    .join(" ");
}
