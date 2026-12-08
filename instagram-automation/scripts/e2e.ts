/**
 * Teste ponta a ponta dos fluxos principais, com processos reais:
 *   servidor Next.js (next start) + worker (tsx) + simulador da Graph API.
 * Pré-requisito: `npm run build`. Execução: `npm run test:e2e`.
 */
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import sharp from "sharp";
import { startMockGraphServer } from "./mock-graph-server";
import { buildMinimalMp4 } from "../tests/helpers";

const WEB_PORT = 3199;
const BASE = `http://127.0.0.1:${WEB_PORT}`;
const IG_USER = "17841400000000099";
const TOKEN = "e2e-token";
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "iga-e2e-"));

const env: NodeJS.ProcessEnv = {
  ...process.env,
  NODE_ENV: "production",
  DATABASE_PATH: path.join(dir, "app.db"),
  UPLOAD_DIR: path.join(dir, "uploads"),
  PUBLIC_BASE_URL: BASE,
  SESSION_SECRET: "e2e-".repeat(12),
  COOKIE_SECURE: "false",
  IG_USER_ID: IG_USER,
  IG_ACCESS_TOKEN: TOKEN,
  IG_API_VERSION: "v23.0",
  CONTAINER_POLL_INTERVAL_MS: "200",
  PUBLISH_DRY_RUN: "false",
  ANTHROPIC_API_KEY: "",
  ANTHROPIC_AUTH_TOKEN: "",
};

let passed = 0;
function check(cond: unknown, msg: string) {
  if (!cond) throw new Error(`FALHOU: ${msg}`);
  passed++;
  console.log(`  ✓ ${msg}`);
}

let cookie = "";
async function http(method: string, url: string, body?: unknown, extra: RequestInit = {}) {
  const headers: Record<string, string> = { Origin: BASE, ...(cookie ? { Cookie: cookie } : {}) };
  let payload: BodyInit | undefined;
  if (body instanceof FormData) payload = body;
  else if (body !== undefined) {
    headers["Content-Type"] = "application/json";
    payload = JSON.stringify(body);
  }
  const res = await fetch(BASE + url, { method, headers: { ...headers, ...(extra.headers as Record<string, string>) }, body: payload, redirect: "manual" });
  const setCookie = res.headers.get("set-cookie");
  if (setCookie) cookie = setCookie.split(";")[0];
  const text = await res.text();
  let json: any = null;
  try {
    json = JSON.parse(text);
  } catch {
    /* não é JSON */
  }
  return { status: res.status, json, headers: res.headers, text };
}

/** Executa o worker real (um ciclo). Assíncrono: o simulador roda neste mesmo processo. */
function runWorkerOnce(mockUrl: string): Promise<any> {
  return new Promise((resolve, reject) => {
    const child = spawn("npx", ["tsx", "src/worker/index.ts", "--once"], { env: { ...env, IG_API_BASE_URL: mockUrl } });
    let out = "";
    let err = "";
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (err += d));
    child.on("close", (code) => {
      if (code !== 0) return reject(new Error(`worker falhou: ${err}`));
      resolve(JSON.parse(out.slice(out.indexOf("{\n"))));
    });
  });
}

async function waitFor(url: string, ms = 30_000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    try {
      await fetch(url, { redirect: "manual" });
      return;
    } catch {
      await new Promise((r) => setTimeout(r, 300));
    }
  }
  throw new Error(`Servidor não respondeu: ${url}`);
}

