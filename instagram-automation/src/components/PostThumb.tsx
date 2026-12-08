/* eslint-disable @next/next/no-img-element */
import type { MediaItem } from "@/lib/types";
import { IconImage, IconLayers, IconVideo } from "./icons";

export function MediaThumb({ media, className = "h-12 w-12" }: { media?: MediaItem; className?: string }) {
  if (!media) {
    return (
      <div className={`${className} grid shrink-0 place-items-center rounded-lg bg-slate-100 text-slate-400`}>
        <IconImage width={18} height={18} />
      </div>
    );
  }
  return (
    <div className={`${className} relative shrink-0 overflow-hidden rounded-lg bg-slate-100`}>
      {media.kind === "image" ? (
        <img src={media.thumb_url} alt={media.alt_text || media.original_name} className="h-full w-full object-cover" loading="lazy" />
      ) : (
        <video src={`${media.url}#t=0.5`} className="h-full w-full object-cover" preload="metadata" muted playsInline />
      )}
      {media.kind === "video" && (
        <span className="absolute bottom-0.5 right-0.5 rounded bg-black/60 p-0.5 text-white">
          <IconVideo width={10} height={10} />
        </span>
      )}
    </div>
  );
}

export function PostThumb({ media, className }: { media: MediaItem[]; className?: string }) {
  return (
    <div className="relative">
      <MediaThumb media={media[0]} className={className} />
      {media.length > 1 && (
        <span className="absolute right-0.5 top-0.5 rounded bg-black/60 p-0.5 text-white">
          <IconLayers width={10} height={10} />
        </span>
      )}
    </div>
  );
}
