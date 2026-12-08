import type { Metadata } from "next";
import { Suspense } from "react";
import { countUsers } from "@/lib/auth";
import { LoginForm } from "./LoginForm";

export const metadata: Metadata = { title: "Entrar" };
export const dynamic = "force-dynamic";

export default function LoginPage() {
  const hasUsers = countUsers() > 0;
  return (
    <div className="grid min-h-screen place-items-center bg-slate-50 px-4">
      <div className="w-full max-w-sm">
        <div className="mb-6 flex items-center gap-3">
          <div className="grid h-10 w-10 place-items-center rounded-xl bg-gradient-to-br from-amber-400 via-pink-500 to-violet-600 text-white">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
              <rect x="3" y="3" width="18" height="18" rx="5" />
              <circle cx="12" cy="12" r="4" />
            </svg>
          </div>
          <div>
            <h1 className="text-lg font-semibold">Insta Scheduler</h1>
            <p className="text-sm text-slate-500">Acesse o painel administrativo</p>
          </div>
        </div>
        <div className="card card-pad">
          {hasUsers ? (
            <Suspense>
              <LoginForm />
            </Suspense>
          ) : (
            <div className="space-y-3 text-sm text-slate-700">
              <p className="font-medium">Nenhum usuário cadastrado.</p>
              <p>Crie o primeiro administrador no servidor:</p>
              <pre className="overflow-x-auto rounded-lg bg-slate-900 p-3 text-xs text-slate-100">npm run user:create</pre>
              <p className="text-slate-500">Depois, recarregue esta página.</p>
            </div>
          )}
        </div>
        <p className="mt-4 text-center text-xs text-slate-400">Publicação via Instagram Graph API oficial da Meta.</p>
      </div>
    </div>
  );
}
