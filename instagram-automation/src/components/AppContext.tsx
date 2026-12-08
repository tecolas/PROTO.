"use client";

import { createContext, useContext, type ReactNode } from "react";

export interface AppCtx {
  timezone: string;
  user: { id: number; email: string; name: string };
  requireApproval: boolean;
}

const Ctx = createContext<AppCtx | null>(null);

export function AppProvider({ value, children }: { value: AppCtx; children: ReactNode }) {
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useApp(): AppCtx {
  const v = useContext(Ctx);
  if (!v) throw new Error("useApp fora do AppProvider");
  return v;
}
