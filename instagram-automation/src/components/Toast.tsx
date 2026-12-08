"use client";

import { createContext, useCallback, useContext, useState, type ReactNode } from "react";
import { IconAlert, IconCheckCircle, IconX } from "./icons";

type Toast = { id: number; kind: "success" | "error" | "info"; message: string };
const Ctx = createContext<(kind: Toast["kind"], message: string) => void>(() => {});

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const push = useCallback((kind: Toast["kind"], message: string) => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t, { id, kind, message }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), kind === "error" ? 9000 : 4000);
  }, []);
  return (
    <Ctx.Provider value={push}>
      {children}
      <div className="fixed bottom-4 right-4 z-[60] flex w-[min(420px,calc(100vw-2rem))] flex-col gap-2" role="status" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className="card flex items-start gap-3 p-3.5 shadow-lg">
            {t.kind === "error" ? (
              <IconAlert className="mt-0.5 shrink-0 text-critical" />
            ) : (
              <IconCheckCircle className={`mt-0.5 shrink-0 ${t.kind === "success" ? "text-good" : "text-accent"}`} />
            )}
            <p className="flex-1 whitespace-pre-line text-sm text-slate-800">{t.message}</p>
            <button className="text-slate-400 hover:text-slate-700" onClick={() => setToasts((x) => x.filter((y) => y.id !== t.id))} aria-label="Fechar">
              <IconX width={16} height={16} />
            </button>
          </div>
        ))}
      </div>
    </Ctx.Provider>
  );
}

export const useToast = () => useContext(Ctx);
