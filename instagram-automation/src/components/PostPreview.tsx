"use client";

/* eslint-disable @next/next/no-img-element */
import { useState } from "react";
import type { MediaItem, PostType } from "@/lib/types";
import { IconChevronLeft, IconChevronRight } from "./icons";

/** Pré-visualização aproximada de como a publicação aparece no feed. */
export function PostPreview({ type, media, caption }: { type: PostType; media: MediaItem[]; caption: string }) {
  const [i, setI] = useState(0);
  const idx = Math.min(i, Math.max(0, media.length - 1));
  const m = media[idx];
  const [expanded, setExpanded] = useState(false);
  const ratio = type === "reel" ? "aspect-[9/16]" : m?.width && m?.height ? "" : "aspect-square";
  const style = type !== "reel" && media[0]?.width && media[0]?.height
    ? { aspectRatio: `${Math.min(1.91, Math.max(0.8, media[0].width / media[0].height))}` }
    : undefined;

  return (
    <div className="mx-auto w-full max-w-sm overflow-hidden rounded-xl border border-slate-200 bg-white">
      <div className="flex items-center gap-2 px-3 py-2.5">
        <div className="h-7 w-7 rounded-full bg-gradient-to-br from-amber-400 via-pink-500 to-violet-600 p-[2px]"><div className="h-full w-full rounded-full bg-white" /></div>
        <p className="text-sm font-semibold">sua_conta</p>
        <span className="ml-auto text-xs text-slate-400">{type === "reel" ? "Reels" : type === "carousel" ? "Carrossel" : "Post"}</span>
      </div>
      <div className={`relative w-full bg-slate-100 ${ratio}`} style={style}>
        {m ? (
          m.kind === "image" ? (
            <img src={m.url} alt={m.alt_text} className="h-full w-full object-cover" />
          ) : (
            <video src={m.url} className="h-full w-full object-cover" controls muted playsInline />
          )
        ) : (
          <div className="grid h-full min-h-48 place-items-center text-sm text-slate-400">Sem mídia</div>
        )}
        {media.length > 1 && (
          <>
            {idx > 0 && <button type="button" onClick={() => setI(idx - 1)} className="absolute left-2 top-1/2 -translate-y-1/2 rounded-full bg-white/90 p-1 shadow" aria-label="Anterior"><IconChevronLeft width={16} height={16} /></button>}
            {idx < media.length - 1 && <button type="button" onClick={() => setI(idx + 1)} className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full bg-white/90 p-1 shadow" aria-label="Próxima"><IconChevronRight width={16} height={16} /></button>}
            <span className="absolute right-2 top-2 rounded-full bg-black/60 px-2 py-0.5 text-[11px] text-white">{idx + 1}/{media.length}</span>
          </>
        )}
      </div>
      {media.length > 1 && (
        <div className="flex justify-center gap-1 pt-2">
          {media.map((x, k) => <span key={x.id} className={`h-1.5 w-1.5 rounded-full ${k === idx ? "bg-accent" : "bg-slate-300"}`} />)}
        </div>
      )}
      <div className="px-3 py-3 text-sm">
        <p className={`whitespace-pre-line break-words ${expanded ? "" : "line-clamp-3"}`}>
          <span className="font-semibold">sua_conta</span> {renderCaption(caption)}
        </p>
        {caption.length > 120 && (
          <button type="button" className="mt-1 text-xs text-slate-500" onClick={() => setExpanded(!expanded)}>{expanded ? "menos" : "mais"}</button>
        )}
      </div>
    </div>
  );
}

function renderCaption(text: string) {
  return text.split(/(\s+)/).map((w, i) =>
    /^[#@][\p{L}\p{N}_.]+/u.test(w) ? <span key={i} className="text-[#00376b]">{w}</span> : w,
  );
}
