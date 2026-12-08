import crypto from "node:crypto";
import { config } from "../config";

/**
 * Cliente da Instagram Graph API (API oficial da Meta) — somente endpoints públicos
 * e documentados de publicação de conteúdo. Nada de scraping ou APIs privadas.
 *
 * Docs: https://developers.facebook.com/docs/instagram-platform/content-publishing
 */

export interface GraphClientOptions {
  baseUrl: string;
  version: string;
  accessToken: string;
  igUserId: string;
  appSecret?: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}

export class GraphApiError extends Error {
  constructor(
    message: string,
    public readonly httpStatus: number,
    public readonly code?: number,
    public readonly subcode?: number,
    public readonly type?: string,
    public readonly isTransient?: boolean,
    public readonly fbtraceId?: string,
    public readonly userMessage?: string,
  ) {
    super(message);
    this.name = "GraphApiError";
  }

  /** Códigos que justificam nova tentativa mais tarde. */
  get retryable(): boolean {
    if (this.isTransient) return true;
    if (this.httpStatus === 0 || this.httpStatus >= 500) return true;
    // 1/2: erro temporário; 4/17/32/613: limites de taxa; 9007 + 2207027: mídia ainda não pronta;
    // 9 + 2207042: limite de 24h de publicações atingido.
    if ([1, 2, 4, 17, 32, 341, 613].includes(this.code ?? -1)) return true;
    if (this.code === 9007 && this.subcode === 2207027) return true;
    if (this.code === 9 && this.subcode === 2207042) return true;
    if (this.code === -2) return true;
    return false;
  }

  get isAuthError(): boolean {
    return this.code === 190 || this.code === 10 || this.code === 200 || (this.code ?? 0) >= 200 && (this.code ?? 0) <= 299;
  }

  toJSON() {
    return {
      message: this.message,
      httpStatus: this.httpStatus,
      code: this.code,
      subcode: this.subcode,
      type: this.type,
      isTransient: this.isTransient,
      fbtraceId: this.fbtraceId,
      userMessage: this.userMessage,
    };
  }
}

export type ContainerStatus = "EXPIRED" | "ERROR" | "FINISHED" | "IN_PROGRESS" | "PUBLISHED";

export interface PublishingLimit {
  quota_usage: number;
  quota_total: number;
}

export class GraphClient {
  private readonly fetchImpl: typeof fetch;

  constructor(private readonly opts: GraphClientOptions) {
    this.fetchImpl = opts.fetchImpl ?? fetch;
  }

  get igUserId() {
    return this.opts.igUserId;
  }

  private appSecretProof(): string | undefined {
    if (!this.opts.appSecret) return undefined;
    return crypto.createHmac("sha256", this.opts.appSecret).update(this.opts.accessToken).digest("hex");
  }

  async request<T = Record<string, unknown>>(
    method: "GET" | "POST",
    pathname: string,
    params: Record<string, string | number | boolean | undefined> = {},
  ): Promise<T> {
    const url = new URL(`${this.opts.baseUrl}/${this.opts.version}/${pathname.replace(/^\/+/, "")}`);
    const all: Record<string, string> = {};
    for (const [k, v] of Object.entries(params)) if (v !== undefined) all[k] = String(v);
    const proof = this.appSecretProof();
    if (proof) all.appsecret_proof = proof;

    const init: RequestInit = {
      method,
      // O token vai no cabeçalho, nunca na URL (evita vazamento em logs de proxy).
      headers: { Authorization: `Bearer ${this.opts.accessToken}` },
      signal: AbortSignal.timeout(this.opts.timeoutMs ?? 60_000),
    };
    if (method === "GET") {
      for (const [k, v] of Object.entries(all)) url.searchParams.set(k, v);
    } else {
      init.body = new URLSearchParams(all);
      (init.headers as Record<string, string>)["Content-Type"] = "application/x-www-form-urlencoded";
    }

    let res: Response;
    try {
      res = await this.fetchImpl(url, init);
    } catch (err) {
      throw new GraphApiError(`Falha de rede ao chamar a Graph API: ${(err as Error).message}`, 0, -2);
    }
    const text = await res.text();
    let body: Record<string, unknown> = {};
    try {
      body = text ? JSON.parse(text) : {};
    } catch {
      body = { raw: text.slice(0, 500) };
    }
    if (!res.ok || body.error) {
      const e = (body.error ?? {}) as Record<string, unknown>;
      throw new GraphApiError(
        String(e.message ?? `HTTP ${res.status}`),
        res.status,
        typeof e.code === "number" ? e.code : undefined,
        typeof e.error_subcode === "number" ? e.error_subcode : undefined,
        typeof e.type === "string" ? e.type : undefined,
        typeof e.is_transient === "boolean" ? e.is_transient : undefined,
        typeof e.fbtrace_id === "string" ? e.fbtrace_id : undefined,
        typeof e.error_user_msg === "string" ? e.error_user_msg : undefined,
      );
    }
    return body as T;
  }

