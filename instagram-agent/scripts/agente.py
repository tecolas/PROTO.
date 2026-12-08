#!/usr/bin/env python3
"""Instagram Agent — ferramenta de apoio aos comandos /publique, /publicar-agora e /planejar-semana.

Cada publicação é um arquivo Markdown em instagram-agent/posts/<id>.md:
cabeçalho (front matter) com os metadados e, abaixo, a legenda exatamente como vai ao ar.

Uso:
  python3 instagram-agent/scripts/agente.py fotos
  python3 instagram-agent/scripts/agente.py preparar-foto produtos/foto.jpg
  python3 instagram-agent/scripts/agente.py listar [--status aprovado]
  python3 instagram-agent/scripts/agente.py validar <id>|--todos
  python3 instagram-agent/scripts/agente.py status <id> <novo-status> [--motivo "..."]
  python3 instagram-agent/scripts/agente.py payload <id> [--agora]
  python3 instagram-agent/scripts/agente.py enviado <id> --data ISO [--metricool-id X] [--planner-url U]
"""
from __future__ import annotations

import argparse
import json
import re
import struct
import subprocess
import sys
from datetime import datetime, timedelta
from pathlib import Path
from urllib.parse import quote
from zoneinfo import ZoneInfo

RAIZ = Path(__file__).resolve().parents[2]
AGENTE = RAIZ / "instagram-agent"
POSTS = AGENTE / "posts"
MIDIA = AGENTE / "midia"
CONFIG = json.loads((AGENTE / "config.json").read_text(encoding="utf-8"))
TZ = ZoneInfo(CONFIG["fuso_horario"])

EXT_IMAGEM = {".jpg", ".jpeg", ".png", ".webp", ".heic", ".heif"}
EXT_ACEITAS = {".jpg", ".jpeg", ".png"}  # o que o Instagram aceita por API
STATUS = ["aguardando_aprovacao", "aprovado", "agendado", "publicado", "reprovado"]
TRANSICOES = {
    "aguardando_aprovacao": {"aprovado", "reprovado"},
    "aprovado": {"aguardando_aprovacao", "reprovado"},
    "reprovado": {"aguardando_aprovacao"},
    "agendado": {"publicado"},
    "publicado": set(),
}
CAMPOS = [
    "id", "status", "tipo", "produto", "foto_original", "fotos", "data_agendada", "alt_text",
    "primeiro_comentario", "semana", "criado_em", "aprovado_em", "enviado_em",
    "metricool_id", "planner_url", "observacoes",
]
LIMITE_LEGENDA = 2200
LIMITE_HASHTAGS = 30
PROPORCAO_MIN, PROPORCAO_MAX = 0.8, 1.91  # 4:5 (retrato) até 1,91:1 (paisagem)


# ---------------------------------------------------------------- utilidades

def agora() -> datetime:
    return datetime.now(TZ).replace(microsecond=0)


def falhar(msg: str) -> None:
    print(f"ERRO: {msg}", file=sys.stderr)
    sys.exit(1)


def git(*args: str) -> str:
    r = subprocess.run(["git", *args], cwd=RAIZ, capture_output=True, text=True)
    if r.returncode != 0:
        raise RuntimeError(r.stderr.strip() or f"git {' '.join(args)} falhou")
    return r.stdout.strip()


def ler_data(valor: str | None) -> datetime | None:
    if not valor:
        return None
    d = datetime.fromisoformat(valor)
    return d if d.tzinfo else d.replace(tzinfo=TZ)


