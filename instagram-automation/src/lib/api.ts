import { NextRequest, NextResponse } from "next/server";
import { ZodError } from "zod";
import { HttpError, requireUser, type User } from "./auth";
import { logEvent } from "./logger";
import { PostError } from "./posts";

type Ctx<P> = { params: Promise<P> };

/**
 * Envolve um route handler com autenticação, tratamento de erros e respostas JSON.
 */
export function handler<P = Record<string, string>>(
  fn: (req: NextRequest, ctx: { user: User; params: P }) => Promise<unknown>,
  opts: { auth?: boolean } = {},
) {
  return async (req: NextRequest, ctx: Ctx<P>) => {
    try {
      const user = opts.auth === false ? (null as unknown as User) : await requireUser(req);
      const params = (await ctx?.params) ?? ({} as P);
      const result = await fn(req, { user, params });
      if (result instanceof Response) return result;
      return NextResponse.json(result ?? { ok: true });
    } catch (err) {
      return errorResponse(err);
    }
  };
}

export function errorResponse(err: unknown) {
  if (err instanceof HttpError) {
    return NextResponse.json({ error: err.message, details: err.details }, { status: err.status });
  }
  if (err instanceof PostError) {
    return NextResponse.json({ error: err.message, details: err.details }, { status: err.status });
  }
  if (err instanceof ZodError) {
    return NextResponse.json(
      { error: "Dados inválidos.", details: err.issues.map((i) => `${i.path.join(".")}: ${i.message}`) },
      { status: 400 },
    );
  }
  const message = err instanceof Error ? err.message : String(err);
  logEvent("error", "api", message);
  return NextResponse.json({ error: "Erro interno do servidor." }, { status: 500 });
}

export async function readJson(req: NextRequest): Promise<unknown> {
  try {
    return await req.json();
  } catch {
    throw new HttpError(400, "JSON inválido.");
  }
}
