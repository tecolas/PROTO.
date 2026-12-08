import { loadEnv } from "../lib/load-env";
loadEnv();

import cron from "node-cron";
import { config } from "../lib/config";
import { getDb } from "../lib/db";
import { createGraphClientFromEnv } from "../lib/instagram/graph";
import { logEvent } from "../lib/logger";
import { runQueueTick } from "../lib/queue";

/**
 * Worker de publicação. Roda em um processo separado do servidor web:
 *   npm run worker          -> agendamento contínuo (node-cron)
 *   npm run worker:once     -> executa um único ciclo e encerra
 */

async function tick() {
  try {
    const s = await runQueueTick();
    if (s.skipped) return;
    if (s.processed.length || s.recovered) {
      logEvent("info", "worker", `Ciclo concluído: ${s.processed.length} processada(s), ${s.recovered} recuperada(s).`, {
        context: s.processed,
      });
    }
  } catch (err) {
    console.error("Erro no ciclo:", err);
  }
}

async function checkToken() {
  if (!config.instagram.configured || config.worker.dryRun) return;
  try {
    const acc = await createGraphClientFromEnv().getAccount();
    logEvent("info", "worker", `Conexão com o Instagram OK (@${acc.username ?? acc.id}).`);
  } catch (err) {
    logEvent("error", "worker", `Falha ao validar o token do Instagram: ${(err as Error).message}`);
  }
}

async function main() {
  getDb(); // aplica migrações
  if (!config.instagram.configured && !config.worker.dryRun) {
    logEvent("warn", "worker", "IG_USER_ID/IG_ACCESS_TOKEN não definidos: publicações vão falhar até a configuração ser feita.");
  }

  if (process.argv.includes("--once")) {
    const s = await runQueueTick();
    console.log(JSON.stringify(s, null, 2));
    return;
  }

  if (!cron.validate(config.worker.cron)) throw new Error(`WORKER_CRON inválido: ${config.worker.cron}`);
  logEvent("info", "worker", `Worker iniciado (cron "${config.worker.cron}"${config.worker.dryRun ? ", modo simulação" : ""}).`);
  await checkToken();
  await tick();

  const job = cron.schedule(config.worker.cron, tick, { noOverlap: true, name: "publish-queue" });
  const tokenJob = cron.schedule("0 */6 * * *", checkToken, { name: "token-check" });

  const shutdown = async (sig: string) => {
    console.log(`Recebido ${sig}, encerrando worker...`);
    await job.stop();
    await tokenJob.stop();
    getDb().close();
    process.exit(0);
  };
  process.on("SIGINT", () => void shutdown("SIGINT"));
  process.on("SIGTERM", () => void shutdown("SIGTERM"));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
