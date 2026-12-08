"use client";

import { useState } from "react";

/**
 * Barras simples (uma série): publicações por dia. Marcas finas com topo arredondado
 * ancorado na linha de base, grade discreta, tooltip por barra e tabela acessível.
 */
export function PublishedChart({ data }: { data: { day: string; count: number }[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(1, ...data.map((d) => d.count));
  const ticks = max <= 4 ? Array.from({ length: max + 1 }, (_, i) => i) : [0, Math.round(max / 2), max];
  const W = 560, H = 180, padL = 28, padB = 24, padT = 10;
  const innerW = W - padL - 8, innerH = H - padB - padT;
  const slot = innerW / data.length;
  const barW = Math.min(22, slot - 6);
  const y = (v: number) => padT + innerH - (v / max) * innerH;
  const label = (day: string) => day.slice(8, 10) + "/" + day.slice(5, 7);

  return (
    <div className="relative">
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label="Publicações por dia nos últimos 14 dias">
        {ticks.map((t) => (
          <g key={t}>
            <line x1={padL} x2={W - 8} y1={y(t)} y2={y(t)} stroke="#e2e8f0" strokeWidth={1} />
            <text x={padL - 6} y={y(t) + 3.5} textAnchor="end" fontSize="10" fill="#64748b">{t}</text>
          </g>
        ))}
        {data.map((d, i) => {
          const x = padL + i * slot + (slot - barW) / 2;
          const h = Math.max(0, innerH - (y(d.count) - padT));
          const r = Math.min(4, h / 2);
          const top = y(d.count);
          const base = padT + innerH;
          const path = h > 0
            ? `M${x},${base} V${top + r} Q${x},${top} ${x + r},${top} H${x + barW - r} Q${x + barW},${top} ${x + barW},${top + r} V${base} Z`
            : "";
          return (
            <g key={d.day} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}>
              <rect x={padL + i * slot} y={padT} width={slot} height={innerH} fill={hover === i ? "#f1f5f9" : "transparent"} />
              {path && <path d={path} fill={hover === i ? "#1b64be" : "#2370cd"} />}
              {(i % 2 === 1 || data.length <= 7) && (
                <text x={padL + i * slot + slot / 2} y={H - 8} textAnchor="middle" fontSize="10" fill="#64748b">{label(d.day)}</text>
              )}
            </g>
          );
        })}
      </svg>
      {hover !== null && (
        <div
          className="pointer-events-none absolute -translate-x-1/2 rounded-md bg-slate-900 px-2 py-1 text-xs text-white shadow"
          style={{ left: `${((padL + hover * slot + slot / 2) / W) * 100}%`, top: 0 }}
        >
          {label(data[hover].day)}: <strong>{data[hover].count}</strong> publicada(s)
        </div>
      )}
      <table className="sr-only">
        <caption>Publicações por dia</caption>
        <tbody>
          {data.map((d) => (
            <tr key={d.day}><th>{d.day}</th><td>{d.count}</td></tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
