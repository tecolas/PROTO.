import { handler, readJson } from "@/lib/api";
import { createPost, listPosts } from "@/lib/posts";
import { PostBody } from "@/lib/schemas";
import type { PostStatus } from "@/lib/types";

const STATUSES = ["draft", "pending_approval", "scheduled", "publishing", "published", "failed", "rejected"];

export const GET = handler(async (req) => {
  const sp = req.nextUrl.searchParams;
  const status = (sp.get("status") ?? "")
    .split(",")
    .filter((s) => STATUSES.includes(s)) as PostStatus[];
  const type = sp.get("type");
  return {
    posts: listPosts({
      status,
      type: type === "image" || type === "carousel" || type === "reel" ? type : undefined,
      from: sp.get("from") ?? undefined,
      to: sp.get("to") ?? undefined,
      q: sp.get("q") ?? undefined,
      limit: Number(sp.get("limit") ?? 500),
      orderBy: (["scheduled_at", "published_at", "updated_at"] as const).find((o) => o === sp.get("orderBy")),
      direction: sp.get("direction") === "desc" ? "desc" : "asc",
    }),
  };
});

export const POST = handler(async (req, { user }) => {
  const body = PostBody.parse(await readJson(req));
  return { post: createPost(body, user.id) };
});