def dimensoes(caminho: Path) -> tuple[int, int] | None:
    """Largura e altura (respeitando a rotação EXIF quando o Pillow existe)."""
    try:
        from PIL import Image, ImageOps  # type: ignore

        with Image.open(caminho) as im:
            return ImageOps.exif_transpose(im).size
    except ImportError:
        pass
    except Exception:
        return None
    dados = caminho.read_bytes()
    if dados[:8] == b"\x89PNG\r\n\x1a\n":
        return struct.unpack(">II", dados[16:24])
    if dados[:2] == b"\xff\xd8":
        i = 2
        while i < len(dados) - 9:
            if dados[i] != 0xFF:
                i += 1
                continue
            marcador = dados[i + 1]
            if marcador in (0xC0, 0xC1, 0xC2):
                h, w = struct.unpack(">HH", dados[i + 5:i + 9])
                return w, h
            i += 2 + struct.unpack(">H", dados[i + 2:i + 4])[0]
    return None


# ------------------------------------------------------------------ posts

class Post:
    def __init__(self, caminho: Path):
        self.caminho = caminho
        texto = caminho.read_text(encoding="utf-8")
        m = re.match(r"^---\n(.*?)\n---\n?(.*)$", texto, re.S)
        if not m:
            falhar(f"{caminho.name}: cabeçalho '---' ausente")
        self.meta: dict[str, str] = {}
        for linha in m.group(1).splitlines():
            if ":" in linha:
                k, v = linha.split(":", 1)
                self.meta[k.strip()] = v.strip()
        self.legenda = m.group(2).strip("\n")

    @property
    def id(self) -> str:
        return self.meta.get("id") or self.caminho.stem

    @property
    def status(self) -> str:
        return self.meta.get("status", "")

    @property
    def fotos(self) -> list[str]:
        return [f.strip() for f in self.meta.get("fotos", "").split(",") if f.strip()]

    def salvar(self) -> None:
        chaves = CAMPOS + [k for k in self.meta if k not in CAMPOS]
        linhas = [f"{k}: {self.meta.get(k, '')}".rstrip() for k in chaves]
        self.caminho.write_text("---\n" + "\n".join(linhas) + "\n---\n" + self.legenda + "\n", encoding="utf-8")


def todos_posts() -> list[Post]:
    return sorted((Post(p) for p in POSTS.glob("*.md")), key=lambda p: (p.meta.get("data_agendada") or "9999", p.id))


def achar_post(ident: str) -> Post:
    exato = POSTS / f"{ident}.md"
    if exato.exists():
        return Post(exato)
    candidatos = [p for p in POSTS.glob("*.md") if ident in p.stem]
    if len(candidatos) == 1:
        return Post(candidatos[0])
    falhar(f"post '{ident}' não encontrado" if not candidatos else
           f"'{ident}' é ambíguo: {', '.join(c.stem for c in candidatos)}")
    raise SystemExit


def hashtags(texto: str) -> list[str]:
    return re.findall(r"(?<!\w)#[\wÀ-ÿ]+", texto)


# ---------------------------------------------------------------- comandos

def cmd_fotos(_: argparse.Namespace) -> None:
    pasta = RAIZ / CONFIG["pasta_produtos"]
    usadas: dict[str, list[str]] = {}
    for p in todos_posts():
        for f in p.fotos:
            usadas.setdefault(f, []).append(f"{p.id} ({p.status})")
        for origem in p.meta.get("foto_original", "").split(","):
            if origem.strip():
                usadas.setdefault(origem.strip(), []).append(f"{p.id} ({p.status})")
    fotos = sorted(f for f in pasta.rglob("*") if f.suffix.lower() in EXT_IMAGEM)
    if not fotos:
        print(f"Nenhuma foto em {CONFIG['pasta_produtos']}/. Coloque as fotos dos produtos lá.")
        return
    livres = 0
    for f in fotos:
        rel = f.relative_to(RAIZ).as_posix()
        dim = dimensoes(f)
        info = f"{dim[0]}x{dim[1]}" if dim else "?"
        uso = usadas.get(rel)
        if not uso:
            livres += 1
        print(f"{'LIVRE ' if not uso else 'USADA '} {rel}  [{info}]" + (f"  -> {', '.join(uso)}" if uso else ""))
    print(f"\n{livres} livre(s) de {len(fotos)}.")


