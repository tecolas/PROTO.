import { describe, expect, it } from "vitest";
import { computeNextSlot } from "@/lib/slots";

const slots = [
  { weekday: 1, time: "09:00", enabled: 1 },
  { weekday: 1, time: "18:00", enabled: 1 },
  { weekday: 3, time: "12:30", enabled: 1 },
  { weekday: 5, time: "08:00", enabled: 0 },
];

describe("computeNextSlot", () => {
  it("retorna o próximo horário no fuso configurado", () => {
    // Segunda, 2026-12-07 10:00 em São Paulo (UTC-3) = 13:00Z
    const from = new Date("2026-12-07T13:00:00Z");
    const next = computeNextSlot(from, "America/Sao_Paulo", slots, new Set());
    expect(next?.toISOString()).toBe("2026-12-07T21:00:00.000Z"); // 18:00 local
  });

  it("pula horários ocupados e dias desabilitados", () => {
    const from = new Date("2026-12-07T13:00:00Z");
    const taken = new Set([new Date("2026-12-07T21:00:00Z").getTime()]);
    const next = computeNextSlot(from, "America/Sao_Paulo", slots, taken);
    expect(next?.toISOString()).toBe("2026-12-09T15:30:00.000Z"); // quarta 12:30 local
  });

  it("retorna null sem horários ativos", () => {
    expect(computeNextSlot(new Date(), "UTC", [{ weekday: 1, time: "09:00", enabled: 0 }], new Set())).toBeNull();
  });
});
