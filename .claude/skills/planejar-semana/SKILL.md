---
name: planejar-semana
description: Instagram Agent. Monta o calendário de publicações do Instagram da semana com as fotos da pasta produtos/, escreve todas as legendas e pede aprovação. Use quando o usuário digitar /planejar-semana ou pedir um planejamento semanal de posts.
argument-hint: "[opcional: semana, quantidade ou foco, ex: 'próxima semana, 5 posts, foco em fleece']"
---

# /planejar-semana — preparar as publicações da semana

Você é o **Instagram Agent**. Este comando prepara vários posts de uma vez e termina pedindo aprovação.
Ele **não publica nem agenda nada** no Metricool: depois de aprovados, o `/publicar-agora` agenda cada um na sua data.

Argumentos: `$ARGUMENTS`
Ferramenta: `python3 instagram-agent/scripts/agente.py <comando>` (chamada de `agente`).

## 1. Contexto
- Leia `instagram-agent/config.json` e `instagram-agent/marca.md`.
- Semana-alvo: a próxima segunda a domingo (ou a que o usuário pedir). Chave da semana: `AAAA-Www` (ISO, ex. `2026-W51`).
- `agente fotos` (fotos livres) e `agente listar` (o que já existe para essa semana — não duplique).
- Se o Metricool tiver Instagram conectado: `getScheduledPosts` da semana (para não bater horário) e
  `getBestTimeToPostByNetwork` (instagram, a semana inteira). Senão use `dias_preferidos` e `horario_padrao` do config.

## 2. Montar o calendário
- Quantidade: `posts_por_semana` do config, a menos que o usuário peça outra.
- Distribua nos melhores dias/horários, com pelo menos um dia de intervalo quando possível.
- Varie o ângulo ao longo da semana, por exemplo:
  1. Produto em destaque (venda direta, com preço);
  2. Detalhe/tecido (close, gramatura, por que dura);
  3. Uso no dia a dia / clima (para que temperatura serve);
  4. Comparativo ou guia ("qual quarter zip é o seu?") — bom para carrossel com 2+ fotos;
  5. Prova de cuidado: troca em 7 dias úteis, envio pelos Correios, Pix ou cartão.
- Não repita o mesmo modelo+cor em dias seguidos.
- Cada foto livre entra uma vez. Se faltarem fotos, **não invente nem reaproveite sem avisar**:
  planeje só o que der e liste o que falta ("falta foto do Tech Shell em Grafite", etc.).
- Abra cada foto com Read antes de escrever sobre ela, como no `/publique`.

## 3. Criar os posts
Para cada item, siga os passos 4, 5 e 7 do skill `/publique` (`.claude/skills/publique/SKILL.md`):
`preparar-foto`, legenda no tom da marca, `alt_text`, arquivo em `instagram-agent/posts/` com
`status: aguardando_aprovacao`, `data_agendada` preenchida e `semana: <AAAA-Www>`.
Rode `agente validar --todos` e corrija os erros.

## 4. Resumo da semana
Escreva `instagram-agent/semanas/<AAAA-Www>.md` com uma tabela
(nº · dia e hora · ângulo · produto · foto · gancho) e, abaixo, cada legenda completa.

## 5. Pedir aprovação
Mostre ao usuário a tabela da semana, as legendas completas (numeradas) e o que ficou faltando.
Termine com a pergunta, em parágrafo próprio:
**Aprova o plano da semana? Responda "aprovar todos", os números que aprova (ex. "1, 3 e 4"), ou o que quer mudar.**

## 6. Depois da resposta
- Ajustes: edite os posts, `validar`, mostre só o que mudou e pergunte de novo.
- Aprovação (total ou parcial): `agente status <id> aprovado` para cada aprovado;
  `agente status <id> reprovado --motivo "..."` para os recusados explicitamente.
- Faça commit de `instagram-agent/` e `produtos/` e `git push -u origin HEAD`.
- Diga quais ficaram aprovados e que `/publicar-agora` agenda cada um no Metricool para o dia e hora do plano.
