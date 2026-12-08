import { STATUS_LABELS, TYPE_LABELS, type PostStatus, type PostType } from "@/lib/types";
import { IconAlert, IconCheckCircle, IconClock, IconImage, IconLayers, IconSend, IconText, IconVideo, IconX } from "./icons";

// Status sempre com ícone + rótulo (nunca só cor).
const STYLE: Record<PostStatus, { dot: string; bg: string; Icon: typeof IconClock }> = {
  draft: { dot: "text-slate-400", bg: "bg-slate-100", Icon: IconText },
  pending_approval: { dot: "text-warning", bg: "bg-amber-50", Icon: IconClock },
  scheduled: { dot: "text-accent", bg: "bg-accent-soft", Icon: IconClock },
  publishing: { dot: "text-accent", bg: "bg-accent-soft", Icon: IconSend },
  published: { dot: "text-good", bg: "bg-green-50", Icon: IconCheckCircle },
  failed: { dot: "text-critical", bg: "bg-red-50", Icon: IconAlert },
  rejected: { dot: "text-serious", bg: "bg-orange-50", Icon: IconX },
};

export function StatusBadge({ status, size = "md" }: { status: PostStatus; size?: "sm" | "md" }) {
  const s = STYLE[status];
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full ${s.bg} ${size === "sm" ? "px-2 py-0.5 text-[11px]" : "px-2.5 py-1 text-xs"} font-medium text-slate-800`}
    >
      <s.Icon width={size === "sm" ? 12 : 14} height={size === "sm" ? 12 : 14} className={s.dot} strokeWidth={2.2} />
      {STATUS_LABELS[status]}
    </span>
  );
}

export function TypeBadge({ type }: { type: PostType }) {
  const Icon = type === "reel" ? IconVideo : type === "carousel" ? IconLayers : IconImage;
  return (
    <span className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-1.5 py-0.5 text-[11px] font-medium text-slate-600">
      <Icon width={12} height={12} />
      {TYPE_LABELS[type]}
    </span>
  );
}

export const STATUS_BAR: Record<PostStatus, string> = {
  draft: "border-l-slate-300",
  pending_approval: "border-l-warning",
  scheduled: "border-l-accent",
  publishing: "border-l-accent",
  published: "border-l-good",
  failed: "border-l-critical",
  rejected: "border-l-serious",
};
