import { loadEnv } from "../src/lib/load-env";
loadEnv();

import { startMockGraphServer } from "./mock-graph-server";

/**
 * Sobe um simulador local da Graph API para homologação:
 *   npm run mock:graph
 * e no .env: IG_API_BASE_URL=http://127.0.0.1:4010, IG_USER_ID=17841400000000000, IG_ACCESS_TOKEN=mock-token
 */
const port = Number(process.env.MOCK_GRAPH_PORT ?? 4010);
startMockGraphServer(port, {
  token: process.env.IG_ACCESS_TOKEN || "mock-token",
  igUserId: process.env.IG_USER_ID || "17841400000000000",
  verifyMediaUrls: process.env.MOCK_VERIFY_MEDIA !== "false",
}).then((s) => console.log(`Simulador da Graph API ouvindo em ${s.url}`));
