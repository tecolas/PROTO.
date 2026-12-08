"use client";

import { useState } from "react";
import { api, ApiError } from "@/lib/client/api";
import type { PostType } from "@/lib/types";
import { IconSparkles } from "./icons";
import { Modal } from "./Modal";

interface Suggestion {
  caption: string;
  hashtags: string[];
  description: string;
}

const TONES = ["Profissional", "Descontraído", "Inspirador", "Divertido", "Luxuoso / sofisticado", "Urgente (promoção)", "Educativo"];

export function AiCaptionModal({
  open,
  onClose,
  postType,
  mediaIds,
  currentCaption,
  onUse,
}: {
  open: boolean;
  onClose: () => void;
  postType: PostType;
  mediaIds: string[];
  currentCaption: string;
  onUse: (s: Suggestion) => void;
}) {
  const [brief, setBrief] = useState("");
  const [tone, setTone] = useState(TONES[0]);
  const [audience, setAudience] = useState("");
  const [cta, setCta] = useState("");
  const [maxHashtags, setMaxHashtags] = useState(12);
  const [useImages, setUseImages] = useState(true);
  const [improve, setImprove] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);

  async function generate(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError("");
    try {
      const r = await api<{ suggestions: Suggestion[] }>("/api/ai/caption", {
        method: "POST",
        json: {
          brief,
          postType,
          tone,
          audience: audience || undefined,
          callToAction: cta || undefined,
          maxHashtags,
          mediaIds: useImages ? mediaIds : [],
          existingCaption: improve && currentCaption ? currentCaption : undefined,
          variations: 3,
        },
      });
      setSuggestions(r.suggestions);
    } catch (err) {
      setError(err instanceof ApiError && err.status === 503 ? `${err.message}\nA geração por IA é opcional; o restante do sistema funciona normalmente.` : (err as Error).message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <Modal open={open} onClose={onClose} title="Gerar legenda com IA" wide>
      <div className="grid grid-cols-1 gap-6 md:grid-cols-[1fr_1.2fr]">
        <form onSubmit={generate} className="space-y-3">
          <div>
            <label className="label" htmlFor="brief">Sobre o que é a publicação?</label>
            <textarea id="brief" required minLength={3} className="input min-h-28" value={brief} onChange={(e) => setBrief(e.target.value)}
              placeholder="Ex.: Lançamento da nova coleção de verão de camisas de linho, disponíveis no site e na loja física." />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label" htmlFor="tone">Tom de voz</label>
              <select id="tone" className="input" value={tone} onChange={(e) => setTone(e.target.value)}>
                {TONES.map((t) => <option key={t}>{t}</option>)}
              </select>
            </div>
            <div>
              <label className="label" htmlFor="nh">Hashtags</label>
              <input id="nh" type="number" min={0} max={30} className="input" value={maxHashtags} onChange={(e) => setMaxHashtags(Number(e.target.value))} />
            </div>
          </div>
          <div>
            <label className="label" htmlFor="aud">Público-alvo (opcional)</label>
            <input id="aud" className="input" value={audience} onChange={(e) => setAudience(e.target.value)} placeholder="Homens de 25 a 40 anos, classe A/B" />
          </div>
          <div>
            <label className="label" htmlFor="cta">Chamada para ação (opcional)</label>
            <input id="cta" className="input" value={cta} onChange={(e) => setCta(e.target.value)} placeholder="Compre pelo link da bio" />
          </div>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={useImages} onChange={(e) => setUseImages(e.target.checked)} /> Analisar as imagens selecionadas</label>
          {currentCaption && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={improve} onChange={(e) => setImprove(e.target.checked)} /> Melhorar a legenda atual</label>}
          {error && <p className="whitespace-pre-line rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
          <button className="btn-primary w-full" disabled={loading}>
            <IconSparkles width={16} height={16} /> {loading ? "Gerando..." : "Gerar sugestões"}
          </button>
        </form>
        <div className="space-y-3">
          {suggestions.length === 0 && !loading && (
            <p className="rounded-lg bg-slate-50 p-6 text-center text-sm text-slate-500">As sugestões aparecerão aqui. Revise sempre o texto antes de publicar.</p>
          )}
          {loading && <p className="rounded-lg bg-slate-50 p-6 text-center text-sm text-slate-500">A IA está escrevendo as opções...</p>}
          {suggestions.map((s, i) => (
            <div key={i} className="rounded-lg border border-slate-200 p-3">
              <p className="whitespace-pre-line text-sm">{s.caption}</p>
              <p className="mt-2 text-sm text-accent">{s.hashtags.map((h) => `#${h}`).join(" ")}</p>
              {s.description && <p className="mt-2 text-xs text-slate-500"><strong>Descrição:</strong> {s.description}</p>}
              <div className="mt-3 flex justify-end">
                <button className="btn-secondary btn-sm" onClick={() => { onUse(s); onClose(); }}>Usar esta opção</button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </Modal>
  );
}
