import { z } from "zod";

export const PostBody = z.object({
  type: z.enum(["image", "carousel", "reel"]),
  title: z.string().max(200).optional(),
  caption: z.string().max(5000),
  media_ids: z.array(z.string().max(64)).max(10),
  scheduled_at: z.string().max(64).nullable().optional(),
  share_to_feed: z.boolean().optional(),
});
