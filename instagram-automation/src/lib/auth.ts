import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import { assertSessionSecret, config } from "./config";
import { getDb, nowIso } from "./db";
import { hashPassword, verifyPassword } from "./password";
import { SESSION_COOKIE, signSession, verifySession } from "./session";

export interface User {
  id: number;
  email: string;
  name: string;
}

export class HttpError extends Error {
  constructor(public status: number, message: string, public details?: unknown) {
    super(message);
  }
}

export function createUser(email: string, name: string, password: string): User {
  if (password.length < 10) throw new Error("A senha deve ter pelo menos 10 caracteres.");
  const db = getDb();
  const info = db
    .prepare("INSERT INTO users (email, name, password_hash, created_at) VALUES (?, ?, ?, ?)")
    .run(email.trim(), name.trim(), hashPassword(password), nowIso());
  return { id: Number(info.lastInsertRowid), email: email.trim(), name: name.trim() };
}

export function setUserPassword(email: string, password: string) {
  if (password.length < 10) throw new Error("A senha deve ter pelo menos 10 caracteres.");
  const r = getDb().prepare("UPDATE users SET password_hash = ? WHERE email = ?").run(hashPassword(password), email.trim());
  if (r.changes === 0) throw new Error("Usuário não encontrado.");
}

export function countUsers(): number {
  return (getDb().prepare("SELECT COUNT(*) AS n FROM users").get() as { n: number }).n;
}

// Limitador simples de tentativas de login (por IP + e-mail), em memória.
const attempts = new Map<string, { count: number; resetAt: number }>();
const MAX_ATTEMPTS = 8;
const WINDOW_MS = 15 * 60 * 1000;

export function checkLoginRateLimit(key: string): boolean {
  const now = Date.now();
  const entry = attempts.get(key);
  if (!entry || entry.resetAt < now) return true;
  return entry.count < MAX_ATTEMPTS;
}

export function registerLoginFailure(key: string) {
  const now = Date.now();
  const entry = attempts.get(key);
  if (!entry || entry.resetAt < now) attempts.set(key, { count: 1, resetAt: now + WINDOW_MS });
  else entry.count++;
}

export function clearLoginFailures(key: string) {
  attempts.delete(key);
}

export function authenticate(email: string, password: string): User | null {
  const row = getDb()
    .prepare("SELECT id, email, name, password_hash FROM users WHERE email = ?")
    .get(email.trim()) as (User & { password_hash: string }) | undefined;
  // Executa a verificação mesmo sem usuário para não vazar tempo de resposta.
  const ok = verifyPassword(password, row?.password_hash ?? "scrypt$16384$8$1$AAAAAAAAAAAAAAAAAAAAAA==$AAAA");
  if (!row || !ok) return null;
  getDb().prepare("UPDATE users SET last_login_at = ? WHERE id = ?").run(nowIso(), row.id);
  return { id: row.id, email: row.email, name: row.name };
}

export async function issueSessionCookie(res: NextResponse, user: User) {
  const maxAge = config.sessionMaxAgeHours * 3600;
  const token = await signSession(
    { sub: String(user.id), email: user.email, name: user.name },
    assertSessionSecret(),
    maxAge,
  );
  res.cookies.set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: config.cookieSecure,
    sameSite: "lax",
    path: "/",
    maxAge,
  });
}

export function clearSessionCookie(res: NextResponse) {
  res.cookies.set(SESSION_COOKIE, "", { httpOnly: true, secure: config.cookieSecure, sameSite: "lax", path: "/", maxAge: 0 });
}

function userById(id: number): User | null {
  const row = getDb().prepare("SELECT id, email, name FROM users WHERE id = ?").get(id) as User | undefined;
  return row ?? null;
}

/** Proteção contra CSRF: requisições que alteram estado devem vir da mesma origem. */
function assertSameOrigin(req: NextRequest) {
  if (["GET", "HEAD", "OPTIONS"].includes(req.method)) return;
  const origin = req.headers.get("origin");
  const fetchSite = req.headers.get("sec-fetch-site");
  if (fetchSite && fetchSite !== "same-origin" && fetchSite !== "none") {
    throw new HttpError(403, "Requisição de origem cruzada bloqueada.");
  }
  if (origin) {
    const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
    let originHost = "";
    try {
      originHost = new URL(origin).host;
    } catch {
      /* origem inválida */
    }
    if (!host || originHost !== host) throw new HttpError(403, "Origem inválida.");
  }
}

/** Exige sessão válida em route handlers. Lança HttpError(401) caso contrário. */
export async function requireUser(req: NextRequest): Promise<User> {
  assertSameOrigin(req);
  const token = req.cookies.get(SESSION_COOKIE)?.value;
  const session = await verifySession(token, assertSessionSecret());
  const user = session ? userById(Number(session.sub)) : null;
  if (!user) throw new HttpError(401, "Não autenticado.");
  return user;
}

/** Para Server Components. */
export async function getCurrentUser(): Promise<User | null> {
  const store = await cookies();
  const session = await verifySession(store.get(SESSION_COOKIE)?.value, config.sessionSecret);
  return session ? userById(Number(session.sub)) : null;
}
