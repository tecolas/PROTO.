import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { GraphClient } from "@/lib/instagram/graph";
import { publishPost, recoverStalePosts } from "@/lib/instagram/publisher";
import { approvePost, createPost, getPost, listAttempts, retryPost, submitPost, updatePost } from "@/lib/posts";
import { findDuePosts, runQueueTick } from "@/lib/queue";
import { updateSettings } from "@/lib/settings";
import { startMockGraphServer } from "../scripts/mock-graph-server";
import { makeImage, makeVideo, setupTestEnv } from "./helpers";

const IG_USER = "17841400000000001";
const TOKEN = "test-token";
let mock: Awaited<ReturnType<typeof startMockGraphServer>>;
let env: ReturnType<typeof setupTestEnv>;
let client: GraphClient;
const noSleep = async () => {};
const deps = () => ({ client, sleep: noSleep, dryRun: false });

beforeAll(async () => {
  mock = await startMockGraphServer(0, { token: TOKEN, igUserId: IG_USER, videoProcessingChecks: 2 });
});
afterAll(async () => mock.close());

beforeEach(() => {
  env = setupTestEnv();
  updateSettings({ require_approval: false, queue_paused: false });
  client = new GraphClient({ baseUrl: mock.url, version: "v23.0", accessToken: TOKEN, igUserId: IG_USER });
  mock.state.media.length = 0;
  mock.state.containers.clear();
  mock.state.failNextCreate.count = 0;
  mock.state.failNextPublish.count = 0;
});
afterEach(() => env.cleanup());

async function scheduledImagePost(caption = "Promoção de verão #loja") {
  const m = await makeImage();
  const p = createPost({ type: "image", caption, media_ids: [m.id], scheduled_at: new Date(Date.now() - 60_000).toISOString() }, null);
  submitPost(p.id, 1);
  return p.id;
}