  getAccount() {
    return this.request<{
      id: string;
      username?: string;
      name?: string;
      profile_picture_url?: string;
      followers_count?: number;
      media_count?: number;
    }>("GET", this.igUserId, { fields: "id,username,name,profile_picture_url,followers_count,media_count" });
  }

  async getPublishingLimit(): Promise<PublishingLimit | null> {
    const r = await this.request<{ data?: { quota_usage?: number; config?: { quota_total?: number } }[] }>(
      "GET",
      `${this.igUserId}/content_publishing_limit`,
      { fields: "config,quota_usage" },
    );
    const d = r.data?.[0];
    if (!d) return null;
    return { quota_usage: d.quota_usage ?? 0, quota_total: d.config?.quota_total ?? 100 };
  }

  async createImageContainer(p: { imageUrl: string; caption?: string; isCarouselItem?: boolean; altText?: string }) {
    const r = await this.request<{ id: string }>("POST", `${this.igUserId}/media`, {
      image_url: p.imageUrl,
      caption: p.isCarouselItem ? undefined : p.caption,
      is_carousel_item: p.isCarouselItem ? true : undefined,
      alt_text: p.altText || undefined,
    });
    return r.id;
  }

  async createReelContainer(p: { videoUrl: string; caption?: string; shareToFeed?: boolean }) {
    const r = await this.request<{ id: string }>("POST", `${this.igUserId}/media`, {
      media_type: "REELS",
      video_url: p.videoUrl,
      caption: p.caption,
      share_to_feed: p.shareToFeed ?? true,
    });
    return r.id;
  }

  async createCarouselVideoItem(p: { videoUrl: string }) {
    const r = await this.request<{ id: string }>("POST", `${this.igUserId}/media`, {
      media_type: "VIDEO",
      video_url: p.videoUrl,
      is_carousel_item: true,
    });
    return r.id;
  }

  async createCarouselContainer(p: { children: string[]; caption?: string }) {
    const r = await this.request<{ id: string }>("POST", `${this.igUserId}/media`, {
      media_type: "CAROUSEL",
      children: p.children.join(","),
      caption: p.caption,
    });
    return r.id;
  }

  getContainerStatus(containerId: string) {
    return this.request<{ id: string; status_code?: ContainerStatus; status?: string }>("GET", containerId, {
      fields: "status_code,status",
    });
  }

  async publishContainer(containerId: string) {
    const r = await this.request<{ id: string }>("POST", `${this.igUserId}/media_publish`, { creation_id: containerId });
    return r.id;
  }

  getMedia(mediaId: string) {
    return this.request<{ id: string; permalink?: string; timestamp?: string; media_type?: string }>("GET", mediaId, {
      fields: "id,permalink,timestamp,media_type",
    });
  }

  async listRecentMedia(limit = 10) {
    const r = await this.request<{ data?: { id: string; caption?: string; timestamp?: string; permalink?: string }[] }>(
      "GET",
      `${this.igUserId}/media`,
      { fields: "id,caption,timestamp,permalink", limit },
    );
    return r.data ?? [];
  }

  /** Aguarda o contêiner ficar pronto (vídeos são processados de forma assíncrona). */
  async waitForContainer(
    containerId: string,
    opts: { intervalMs: number; timeoutMs: number; sleep?: (ms: number) => Promise<void> },
  ): Promise<ContainerStatus> {
    const sleep = opts.sleep ?? ((ms: number) => new Promise((r) => setTimeout(r, ms)));
    const deadline = Date.now() + opts.timeoutMs;
    for (;;) {
      const s = await this.getContainerStatus(containerId);
      const code = s.status_code ?? "IN_PROGRESS";
      if (code === "FINISHED" || code === "PUBLISHED") return code;
      if (code === "ERROR" || code === "EXPIRED") {
        throw new GraphApiError(`Contêiner ${containerId} com status ${code}: ${s.status ?? "sem detalhes"}`, 400, 9007, undefined, "ContainerError", false);
      }
      if (Date.now() > deadline) {
        throw new GraphApiError(`Tempo esgotado aguardando processamento do contêiner ${containerId}.`, 0, -2, undefined, "Timeout", true);
      }
      await sleep(opts.intervalMs);
    }
  }
}

export function createGraphClientFromEnv(fetchImpl?: typeof fetch): GraphClient {
  const ig = config.instagram;
  if (!ig.configured) {
    throw new Error("Instagram não configurado: defina IG_USER_ID e IG_ACCESS_TOKEN no arquivo .env.");
  }
  return new GraphClient({
    baseUrl: ig.apiBaseUrl,
    version: ig.apiVersion,
    accessToken: ig.accessToken,
    igUserId: ig.userId,
    appSecret: ig.appSecret || undefined,
    fetchImpl,
  });
}
