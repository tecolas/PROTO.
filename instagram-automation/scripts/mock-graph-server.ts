import http from "node:http";
import { AddressInfo } from "node:net";

/**
 * Servidor que simula os endpoints de publicação da Instagram Graph API.
 * Usado em testes automatizados e para homologação local sem tocar na conta real.
 * Aponte IG_API_BASE_URL para ele (ex.: http://localhost:4010).
 */

export interface MockOptions {
  token: string;
  igUserId: string;
  /** Se verdadeiro, baixa image_url/video_url como a Meta faria (valida a URL pública). */
  verifyMediaUrls?: boolean;
  /** Quantas consultas de status um vídeo fica em IN_PROGRESS. */
  videoProcessingChecks?: number;
  quotaTotal?: number;
}

interface Container {
  id: string;
  kind: "IMAGE" | "VIDEO" | "REELS" | "CAROUSEL";
  url?: string;
  caption?: string;
  children?: string[];
  isCarouselItem: boolean;
  checks: number;
  status: "IN_PROGRESS" | "FINISHED" | "PUBLISHED" | "ERROR";
}

export interface MockState {
  containers: Map<string, Container>;
  media: { id: string; containerId: string; caption: string; timestamp: string; permalink: string; media_type: string }[];
  failNextPublish: { count: number; transient: boolean; code: number; subcode?: number };
  failNextCreate: { count: number; transient: boolean; code: number; subcode?: number };
  requests: { method: string; path: string; params: Record<string, string> }[];
  fetchedUrls: string[];
}

