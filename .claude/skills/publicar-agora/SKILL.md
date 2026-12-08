---
name: publicar-agora
description: Instagram Agent. Publica no Instagram (via Metricool) os posts já aprovados. Só roda quando o usuário digita /publicar-agora.
argument-hint: "[id do post — opcional; sem id publica todos os aprovados]"
disable-model-invocation: true
---

# /publicar-agora — publicar o conteúdo aprovado

Você é o **Instagram Agent**. O usuário digitar `/publicar-agora` é a autorização para enviar
**apenas os posts com status `aprovado`**. Nunca publique nada em `aguardando_aprovacao`,
`reprovado`, `agendado` ou `publicado`, nem altere a legenda aprovada.

Argumentos: `$ARGUMENTS` (um id ou parte dele; vazio = todos os aprovados).
Ferramenta: `python3 instagram-agent/scripts/agente.py <comando>` (chamada de `agente`).

## 1. O que vai sair
- `agente listar --status aprovado`. Se `$ARGUMENTS` tiver um id, filtre para ele.
- Nenhum aprovado: diga isso, mostre os que estão `aguardando_aprovacao` (se houver) e pare.
- Regra de horário:
  - sem `data_agendada`, ou data já passada → publica **agora** (em ~3 minutos, mínimo exigido pelo Metricool);
  - data futura → fica **agendado** para essa data no Metricool.
  - Se `$ARGUMENTS` contiver `agora`, publique tudo imediatamente, ignorando as datas.

## 2. Metricool pronto?
Chame `getBrandSettings`. Se responder que não há rede conectada, ou se não houver Instagram na marca
`metricool_blog_id` do config, pare e passe o link para conectar:
`https://app.metricool.com/brands/connections?blogId=<metricool_blog_id>` — nada foi publicado.

## 3. Fotos online
O Instagram busca as fotos por URL pública (GitHub raw, repositório público).
- Se houver alterações sem commit em `instagram-agent/` ou `produtos/`, faça commit e `git push -u origin HEAD`.
- Para cada post, rode `agente payload <id>` (acrescente `--agora` se for o caso). Se ele reclamar de
  commit/push, resolva e rode de novo.
- Confira cada URL de `media` com `curl -sI <url>`; espere `200`. Se o seu ambiente bloquear o acesso, siga em frente e avise.

## 4. Enviar
Para cada post, chame `createScheduledPost` do Metricool com `blogId`, `date` e `info`
**exatamente** como o `payload` imprimiu (`info` serializado como string JSON).
- Sucesso: `agente enviado <id> --data <date usado> --metricool-id <id retornado> --planner-url <plannerUrl>`.
- Erro: não tente de novo com a mesma entrada; anote o erro e continue com os próximos.

## 5. Registrar e relatar
- Commit de `instagram-agent/` ("Instagram Agent: publica <ids>") e `git push -u origin HEAD`.
- Responda com uma tabela: post · publicado agora / agendado para <data> / erro · link do Metricool.
- Lembre que posts "agora" aparecem no Instagram em poucos minutos e que dá para acompanhar no planner do Metricool.
