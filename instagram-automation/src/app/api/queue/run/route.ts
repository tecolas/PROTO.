import { handler } from "@/lib/api";
import { logEvent } from "@/lib/logger";
import { runQueueTick } from "@/lib/queue";

/** Executa um ciclo da fila imediatamente (além do agendamento automático do worker). */
export const POST = handler(async (_req, { user }) => {
  logEvent("info", "queue", `Processamento manual da fila solicitado por ${user.email}.`);
  return { summary: await runQueueTick({}, { heartbeat: false }) };
});