describe("publicação via Graph API", () => {
  it("publica imagem e registra histórico", async () => {
    const id = await scheduledImagePost();
    const r = await publishPost(id, "worker", deps());
    expect(r.outcome).toBe("success");
    const p = getPost(id)!;
    expect(p.status).toBe("published");
    expect(p.ig_media_id).toBe(r.mediaId);
    expect(p.ig_permalink).toMatch(/instagram\.com\/p\//);
    expect(mock.state.media).toHaveLength(1);
    expect(mock.state.containers.values().next().value?.url).toMatch(/^https:\/\/exemplo\.test\/media\/.+\.jpg$/);
    expect(listAttempts({ postId: id })[0].outcome).toBe("success");
  });

  it("nunca publica duas vezes a mesma publicação", async () => {
    const id = await scheduledImagePost();
    const [a, b] = await Promise.all([publishPost(id, "worker", deps()), publishPost(id, "manual", deps())]);
    expect([a.outcome, b.outcome].sort()).toEqual(["skipped", "success"]);
    const again = await publishPost(id, "manual", deps());
    expect(again.outcome).toBe("skipped");
    expect(mock.state.media).toHaveLength(1);
  });

  it("publica Reels aguardando o processamento do vídeo", async () => {
    const v = await makeVideo(20);
    const p = createPost({ type: "reel", caption: "Bastidores", media_ids: [v.id], scheduled_at: new Date().toISOString() }, null);
    submitPost(p.id, 1);
    const r = await publishPost(p.id, "worker", deps());
    expect(r.outcome).toBe("success");
    const c = [...mock.state.containers.values()][0];
    expect(c.kind).toBe("REELS");
    expect(c.checks).toBeGreaterThan(2);
  });

  it("publica carrossel com imagens e vídeo", async () => {
    const items = [await makeImage(1080, 1080), await makeImage(1080, 1080), await makeVideo(10, 1080, 1080)];
    const p = createPost({ type: "carousel", caption: "Coleção nova", media_ids: items.map((i) => i.id), scheduled_at: new Date().toISOString() }, null);
    submitPost(p.id, 1);
    const r = await publishPost(p.id, "worker", deps());
    expect(r.outcome).toBe("success");
    const containers = [...mock.state.containers.values()];
    expect(containers.filter((c) => c.isCarouselItem)).toHaveLength(3);
    expect(containers.find((c) => c.kind === "CAROUSEL")?.children).toHaveLength(3);
  });

  it("repete após falha temporária reaproveitando o contêiner", async () => {
    const id = await scheduledImagePost();
    mock.state.failNextPublish = { count: 1, transient: true, code: 2 };
    const r1 = await publishPost(id, "worker", deps());
    expect(r1.outcome).toBe("error");
    let p = getPost(id)!;
    expect(p.status).toBe("scheduled");
    expect(p.next_retry_at).not.toBeNull();
    expect(findDuePosts()).not.toContain(id); // aguarda o backoff
    getDb().prepare("UPDATE posts SET next_retry_at = ? WHERE id = ?").run(new Date(Date.now() - 1000).toISOString(), id);
    const r2 = await publishPost(id, "worker", deps());
    expect(r2.outcome).toBe("success");
    p = getPost(id)!;
    expect(p.attempts).toBe(2);
    expect(mock.state.containers.size).toBe(1);
    expect(mock.state.media).toHaveLength(1);
    const attempts = listAttempts({ postId: id });
    expect(attempts.map((a) => a.outcome)).toEqual(["success", "error"]);
    expect(attempts[1].error_code).toBe("GRAPH_2");
  });

  it("marca como falha após o limite de tentativas", async () => {
    process.env.MAX_PUBLISH_ATTEMPTS = "2";
    const id = await scheduledImagePost();
    mock.state.failNextPublish = { count: 5, transient: true, code: 2 };
    await publishPost(id, "worker", deps());
    getDb().prepare("UPDATE posts SET next_retry_at = NULL WHERE id = ?").run(id);
    const r = await publishPost(id, "worker", deps());
    expect(r.outcome).toBe("error");
    expect(getPost(id)!.status).toBe("failed");
    // Reenvio manual volta para a fila
    retryPost(id);
    expect(getPost(id)!.status).toBe("scheduled");
  });

  it("não repete erros permanentes (parâmetro inválido / token)", async () => {
    const id = await scheduledImagePost();
    mock.state.failNextCreate = { count: 1, transient: false, code: 100 };
    const r = await publishPost(id, "worker", deps());
    expect(r.outcome).toBe("error");
    expect(getPost(id)!.status).toBe("failed");

    const id2 = await scheduledImagePost("Outra legenda");
    const bad = new GraphClient({ baseUrl: mock.url, version: "v23.0", accessToken: "errado", igUserId: IG_USER });
    const r2 = await publishPost(id2, "worker", { client: bad, sleep: noSleep, dryRun: false });
    expect(r2.message).toMatch(/token/);
    expect(getPost(id2)!.status).toBe("failed");
  });

  it("bloqueia conteúdo idêntico já publicado (deduplicação)", async () => {
    const id1 = await scheduledImagePost("Mesmo texto");
    await publishPost(id1, "worker", deps());
    const p1 = getPost(id1)!;
    const media = getDb().prepare("SELECT media_id FROM post_media WHERE post_id = ?").get(id1) as { media_id: string };
    const p2 = createPost({ type: "image", caption: "Mesmo texto", media_ids: [media.media_id], scheduled_at: new Date().toISOString() }, null);
    submitPost(p2.id, 1);
    const r = await publishPost(p2.id, "worker", deps());
    expect(p1.status).toBe("published");
    expect(r.outcome).toBe("error");
    expect(r.message).toMatch(/idêntico/);
    expect(mock.state.media).toHaveLength(1);
  });

  it("respeita a aprovação obrigatória", async () => {
    updateSettings({ require_approval: true });
    const user = createUser("aprovador@teste.com", "Aprovador", "senha-super-secreta");
    const m = await makeImage();
    const p = createPost({ type: "image", caption: "Aprovar", media_ids: [m.id], scheduled_at: new Date(Date.now() - 1000).toISOString() }, null);
    expect(submitPost(p.id, 1).status).toBe("pending_approval");
    expect(findDuePosts()).toHaveLength(0);
    approvePost(p.id, user.id);
    expect(findDuePosts()).toEqual([p.id]);
    // Editar a legenda depois de aprovado exige nova aprovação
    updatePost(p.id, { caption: "Aprovar (editado)" });
    expect(getPost(p.id)!.status).toBe("pending_approval");
    expect(findDuePosts()).toHaveLength(0);
  });

  it("recupera publicação travada que já havia sido publicada", async () => {
    const id = await scheduledImagePost();
    // Simula: contêiner criado e publicado, mas o processo caiu antes de gravar no banco.
    const cid = await client.createImageContainer({ imageUrl: "https://exemplo.test/x.jpg", caption: "Promoção de verão #loja" });
    await client.publishContainer(cid);
    getDb()
      .prepare("UPDATE posts SET status = 'publishing', ig_container_id = ?, locked_at = ? WHERE id = ?")
      .run(cid, new Date(Date.now() - 60 * 60_000).toISOString(), id);
    await recoverStalePosts(deps());
    const p = getPost(id)!;
    expect(p.status).toBe("published");
    expect(p.ig_media_id).toBe(mock.state.media[0].id);
    expect(mock.state.media).toHaveLength(1);
  });

  it("adia quando o limite de 24h da conta foi atingido", async () => {
    const limited = await startMockGraphServer(0, { token: TOKEN, igUserId: IG_USER, quotaTotal: 0 });
    try {
      const id = await scheduledImagePost();
      const c = new GraphClient({ baseUrl: limited.url, version: "v23.0", accessToken: TOKEN, igUserId: IG_USER });
      const r = await publishPost(id, "worker", { client: c, sleep: noSleep, dryRun: false });
      expect(r.outcome).toBe("deferred");
      const p = getPost(id)!;
      expect(p.status).toBe("scheduled");
      expect(p.attempts).toBe(0);
      expect(limited.state.containers.size).toBe(0);
    } finally {
      await limited.close();
    }
  });

  it("ciclo da fila publica apenas o que venceu", async () => {
    const due = await scheduledImagePost("Vencida");
    const m = await makeImage();
    const future = createPost({ type: "image", caption: "Futura", media_ids: [m.id], scheduled_at: new Date(Date.now() + 3600_000).toISOString() }, null);
    submitPost(future.id, 1);
    const s = await runQueueTick(deps());
    expect(s.processed.map((x) => x.postId)).toEqual([due]);
    expect(getPost(future.id)!.status).toBe("scheduled");
    updateSettings({ queue_paused: true });
    expect((await runQueueTick(deps())).skipped).toMatch(/pausada/);
  });
});
