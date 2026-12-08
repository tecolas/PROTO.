// Tipos compartilhados entre servidor e cliente (sem segredos).

export type PostType = "image" | "carousel" | "reel";
export type PostStatus =
  | "draft"
  | "pending_approval"
  | "scheduled"
  | "publishing"
  | "published"
  | "failed"
  | "rejected";

export type MediaKind = "image" | "video";

export interface MediaItem {
  id: string;
  kind: MediaKind;
  original_name: string;
  file_name: string;
  thumb_file_name: string | null;
  mime_type: string;
  size_bytes: number;
  width: number | null;
  height: number | null;
  duration_sec: number | null;
  checksum: string;
  alt_text: string;
  tags: string;
  created_at: string;
  url: string;
  thumb_url: string;
  usage_count?: number;
}

export interface Post {
  id: number;
  type: PostType;
  title: string;
  caption: string;
  status: PostStatus;
  scheduled_at: string | null;
  share_to_feed: number;
  approved_by: number | null;
  approved_at: string | null;
  rejection_reason: string | null;
  created_by: number | null;
  created_at: string;
  updated_at: string;
  published_at: string | null;
  ig_media_id: string | null;
  ig_permalink: string | null;
  ig_container_id: string | null;
  content_hash: string | null;
  attempts: number;
  next_retry_at: string | null;
  last_error: string | null;
  locked_at: string | null;
}

export interface PostWithMedia extends Post {
  media: MediaItem[];
}

export interface PublishAttempt {
  id: number;
  post_id: number;
  attempt_number: number;
  trigger: string;
  started_at: string;
  finished_at: string | null;
  outcome: "running" | "success" | "error" | "skipped" | "deferred";
  step: string | null;
  error_code: string | null;
  error_message: string | null;
  details: string | null;
  post_title?: string;
  post_type?: PostType;
}

export interface CaptionTemplate {
  id: number;
  title: string;
  body: string;
  hashtags: string;
  category: string;
  created_at: string;
  updated_at: string;
}

export interface TimeSlot {
  id: number;
  weekday: number; // 1 = segunda ... 7 = domingo (ISO)
  time: string; // HH:MM
  enabled: number;
}

export interface EventLogEntry {
  id: number;
  level: "info" | "warn" | "error";
  source: string;
  message: string;
  post_id: number | null;
  context: string | null;
  created_at: string;
}

export const STATUS_LABELS: Record<PostStatus, string> = {
  draft: "Rascunho",
  pending_approval: "Aguardando aprovação",
  scheduled: "Agendado",
  publishing: "Publicando",
  published: "Publicado",
  failed: "Falhou",
  rejected: "Rejeitado",
};

export const TYPE_LABELS: Record<PostType, string> = {
  image: "Imagem",
  carousel: "Carrossel",
  reel: "Reels",
};

export const WEEKDAY_LABELS = ["", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado", "Domingo"];
