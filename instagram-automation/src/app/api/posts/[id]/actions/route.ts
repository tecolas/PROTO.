import { z } from "zod";
import { handler, readJson } from "@/lib/api";
import { HttpError } from "@/lib/auth";
import { publishPost } from "@/lib/instagram/publisher";
import { logEvent } from "@/lib/logger";
import {
  approvePost,
  duplicatePost,
  getPost,
  getPostWithMedia,
  PostError,
  rejectPost,
  retryPost,
  returnToDraft,
  submitPost,
  updatePost,
} from "@/lib/posts";
import { getSettings } from "@/lib/settings";
import { nextFreeSlot } from "@/lib/slots";

type P = { id: string };

const Body = z.object({
  action: z.enum(["submit", "approve", "reject", "draft", "retry", "duplicate", "publish_now", "auto_schedule"]),
  reason: z.string().max(1000).optional(),
});

export const POST = handler<P>(async (req, { params, user }) => {
  const id = Number(params.id);
  const { action, reason } = Body.parse(await readJson(req));
  try {
    switch (action) {
      case "submit":
        return { post: submitPost(id, user.id) };
      case "approve": {
        const post = approvePost(id, user.id);
        logEvent("info", "approval", `Publicação #${id} aprovada por ${user.email}.`, { postId: id });
        return { post };
      }
      case "reject": {
        const post = rejectPost(id, reason ?? "");
        logEvent("info", "approval", `Publicação #${id} rejeitada por ${user.email}: ${reason ?? ""}`, { postId: id });
        return { post };
      }
      case "draft":
        return { post: returnToDraft(id) };
      case "retry":
        return { post: retryPost(id) };
      case "duplicate":
        return { post: duplicatePost(id, user.id) };
      case "auto_schedule": {
        const slot = nextFreeSlot(getSettings().timezone, new Date(), id);
        if (!slot) throw new HttpError(409, "Nenhum horário livre encontrado. Configure os dias e horários em Configurações.");
        return { post: updatePost(id, { scheduled_at: slot.toISOString() }) };
      }
      case "publish_now": {
        const settings = getSettings();
        let post = getPost(id);
        if (!post) throw new HttpError(404, "Publicação não encontrada.");
        if (post.status === "draft" || post.status === "rejected") {
          if (!post.scheduled_at) updatePost(id, { scheduled_at: new Date().toISOString() });
          post = submitPost(id, user.id);
        }
        if (post.status === "pending_approval") {
          throw new HttpError(409, "Esta publicação precisa ser aprovada antes do envio.");
        }
        if (settings.require_approval && !post.approved_at) {
          throw new HttpError(409, "Esta publicação precisa ser aprovada antes do envio.");
        }
        logEvent("info", "publisher", `Publicação imediata #${id} solicitada por ${user.email}.`, { postId: id });
        const result = await publishPost(id, "manual");
        return { result, post: getPostWithMedia(id) };
      }
    }
  } catch (err) {
    if (err instanceof PostError) throw new HttpError(err.status, err.message, err.details);
    throw err;
  }
});