async function main() {
  const busy = await fetch(`${BASE}/login`).then(() => true, () => false);
  if (busy) throw new Error(`A porta ${WEB_PORT} já está em uso; encerre o processo antes de rodar o e2e.`);
  const mock = await startMockGraphServer(0, { token: TOKEN, igUserId: IG_USER, verifyMediaUrls: true, videoProcessingChecks: 2 });
  env.IG_API_BASE_URL = mock.url;

  // Usuário administrador via script oficial.
  const cu = spawnSync("npx", ["tsx", "scripts/create-user.ts", "--email", "admin@empresa.com", "--name", "Admin"], {
    env: { ...env, ADMIN_PASSWORD: "senha-forte-123" },
    encoding: "utf8",
  });
  if (cu.status !== 0) throw new Error(cu.stderr);

  const web: ChildProcess = spawn("npx", ["next", "start", "-p", String(WEB_PORT), "-H", "127.0.0.1"], {
    env,
    stdio: ["ignore", "pipe", "pipe"],
    detached: true, // grupo de processos próprio, para encerrar o servidor do Next junto com o npx
  });
  let webLog = "";
  web.stdout?.on("data", (d) => (webLog += d));
  web.stderr?.on("data", (d) => (webLog += d));

  try {
    await waitFor(`${BASE}/login`);

    console.log("Autenticação e segurança");
    let r = await http("GET", "/api/dashboard");
    check(r.status === 401, "API exige autenticação (401 sem sessão)");
    r = await http("GET", "/calendar");
    check(r.status === 307 && r.headers.get("location")?.includes("/login"), "Páginas redirecionam para /login sem sessão");
    r = await http("POST", "/api/auth/login", { email: "admin@empresa.com", password: "errada" });
    check(r.status === 401, "Senha incorreta é rejeitada");
    r = await http("POST", "/api/auth/login", { email: "admin@empresa.com", password: "senha-forte-123" });
    check(r.status === 200 && cookie.startsWith("iga_session="), "Login cria cookie de sessão httpOnly");
    r = await http("POST", "/api/captions", { title: "x", body: "y" }, { headers: { Origin: "https://site-malicioso.com" } });
    check(r.status === 403, "Requisições de outra origem são bloqueadas (CSRF)");
    r = await http("GET", "/api/settings");
    check(!JSON.stringify(r.json).includes(TOKEN), "Token do Instagram nunca é enviado ao navegador");
    r = await http("GET", "/");
    check(r.status === 200 && r.text.includes("Insta Scheduler"), "Dashboard renderiza com sessão");

    console.log("Biblioteca de mídias");
    const png = await sharp({ create: { width: 1080, height: 1350, channels: 3, background: "#3366cc" } }).png().toBuffer();
    const sq1 = await sharp({ create: { width: 1080, height: 1080, channels: 3, background: "#cc6633" } }).jpeg().toBuffer();
    const sq2 = await sharp({ create: { width: 1080, height: 1080, channels: 3, background: "#33cc66" } }).jpeg().toBuffer();
    const form = new FormData();
    form.append("files", new Blob([new Uint8Array(png)], { type: "image/png" }), "produto.png");
    form.append("files", new Blob([new Uint8Array(sq1)], { type: "image/jpeg" }), "a.jpg");
    form.append("files", new Blob([new Uint8Array(sq2)], { type: "image/jpeg" }), "b.jpg");
    form.append("files", new Blob([new Uint8Array(buildMinimalMp4(20, 1080, 1920))], { type: "video/mp4" }), "reel.mp4");
    form.append("files", new Blob([new Uint8Array(Buffer.from("texto"))], { type: "text/plain" }), "nota.txt");
    r = await http("POST", "/api/media", form);
    check(r.status === 200 && r.json.media.length === 4, "Upload de 3 imagens e 1 vídeo");
    check(r.json.errors.length === 1, "Arquivo de tipo não suportado é recusado");
    const [img, a, b, vid] = r.json.media;
    check(img.mime_type === "image/jpeg", "PNG convertido para JPEG");
    check(vid.duration_sec === 20, "Duração do vídeo lida dos metadados");
    const pub = await fetch(`${BASE}/media/${img.file_name}`);
    check(pub.status === 200 && pub.headers.get("content-type") === "image/jpeg", "Mídia acessível publicamente na URL usada pela Meta");
    const ranged = await fetch(`${BASE}/media/${vid.file_name}`, { headers: { Range: "bytes=0-99" } });
    check(ranged.status === 206, "Vídeos suportam requisições Range");
    check((await fetch(`${BASE}/media/..%2F..%2Fapp.db`)).status === 404, "Path traversal bloqueado");

    console.log("Configurações");
    r = await http("PUT", "/api/settings", { require_approval: true, slots: [{ weekday: 1, time: "10:00" }, { weekday: 3, time: "15:30" }] });
    check(r.status === 200 && r.json.settings.require_approval && r.json.slots.length === 2, "Aprovação obrigatória e horários salvos");
    r = await http("GET", "/api/slots/next");
    check(typeof r.json.next === "string", "Próximo horário livre calculado");

    console.log("Fluxo: imagem com aprovação + worker");
    const past = new Date(Date.now() - 60_000).toISOString();
    r = await http("POST", "/api/posts", { type: "image", title: "Lançamento", caption: "Nova coleção! #moda #verao", media_ids: [img.id], scheduled_at: past });
    check(r.status === 200 && r.json.post.status === "draft", "Rascunho criado");
    const p1 = r.json.post.id;
    r = await http("POST", `/api/posts/${p1}/actions`, { action: "submit" });
    check(r.json.post.status === "pending_approval", "Enviado para aprovação");
    let w = await runWorkerOnce(mock.url);
    check(w.processed.length === 0, "Worker não publica sem aprovação");
    r = await http("POST", `/api/posts/${p1}/actions`, { action: "approve" });
    check(r.json.post.status === "scheduled", "Aprovado e agendado");
    w = await runWorkerOnce(mock.url);
    if (w.processed[0]?.outcome !== "success") console.error(JSON.stringify(w, null, 2));
    check(w.processed[0]?.outcome === "success", "Worker publicou via Graph API");
    r = await http("GET", `/api/posts/${p1}`);
    check(r.json.post.status === "published" && r.json.post.ig_permalink, "Status publicado com permalink");
    check(mock.state.fetchedUrls.some((u) => u.endsWith(img.file_name)), "Meta (simulada) baixou a mídia pela URL pública");
    w = await runWorkerOnce(mock.url);
    check(w.processed.length === 0 && mock.state.media.length === 1, "Nova execução do worker não duplica a publicação");

    console.log("Fluxo: carrossel publicado imediatamente");
    r = await http("POST", "/api/posts", { type: "carousel", caption: "Três cores", media_ids: [a.id, b.id, img.id], scheduled_at: new Date(Date.now() + 86400000).toISOString() });
    const p2 = r.json.post.id;
    await http("POST", `/api/posts/${p2}/actions`, { action: "submit" });
    r = await http("POST", `/api/posts/${p2}/actions`, { action: "publish_now" });
    check(r.status === 409, "Publicar agora exige aprovação quando obrigatória");
    await http("POST", `/api/posts/${p2}/actions`, { action: "approve" });
    r = await http("POST", `/api/posts/${p2}/actions`, { action: "publish_now" });
    check(r.json.result?.outcome === "success" && r.json.post.status === "published", "Carrossel publicado (publicar agora)");
    check([...mock.state.containers.values()].filter((c: any) => c.isCarouselItem).length === 3, "3 itens de carrossel criados");

    console.log("Fluxo: Reels com processamento de vídeo");
    r = await http("POST", "/api/posts", { type: "reel", caption: "Bastidores", media_ids: [vid.id], scheduled_at: past, share_to_feed: true });
    const p3 = r.json.post.id;
    await http("POST", `/api/posts/${p3}/actions`, { action: "submit" });
    await http("POST", `/api/posts/${p3}/actions`, { action: "approve" });
    w = await runWorkerOnce(mock.url);
    check(w.processed.find((x: any) => x.postId === p3)?.outcome === "success", "Reels publicado após processamento");

    console.log("Validação, duplicidade e falhas");
    r = await http("POST", "/api/posts", { type: "reel", caption: "x", media_ids: [img.id], scheduled_at: past });
    const bad = r.json.post.id;
    r = await http("POST", `/api/posts/${bad}/actions`, { action: "submit" });
    check(r.status === 422 && r.json.details?.length, "Conteúdo inválido não entra na fila");
    r = await http("POST", `/api/posts/${p1}/actions`, { action: "duplicate" });
    const dup = r.json.post.id;
    await http("PATCH", `/api/posts/${dup}`, { scheduled_at: past });
    await http("POST", `/api/posts/${dup}/actions`, { action: "submit" });
    await http("POST", `/api/posts/${dup}/actions`, { action: "approve" });
    w = await runWorkerOnce(mock.url);
    r = await http("GET", `/api/posts/${dup}`);
    check(r.json.post.status === "failed" && /idêntico/.test(r.json.post.last_error), "Conteúdo idêntico é bloqueado (anti-duplicação)");
    await fetch(`${mock.url}/__control`, { method: "POST", body: JSON.stringify({ failNextPublish: { count: 1, transient: true, code: 2 } }) });
    r = await http("POST", "/api/posts", { type: "image", caption: "Falha temporária", media_ids: [a.id], scheduled_at: past });
    const p4 = r.json.post.id;
    await http("POST", `/api/posts/${p4}/actions`, { action: "submit" });
    await http("POST", `/api/posts/${p4}/actions`, { action: "approve" });
    await runWorkerOnce(mock.url);
    r = await http("GET", `/api/posts/${p4}`);
    check(r.json.post.status === "scheduled" && r.json.post.next_retry_at && r.json.attempts[0].outcome === "error", "Erro temporário registrado e nova tentativa agendada");

    console.log("Painéis");
    r = await http("GET", "/api/dashboard");
    check(r.json.stats.counts.published === 3 && r.json.stats.counts.failed === 1, "Indicadores: 3 publicadas, 1 falha");
    r = await http("GET", "/api/posts?status=published&orderBy=published_at&direction=desc");
    check(r.json.posts.length === 3, "Histórico lista as publicações realizadas");
    r = await http("GET", "/api/attempts?outcome=error");
    check(r.json.attempts.length >= 2, "Log de tentativas com erros");
    r = await http("POST", "/api/ai/caption", { brief: "Promoção de verão" });
    check(r.status === 503, "IA opcional: responde 503 quando não configurada");
    r = await http("POST", "/api/captions", { title: "Promo", body: "Aproveite!", hashtags: "#promo" });
    check(r.status === 200, "Legenda salva no gerenciador");
    for (const page of ["/calendar", "/posts", "/approvals", "/media", "/captions", "/history", "/logs", "/settings", `/posts/${p1}`, "/posts/new"]) {
      r = await http("GET", page);
      if (r.status !== 200) throw new Error(`Página ${page} retornou ${r.status}`);
    }
    check(true, "Todas as páginas da interface respondem 200");
    r = await http("POST", "/api/auth/logout");
    cookie = "";
    check((await http("GET", "/api/dashboard")).status === 401, "Logout encerra a sessão");

    console.log(`\n${passed} verificações passaram.`);
  } catch (err) {
    console.error(err);
    console.error("--- log do servidor ---\n" + webLog.slice(-4000));
    process.exitCode = 1;
  } finally {
    try {
      process.kill(-web.pid!, "SIGTERM");
    } catch {
      web.kill("SIGTERM");
    }
    await mock.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

main();