def cmd_preparar_foto(a: argparse.Namespace) -> None:
    """Converte para JPEG, corrige rotação, recorta para a proporção aceita e limita a 1440 px."""
    try:
        from PIL import Image, ImageOps  # type: ignore
    except ImportError:
        falhar("Pillow não está instalado (pip install Pillow)")
    origem = (RAIZ / a.foto).resolve()
    if not origem.exists():
        falhar(f"{a.foto} não existe")
    with Image.open(origem) as im:
        im = ImageOps.exif_transpose(im).convert("RGB")
        w, h = im.size
        alvo = {"4:5": 0.8, "1:1": 1.0, "1.91:1": 1.91}.get(a.formato)
        if alvo is None:
            r = w / h
            alvo = min(max(r, PROPORCAO_MIN), PROPORCAO_MAX)
        if abs(w / h - alvo) > 0.005:
            if w / h > alvo:  # larga demais: corta laterais
                nw = round(h * alvo)
                x = (w - nw) // 2
                im = im.crop((x, 0, x + nw, h))
            else:  # alta demais: corta topo e base
                nh = round(w / alvo)
                y = (h - nh) // 2
                im = im.crop((0, y, w, y + nh))
        if im.width > 1440:
            im = im.resize((1440, round(im.height * 1440 / im.width)), Image.LANCZOS)
        MIDIA.mkdir(exist_ok=True)
        destino = MIDIA / (re.sub(r"[^\w.-]+", "-", origem.stem.lower()).strip("-") + ".jpg")
        im.save(destino, "JPEG", quality=90, optimize=True, progressive=True)
    print(destino.relative_to(RAIZ).as_posix())
    print(f"{im.width}x{im.height}")


def cmd_listar(a: argparse.Namespace) -> None:
    posts = [p for p in todos_posts() if not a.status or p.status == a.status]
    if not posts:
        print("Nenhuma publicação" + (f" com status '{a.status}'." if a.status else "."))
        return
    for p in posts:
        primeira = p.legenda.splitlines()[0] if p.legenda else ""
        quando = p.meta.get("data_agendada") or "sem data (publicar quando liberar)"
        print(f"[{p.status}] {p.id}\n    quando: {quando}\n    fotos:  {', '.join(p.fotos)}\n    gancho: {primeira[:90]}")


def problemas(p: Post) -> tuple[list[str], list[str]]:
    erros: list[str] = []
    avisos: list[str] = []
    if p.status not in STATUS:
        erros.append(f"status inválido '{p.status}' (use: {', '.join(STATUS)})")
    if p.meta.get("tipo", "POST") not in {"POST", "STORY"}:
        erros.append("tipo deve ser POST ou STORY (fotos)")
    if not p.fotos:
        erros.append("nenhuma foto em 'fotos'")
    if len(p.fotos) > 10:
        erros.append("carrossel aceita no máximo 10 fotos")
    proporcoes = set()
    for f in p.fotos:
        caminho = RAIZ / f
        if not caminho.exists():
            erros.append(f"foto não encontrada: {f}")
            continue
        if caminho.suffix.lower() not in EXT_ACEITAS:
            erros.append(f"{f}: formato {caminho.suffix} não aceito pelo Instagram; rode preparar-foto")
        dim = dimensoes(caminho)
        if dim:
            r = dim[0] / dim[1]
            proporcoes.add(round(r, 2))
            if not PROPORCAO_MIN - 0.01 <= r <= PROPORCAO_MAX + 0.01 and p.meta.get("tipo") != "STORY":
                erros.append(f"{f}: proporção {dim[0]}x{dim[1]} fora de 4:5 a 1,91:1; rode preparar-foto")
            if dim[0] < 600:
                avisos.append(f"{f}: só {dim[0]} px de largura, pode ficar borrada (ideal 1080)")
        if caminho.stat().st_size > 8 * 1024 * 1024:
            erros.append(f"{f}: maior que 8 MB; rode preparar-foto")
    if len(proporcoes) > 1:
        avisos.append("fotos do carrossel com proporções diferentes: o Instagram recorta todas pela primeira")
    if p.meta.get("tipo", "POST") == "POST":
        if not p.legenda.strip():
            erros.append("legenda vazia")
        if len(p.legenda) > LIMITE_LEGENDA:
            erros.append(f"legenda com {len(p.legenda)} caracteres (máx. {LIMITE_LEGENDA})")
        tags = hashtags(p.legenda) + hashtags(p.meta.get("primeiro_comentario", ""))
        if len(tags) > LIMITE_HASHTAGS:
            erros.append(f"{len(tags)} hashtags (máx. {LIMITE_HASHTAGS})")
        elif len(tags) > CONFIG["max_hashtags"]:
            avisos.append(f"{len(tags)} hashtags; o guia da marca pede até {CONFIG['max_hashtags']}")
        gancho = p.legenda.splitlines()[0] if p.legenda else ""
        if len(gancho) > 125:
            avisos.append(f"primeira linha com {len(gancho)} caracteres: vai ser cortada antes do 'mais'")
    if not p.meta.get("alt_text"):
        avisos.append("sem alt_text (descrição para acessibilidade)")
    data = p.meta.get("data_agendada")
    if data:
        try:
            d = ler_data(data)
            if d and d < agora() and p.status in {"aguardando_aprovacao", "aprovado"}:
                avisos.append(f"data_agendada {data} já passou: /publicar-agora vai publicar em seguida")
        except ValueError:
            erros.append(f"data_agendada inválida '{data}' (use AAAA-MM-DDTHH:MM)")
    return erros, avisos