export async function startMockGraphServer(port: number, opts: MockOptions) {
  let seq = 17_800_000_000_000;
  const state: MockState = {
    containers: new Map(),
    media: [],
    failNextPublish: { count: 0, transient: true, code: 2 },
    failNextCreate: { count: 0, transient: false, code: 100 },
    requests: [],
    fetchedUrls: [],
  };

  const send = (res: http.ServerResponse, status: number, body: unknown) => {
    res.writeHead(status, { "Content-Type": "application/json" });
    res.end(JSON.stringify(body));
  };
  const graphError = (res: http.ServerResponse, status: number, message: string, code: number, extra: Record<string, unknown> = {}) =>
    send(res, status, { error: { message, type: "OAuthException", code, fbtrace_id: "mockTrace", ...extra } });

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url ?? "/", "http://localhost");
    const chunks: Buffer[] = [];
    for await (const c of req) chunks.push(c as Buffer);
    const raw = Buffer.concat(chunks).toString();

    // Canal de controle para testes.
    if (url.pathname === "/__control" && req.method === "POST") {
      const body = JSON.parse(raw || "{}");
      if (body.failNextPublish) Object.assign(state.failNextPublish, body.failNextPublish);
      if (body.failNextCreate) Object.assign(state.failNextCreate, body.failNextCreate);
      return send(res, 200, { ok: true });
    }
    if (url.pathname === "/__state") {
      return send(res, 200, {
        containers: [...state.containers.values()],
        media: state.media,
        requests: state.requests.length,
        fetchedUrls: state.fetchedUrls,
      });
    }

    const params: Record<string, string> = Object.fromEntries(url.searchParams);
    if (req.method === "POST") Object.assign(params, Object.fromEntries(new URLSearchParams(raw)));
    state.requests.push({ method: req.method ?? "GET", path: url.pathname, params });

    const auth = req.headers.authorization ?? "";
    const token = auth.startsWith("Bearer ") ? auth.slice(7) : params.access_token;
    if (token !== opts.token) return graphError(res, 400, "Invalid OAuth access token - Cannot parse access token", 190);

    const parts = url.pathname.split("/").filter(Boolean); // [version, node, edge?]
    const [, node, edge] = parts;

    if (node === opts.igUserId && !edge && req.method === "GET") {
      return send(res, 200, { id: opts.igUserId, username: "conta_teste", name: "Conta de Teste", followers_count: 1234, media_count: state.media.length });
    }
    if (node === opts.igUserId && edge === "content_publishing_limit") {
      const since = Date.now() - 86_400_000;
      const used = state.media.filter((m) => new Date(m.timestamp).getTime() > since).length;
      return send(res, 200, { data: [{ quota_usage: used, config: { quota_total: opts.quotaTotal ?? 100, quota_duration: 86400 } }] });
    }
    if (node === opts.igUserId && edge === "media" && req.method === "GET") {
      return send(res, 200, { data: [...state.media].reverse().slice(0, Number(params.limit ?? 25)) });
    }
    if (node === opts.igUserId && edge === "media" && req.method === "POST") {
      if (state.failNextCreate.count > 0) {
        state.failNextCreate.count--;
        return graphError(res, 400, "Simulated container error", state.failNextCreate.code, { is_transient: state.failNextCreate.transient });
      }
      const mediaType = params.media_type ?? "IMAGE";
      const isItem = params.is_carousel_item === "true";
      let kind: Container["kind"];
      let mediaUrl: string | undefined;
      if (mediaType === "CAROUSEL") {
        const children = (params.children ?? "").split(",").filter(Boolean);
        if (children.length < 2 || children.length > 10) return graphError(res, 400, "Carousel needs 2-10 children", 100);
        for (const c of children) {
          const ch = state.containers.get(c);
          if (!ch || !ch.isCarouselItem || ch.status !== "FINISHED") return graphError(res, 400, `Invalid child ${c}`, 100);
        }
        const id = String(seq++);
        state.containers.set(id, { id, kind: "CAROUSEL", children, caption: params.caption, isCarouselItem: false, checks: 0, status: "FINISHED" });
        return send(res, 200, { id });
      } else if (mediaType === "REELS" || mediaType === "VIDEO") {
        if (!params.video_url) return graphError(res, 400, "video_url is required", 100);
        kind = mediaType;
        mediaUrl = params.video_url;
      } else {
        if (!params.image_url) return graphError(res, 400, "image_url is required", 100);
        kind = "IMAGE";
        mediaUrl = params.image_url;
      }
      if (opts.verifyMediaUrls && mediaUrl) {
        try {
          const r = await fetch(mediaUrl);
          const buf = Buffer.from(await r.arrayBuffer());
          state.fetchedUrls.push(mediaUrl);
          if (!r.ok) return graphError(res, 400, `Media download failed: HTTP ${r.status}`, 9004, { error_subcode: 2207052 });
          if (kind === "IMAGE" && !(buf[0] === 0xff && buf[1] === 0xd8)) {
            return graphError(res, 400, "Only JPEG images are supported", 9004, { error_subcode: 2207052 });
          }
        } catch (e) {
          return graphError(res, 400, `Media download failed: ${(e as Error).message}`, 9004, { error_subcode: 2207052 });
        }
      }
      const id = String(seq++);
      state.containers.set(id, {
        id,
        kind,
        url: mediaUrl,
        caption: params.caption,
        isCarouselItem: isItem,
        checks: 0,
        status: kind === "IMAGE" ? "FINISHED" : "IN_PROGRESS",
      });
      return send(res, 200, { id });
    }
    if (node === opts.igUserId && edge === "media_publish" && req.method === "POST") {
      const c = state.containers.get(params.creation_id ?? "");
      if (!c) return graphError(res, 400, "Invalid creation_id", 100);
      if (state.failNextPublish.count > 0) {
        state.failNextPublish.count--;
        return graphError(res, 500, "An unexpected error has occurred. Please retry your request later.", state.failNextPublish.code, {
          is_transient: state.failNextPublish.transient,
          error_subcode: state.failNextPublish.subcode,
        });
      }
      if (c.status === "PUBLISHED") return graphError(res, 400, "The media has already been published", 9007, { error_subcode: 2207008 });
      if (c.status !== "FINISHED") return graphError(res, 400, "Media ID is not available", 9007, { error_subcode: 2207027 });
      if (c.isCarouselItem) return graphError(res, 400, "Cannot publish a carousel item directly", 100);
      c.status = "PUBLISHED";
      const id = String(seq++);
      state.media.push({
        id,
        containerId: c.id,
        caption: c.caption ?? "",
        timestamp: new Date().toISOString(),
        permalink: `https://www.instagram.com/p/MOCK${id}/`,
        media_type: c.kind === "CAROUSEL" ? "CAROUSEL_ALBUM" : c.kind === "IMAGE" ? "IMAGE" : "VIDEO",
      });
      return send(res, 200, { id });
    }
    if (node && !edge && req.method === "GET") {
      const c = state.containers.get(node);
      if (c) {
        c.checks++;
        if (c.status === "IN_PROGRESS" && c.checks > (opts.videoProcessingChecks ?? 2)) c.status = "FINISHED";
        return send(res, 200, { id: c.id, status_code: c.status, status: c.status === "ERROR" ? "Error: media failed" : c.status });
      }
      const m = state.media.find((x) => x.id === node);
      if (m) return send(res, 200, { id: m.id, permalink: m.permalink, timestamp: m.timestamp, media_type: m.media_type });
    }
    return graphError(res, 404, `Unsupported request: ${req.method} ${url.pathname}`, 100);
  });

  await new Promise<void>((resolve) => server.listen(port, "127.0.0.1", resolve));
  const actualPort = (server.address() as AddressInfo).port;
  return {
    port: actualPort,
    url: `http://127.0.0.1:${actualPort}`,
    state,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}
