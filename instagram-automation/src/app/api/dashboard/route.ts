import { handler } from "@/lib/api";
import { config } from "@/lib/config";
import { getStats, listAttempts, listPosts } from "@/lib/posts";
import { workerStatus } from "@/lib/queue";
import { getSettings } from "@/lib/settings";

export const GET = handler(async () => {
  const settings = getSettings();
  return {
    stats: getStats(settings.timezone),
    upcoming: listPosts({ status: ["scheduled", "pending_approval", "publishing"], limit: 8, from: new Date(Date.now() - 86400000).toISOString() }),
    pendingApproval: listPosts({ status: ["pending_approval"], limit: 5 }),
    recentPublished: listPosts({ status: ["published"], orderBy: "published_at", direction: "desc", limit: 5 }),
    recentErrors: listAttempts({ outcome: "error", limit: 5 }),
    worker: workerStatus(),
    settings,
    instagramConfigured: config.instagram.configured,
    dryRun: config.worker.dryRun,
  };
});
