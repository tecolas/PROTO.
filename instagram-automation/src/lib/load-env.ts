import { loadEnvConfig } from "@next/env";

/** Carrega .env/.env.local com as mesmas regras do Next.js (para worker e scripts). */
export function loadEnv() {
  const dev = process.env.NODE_ENV !== "production";
  loadEnvConfig(process.cwd(), dev, { info: () => {}, error: console.error });
}
