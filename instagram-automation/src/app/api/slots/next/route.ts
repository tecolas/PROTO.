import { handler } from "@/lib/api";
import { getSettings } from "@/lib/settings";
import { nextFreeSlot } from "@/lib/slots";

export const GET = handler(async (req) => {
  const exclude = Number(req.nextUrl.searchParams.get("exclude") ?? 0) || undefined;
  const slot = nextFreeSlot(getSettings().timezone, new Date(), exclude);
  return { next: slot ? slot.toISOString() : null };
});
