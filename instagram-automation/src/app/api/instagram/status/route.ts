import { handler } from "@/lib/api";
import { config } from "@/lib/config";
import { createGraphClientFromEnv, GraphApiError } from "@/lib/instagram/graph";

/** Verifica a conexão com a conta (sem expor o token). */
export const GET = handler(async () => {
  if (!config.instagram.configured) {
    return { configured: false, ok: false, error: "Defina IG_USER_ID e IG_ACCESS_TOKEN no .env do servidor." };
  }
  try {
    const client = createGraphClientFromEnv();
    const [account, limit] = await Promise.all([client.getAccount(), client.getPublishingLimit().catch(() => null)]);
    return { configured: true, ok: true, account, limit };
  } catch (err) {
    const e = err as Error;
    return {
      configured: true,
      ok: false,
      error: e.message,
      code: err instanceof GraphApiError ? err.code : undefined,
    };
  }
});
