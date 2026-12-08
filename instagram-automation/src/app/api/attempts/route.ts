import { handler } from "@/lib/api";
import { listAttempts } from "@/lib/posts";

export const GET = handler(async (req) => {
  const sp = req.nextUrl.searchParams;
  const outcome = sp.get("outcome") ?? undefined;
  return { attempts: listAttempts({ outcome, limit: Number(sp.get("limit") ?? 200) }) };
});
