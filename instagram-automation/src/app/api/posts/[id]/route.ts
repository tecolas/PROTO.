import { handler, readJson } from "@/lib/api";
import { HttpError } from "@/lib/auth";
import { deletePost, getPostWithMedia, listAttempts, updatePost } from "@/lib/posts";
import { validatePostContent } from "@/lib/validation";
import { PostBody } from "@/lib/schemas";

type P = { id: string };

export const GET = handler<P>(async (_req, { params }) => {
  const post = getPostWithMedia(Number(params.id));
  if (!post) throw new HttpError(404, "Publicação não encontrada.");
  return {
    post,
    validation: validatePostContent(post.type, post.caption, post.media, { checkFiles: true }),
    attempts: listAttempts({ postId: post.id, limit: 50 }),
  };
});

export const PATCH = handler<P>(async (req, { params }) => {
  const body = PostBody.partial().parse(await readJson(req));
  const post = updatePost(Number(params.id), body);
  return { post, validation: validatePostContent(post.type, post.caption, post.media) };
});

export const DELETE = handler<P>(async (_req, { params }) => {
  deletePost(Number(params.id));
  return { ok: true };
});