def cmd_validar(a: argparse.Namespace) -> None:
    posts = todos_posts() if a.todos else [achar_post(a.id)]
    total = 0
    for p in posts:
        erros, avisos = problemas(p)
        total += len(erros)
        situacao = "OK" if not erros else "COM ERROS"
        print(f"{p.id}: {situacao} — {len(p.legenda)} caracteres, {len(hashtags(p.legenda))} hashtags")
        for e in erros:
            print(f"  ERRO  {e}")
        for w in avisos:
            print(f"  AVISO {w}")
    sys.exit(1 if total else 0)


def cmd_status(a: argparse.Namespace) -> None:
    p = achar_post(a.id)
    if a.novo not in STATUS:
        falhar(f"status '{a.novo}' inválido (use: {', '.join(STATUS)})")
    if a.novo != p.status and a.novo not in TRANSICOES.get(p.status, set()):
        dica = " (agendado/publicado só via o comando 'enviado', depois do Metricool aceitar)" if a.novo in {"agendado", "publicado"} else ""
        falhar(f"não dá para ir de '{p.status}' para '{a.novo}'{dica}")
    if a.novo == "aprovado":
        erros, _ = problemas(p)
        if erros:
            falhar("corrija antes de aprovar:\n  " + "\n  ".join(erros))
        p.meta["aprovado_em"] = agora().isoformat()
    if a.novo == "aguardando_aprovacao":
        p.meta["aprovado_em"] = ""
    if a.motivo:
        p.meta["observacoes"] = a.motivo.replace("\n", " ")
    p.meta["status"] = a.novo
    p.salvar()
    print(f"{p.id}: {a.novo}")


def url_publica(arquivo: str) -> str:
    """URL raw do GitHub fixada no commit que contém a versão atual da foto."""
    if git("status", "--porcelain", "--", arquivo):
        raise RuntimeError(f"{arquivo} tem alterações sem commit")
    sha = git("log", "-1", "--format=%H", "--", arquivo)
    if not sha:
        raise RuntimeError(f"{arquivo} ainda não foi commitado")
    if not git("branch", "-r", "--contains", sha):
        raise RuntimeError(f"{arquivo} foi commitado mas ainda não foi enviado (git push)")
    return f"https://raw.githubusercontent.com/{CONFIG['github_repo']}/{sha}/{quote(arquivo)}"


