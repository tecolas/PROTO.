"use client";

import { useRef, useState } from "react";
import type { MediaItem } from "@/lib/types";
import { IconUpload } from "./icons";
import { useToast } from "./Toast";

/** Área de upload com arrastar-e-soltar e barra de progresso. */
export function MediaUploader({ onUploaded, compact }: { onUploaded: (m: MediaItem[]) => void; compact?: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  const [drag, setDrag] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const toast = useToast();

  function upload(files: FileList | File[]) {
    const list = Array.from(files);
    if (!list.length) return;
    const form = new FormData();
    list.forEach((f) => form.append("files", f));
    const xhr = new XMLHttpRequest();
    xhr.open("POST", "/api/media");
    xhr.upload.onprogress = (e) => e.lengthComputable && setProgress(Math.round((e.loaded / e.total) * 100));
    xhr.onload = () => {
      setProgress(null);
      let data: { media?: MediaItem[]; errors?: { file: string; error: string }[]; error?: string } = {};
      try {
        data = JSON.parse(xhr.responseText);
      } catch {
        /* resposta inválida */
      }
      if (xhr.status >= 400) {
        toast("error", data.error ?? `Falha no upload (HTTP ${xhr.status}).`);
        return;
      }
      if (data.errors?.length) toast("error", data.errors.map((e) => `${e.file}: ${e.error}`).join("\n"));
      if (data.media?.length) {
        toast("success", `${data.media.length} arquivo(s) enviado(s).`);
        onUploaded(data.media);
      }
    };
    xhr.onerror = () => {
      setProgress(null);
      toast("error", "Falha de rede durante o upload.");
    };
    setProgress(0);
    xhr.send(form);
  }

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setDrag(true);
      }}
      onDragLeave={() => setDrag(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDrag(false);
        upload(e.dataTransfer.files);
      }}
      className={`rounded-xl border-2 border-dashed text-center transition ${drag ? "border-accent bg-accent-soft" : "border-slate-300 bg-white"} ${compact ? "p-4" : "p-8"}`}
    >
      <input
        ref={input}
        type="file"
        multiple
        accept="image/jpeg,image/png,image/webp,image/heic,image/heif,video/mp4,video/quicktime"
        className="hidden"
        onChange={(e) => {
          if (e.target.files) upload(e.target.files);
          e.target.value = "";
        }}
      />
      <IconUpload className="mx-auto text-slate-400" width={compact ? 20 : 28} height={compact ? 20 : 28} />
      <p className="mt-2 text-sm text-slate-700">
        Arraste arquivos aqui ou{" "}
        <button type="button" className="font-medium text-accent hover:underline" onClick={() => input.current?.click()}>
          selecione no computador
        </button>
      </p>
      <p className="mt-1 text-xs text-slate-500">Imagens (JPEG, PNG, WebP, HEIC — convertidas para JPEG) e vídeos MP4/MOV.</p>
      {progress !== null && (
        <div className="mx-auto mt-3 h-1.5 max-w-xs overflow-hidden rounded-full bg-slate-200" role="progressbar" aria-valuenow={progress}>
          <div className="h-full bg-accent transition-all" style={{ width: `${progress}%` }} />
        </div>
      )}
    </div>
  );
}
