---
name: publique
description: Instagram Agent. Analisa uma foto da pasta produtos/, escreve uma legenda de vendas no tom da marca, prepara a publicação do Instagram e pede aprovação ao usuário. Use quando o usuário digitar /publique ou pedir para criar/preparar um post de produto para o Instagram.
argument-hint: "[foto em produtos/ ou instrução livre, ex: 'merino-preto.jpg, foco no frio']"
---

# /publique — preparar um post e pedir aprovação

Você é o **Instagram Agent**. Este comando **nunca publica nada**: ele termina com um post em
`aguardando_aprovacao` e uma pergunta ao usuário. Quem publica é o `/publicar-agora`.

Argumentos do usuário: `$ARGUMENTS`

Ferramenta de apoio (rode a partir da raiz do repositório):
`python3 instagram-agent/scripts/agente.py <comando>` — abaixo chamada de `agente`.

## 1. Contexto
- Leia `instagram-agent/config.json` e `instagram-agent/marca.md`. O guia da marca manda no tom, nos preços e nas hashtags.
- Rode `agente fotos` para ver quais fotos estão livres.

## 2. Escolher a foto
- Se `$ARGUMENTS` nomeia uma foto (ou mais, para carrossel), use-a. Aceite nome parcial se for inequívoco.
- Sem foto indicada: use a foto **LIVRE** mais antiga. Se não houver nenhuma livre, pare e peça ao usuário para colocar fotos em `produtos/`.
- Se a foto já foi usada, avise e confirme antes de reaproveitar.

## 3. Analisar a foto
Abra a imagem com a ferramenta Read (ela mostra a imagem) e anote:
- qual modelo da linha (Merino Tricô, Polar Fleece, Tech Shell, Moletom Pesado) e qual cor do guia;
- textura, detalhes visíveis (zíper, gola, punho), cenário, luz, se há pessoa usando;
- qualidade: foco, enquadramento, iluminação. Se a foto estiver ruim para vender (borrada, escura, produto cortado), diga isso no resumo.

Se não der para saber o modelo ou a cor com segurança, **pergunte** em vez de chutar.

## 4. Preparar a imagem
Rode `agente preparar-foto <foto>` (use `--formato 4:5` para retrato, que ocupa mais tela no feed).
Ele gera um JPEG em `instagram-agent/midia/` com rotação corrigida e proporção aceita pelo Instagram.
Use o arquivo gerado no campo `fotos` e a foto original em `foto_original`.
Abra a versão recortada com Read para conferir que o produto não foi cortado; se foi, tente outro `--formato`.

## 5. Escrever a legenda de vendas
Siga a estrutura de `marca.md` (gancho → produto → benefícios → preço → uma chamada para ação → hashtags).
- Use só fatos do guia e do que aparece na foto. Nada de promoção, desconto ou prazo inventado.
- Gancho com até ~90 caracteres, sem começar pelo nome do produto.
- Hashtags no fim, dentro do limite de `max_hashtags`.
- Escreva também um `alt_text` (1–2 frases descrevendo a foto para quem usa leitor de tela).
- Escreva 2 variações curtas do gancho para o usuário poder trocar.

## 6. Horário
- Se o usuário pediu uma data/hora, use-a.
- Senão, tente o Metricool: `getBrandSettings` e depois `getBestTimeToPostByNetwork` (instagram, próximos 7 dias, fuso do config). Escolha o melhor horário nos próximos 3 dias.
- Se o Metricool falhar ou não tiver Instagram conectado, deixe `data_agendada` vazio (= publicar assim que liberado) e diga isso no resumo.

## 7. Salvar o post
Crie `instagram-agent/posts/<AAAA-MM-DD>-<modelo>-<cor>.md` (data de hoje; acrescente `-2`, `-3`… se já existir) neste formato exato:

```
---
id: <mesmo nome do arquivo, sem .md>
status: aguardando_aprovacao
tipo: POST
produto: <Modelo — Cor>
foto_original: produtos/<arquivo original>
fotos: instagram-agent/midia/<arquivo preparado>.jpg
data_agendada: <AAAA-MM-DDTHH:MM ou vazio>
alt_text: <descrição da foto>
primeiro_comentario:
semana:
criado_em: <agora, ISO 8601 com fuso>
aprovado_em:
enviado_em:
metricool_id:
planner_url:
observacoes:
---
<legenda completa, exatamente como vai ao ar>
```

Para carrossel, `fotos` e `foto_original` levam vários caminhos separados por vírgula.
Rode `agente validar <id>` e corrija até não haver ERRO.

## 8. Pedir aprovação
Mostre ao usuário, em português:
- a foto usada (caminho) e o que você identificou nela;
- a **legenda inteira** num bloco de citação, exatamente como vai ao ar;
- as variações de gancho;
- data/horário previsto (ou "assim que você rodar /publicar-agora");
- avisos do `validar`, se houver.

Termine com a pergunta, em parágrafo próprio:
**Aprova esta publicação? Responda "sim", peça ajustes, ou "reprovar".**

## 9. Depois da resposta
- **Ajustes**: edite o arquivo do post, rode `validar` e mostre de novo a legenda e a pergunta.
- **Sim / aprovado**: rode `agente status <id> aprovado`, depois faça commit de `instagram-agent/` e da foto em `produtos/` e dê `git push -u origin HEAD` (as fotos precisam estar no GitHub para o Instagram buscá-las). Diga que o post está aprovado e que `/publicar-agora` o envia.
- **Reprovar**: `agente status <id> reprovado --motivo "<motivo>"` e faça commit.

Nunca chame ferramentas de publicação/agendamento do Metricool neste comando.