def cmd_payload(a: argparse.Namespace) -> None:
    p = achar_post(a.id)
    if p.status != "aprovado":
        falhar(f"{p.id} está '{p.status}'; só posts aprovados podem ser publicados")
    erros, _ = problemas(p)
    if erros:
        falhar("post com erros:\n  " + "\n  ".join(erros))
    try:
        midia = [url_publica(f) for f in p.fotos]
    except RuntimeError as e:
        falhar(str(e))
    minimo = agora() + timedelta(minutes=CONFIG["minutos_para_publicar_agora"])
    data = ler_data(p.meta.get("data_agendada"))
    quando = minimo if a.agora or not data or data < minimo else data
    tipo = p.meta.get("tipo") or "POST"
    info = {
        "autoPublish": True,
        "draft": False,
        "descendants": [],
        "firstCommentText": p.meta.get("primeiro_comentario", ""),
        "hasNotReadNotes": False,
        "media": midia,
        "mediaAltText": [p.meta.get("alt_text", "")] * len(midia) if p.meta.get("alt_text") else [],
        "providers": [{"network": "instagram"}],
        "publicationDate": {"dateTime": quando.strftime("%Y-%m-%dT%H:%M:%S"), "timezone": CONFIG["fuso_horario"]},
        "shortener": False,
        "smartLinkData": {"ids": []},
        "text": "" if tipo == "STORY" else p.legenda,
        "instagramData": {"type": tipo, "isAiGenerated": bool(CONFIG.get("conteudo_gerado_por_ia"))},
    }
    print(json.dumps({
        "blogId": CONFIG["metricool_blog_id"],
        "date": quando.isoformat(),
        "info": info,
    }, ensure_ascii=False, indent=2))


def cmd_enviado(a: argparse.Namespace) -> None:
    p = achar_post(a.id)
    if p.status != "aprovado":
        falhar(f"{p.id} está '{p.status}', esperado 'aprovado'")
    data = ler_data(a.data)
    p.meta["data_agendada"] = data.strftime("%Y-%m-%dT%H:%M")
    p.meta["enviado_em"] = agora().isoformat()
    p.meta["metricool_id"] = a.metricool_id or ""
    p.meta["planner_url"] = a.planner_url or ""
    p.meta["status"] = "publicado" if data <= agora() + timedelta(minutes=15) else "agendado"
    p.salvar()
    print(f"{p.id}: {p.meta['status']} ({p.meta['data_agendada']})")


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    sub.add_parser("fotos", help="lista as fotos de produtos e se já foram usadas")
    s = sub.add_parser("preparar-foto", help="gera uma versão JPEG pronta para o Instagram")
    s.add_argument("foto")
    s.add_argument("--formato", choices=["4:5", "1:1", "1.91:1", "auto"], default="auto")
    s = sub.add_parser("listar")
    s.add_argument("--status", choices=STATUS)
    s = sub.add_parser("validar")
    g = s.add_mutually_exclusive_group(required=True)
    g.add_argument("id", nargs="?")
    g.add_argument("--todos", action="store_true")
    s = sub.add_parser("status")
    s.add_argument("id")
    s.add_argument("novo")
    s.add_argument("--motivo")
    s = sub.add_parser("payload", help="monta o JSON para o Metricool")
    s.add_argument("id")
    s.add_argument("--agora", action="store_true", help="ignora data_agendada e publica em alguns minutos")
    s = sub.add_parser("enviado", help="registra que o Metricool aceitou o post")
    s.add_argument("id")
    s.add_argument("--data", required=True)
    s.add_argument("--metricool-id")
    s.add_argument("--planner-url")
    a = ap.parse_args()
    {
        "fotos": cmd_fotos, "preparar-foto": cmd_preparar_foto, "listar": cmd_listar,
        "validar": cmd_validar, "status": cmd_status, "payload": cmd_payload, "enviado": cmd_enviado,
    }[a.cmd](a)


if __name__ == "__main__":
    main()
