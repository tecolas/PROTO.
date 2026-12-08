import { handler } from "@/lib/api";
import { listAttempts } from "@/lib/posts";

export const GET = handler<{ id: string }>(async (_req, { params }) => ({
  attempts: listAttempts({ postId: Number(params.id), limit: 200 }),
}));
