import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { errorResponse, readJson } from "@/lib/api";
import { authenticate, checkLoginRateLimit, clearLoginFailures, HttpError, issueSessionCookie, registerLoginFailure } from "@/lib/auth";
import { logEvent } from "@/lib/logger";

const Body = z.object({ email: z.string().email().max(255), password: z.string().min(1).max(500) });

export async function POST(req: NextRequest) {
  try {
    const { email, password } = Body.parse(await readJson(req));
    const ip = req.headers.get("x-forwarded-for")?.split(",")[0].trim() ?? "local";
    const key = `${ip}|${email.toLowerCase()}`;
    if (!checkLoginRateLimit(key)) throw new HttpError(429, "Muitas tentativas. Aguarde 15 minutos.");
    const user = authenticate(email, password);
    if (!user) {
      registerLoginFailure(key);
      logEvent("warn", "auth", `Falha de login para ${email} (${ip}).`);
      throw new HttpError(401, "E-mail ou senha inválidos.");
    }
    clearLoginFailures(key);
    const res = NextResponse.json({ user });
    await issueSessionCookie(res, user);
    logEvent("info", "auth", `Login de ${user.email}.`);
    return res;
  } catch (err) {
    return errorResponse(err);
  }
}
