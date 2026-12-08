import path from "node:path";

/**
 * Configuração central lida de variáveis de ambiente.
 * Credenciais (tokens, segredos) existem SOMENTE aqui, no servidor.
 * Nunca importe este módulo em componentes "use client".
 */

function str(name: string, fallback = ""): string {
  const v = process.env[name];
  return v === undefined || v === "" ? fallback : v;
}

function int(name: string, fallback: number): number {
  const v = process.env[name];
  if (v === undefined || v === "") return fallback;
  const n = Number.parseInt(v, 10);
  return Number.isFinite(n) ? n : fallback;
}

function bool(name: string, fallback: boolean): boolean {
  const v = process.env[name];
  if (v === undefined || v === "") return fallback;
  return ["1", "true", "yes", "on"].includes(v.toLowerCase());
}

const root = process.cwd();

export const config = {
  get databasePath() {
    return path.resolve(/*turbopackIgnore: true*/ root, str("DATABASE_PATH", "./data/app.db"));
  },
  get uploadDir() {
    return path.resolve(/*turbopackIgnore: true*/ root, str("UPLOAD_DIR", "./data/uploads"));
  },
  /** URL pública (HTTPS) pela qual a Meta consegue baixar as mídias. */
  get publicBaseUrl() {
    return str("PUBLIC_BASE_URL", "http://localhost:3000").replace(/\/+$/, "");
  },
  get sessionSecret() {
    return str("SESSION_SECRET");
  },
  get sessionMaxAgeHours() {
    return int("SESSION_MAX_AGE_HOURS", 12);
  },
  get defaultTimezone() {
    return str("APP_TIMEZONE", "America/Sao_Paulo");
  },

  instagram: {
    get userId() {
      return str("IG_USER_ID");
    },
    get accessToken() {
      return str("IG_ACCESS_TOKEN");
    },
    /** https://graph.facebook.com (Login do Facebook) ou https://graph.instagram.com (Login do Instagram). */
    get apiBaseUrl() {
      return str("IG_API_BASE_URL", "https://graph.facebook.com").replace(/\/+$/, "");
    },
    get apiVersion() {
      return str("IG_API_VERSION", "v23.0");
    },
    /** Opcional: habilita appsecret_proof nas chamadas (recomendado pela Meta). */
    get appSecret() {
      return str("META_APP_SECRET");
    },
    get configured() {
      return Boolean(str("IG_USER_ID") && str("IG_ACCESS_TOKEN"));
    },
  },

  ai: {
    get configured() {
      return Boolean(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN);
    },
    get model() {
      return str("AI_MODEL", "claude-opus-5-5");
    },
  },

  worker: {
    get cron() {
      return str("WORKER_CRON", "* * * * *");
    },
    get maxAttempts() {
      return Math.max(1, int("MAX_PUBLISH_ATTEMPTS", 3));
    },
    get retryBaseDelayMinutes() {
      return Math.max(1, int("RETRY_BASE_DELAY_MINUTES", 5));
    },
    get dedupWindowHours() {
      return Math.max(0, int("DEDUP_WINDOW_HOURS", 24));
    },
    get staleLockMinutes() {
      return Math.max(5, int("STALE_LOCK_MINUTES", 20));
    },
    get containerPollIntervalMs() {
      return Math.max(100, int("CONTAINER_POLL_INTERVAL_MS", 5000));
    },
    get containerPollTimeoutMs() {
      return Math.max(1000, int("CONTAINER_POLL_TIMEOUT_MS", 10 * 60 * 1000));
    },
    /** Simula a publicação sem chamar a API (útil para homologação). */
    get dryRun() {
      return bool("PUBLISH_DRY_RUN", false);
    },
    get maxPostsPerTick() {
      return Math.max(1, int("MAX_POSTS_PER_TICK", 5));
    },
  },

  get maxUploadMb() {
    return Math.max(1, int("MAX_UPLOAD_MB", 300));
  },
  get cookieSecure() {
    return bool("COOKIE_SECURE", process.env.NODE_ENV === "production");
  },
};

export function assertSessionSecret(): string {
  const s = config.sessionSecret;
  if (!s || s.length < 32) {
    throw new Error("SESSION_SECRET ausente ou curto demais (mínimo 32 caracteres). Veja .env.example.");
  }
  return s;
}
