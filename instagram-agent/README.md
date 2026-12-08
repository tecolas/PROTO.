# Instagram Agent

Agente do Claude Code que transforma fotos de produto em posts de venda no Instagram, sempre com a sua aprovação antes de ir ao ar.

## Comandos

| Comando | O que faz | Publica? |
|---|---|---|
| `/publique [foto]` | Analisa uma foto de `produtos/`, escreve a legenda de vendas, prepara a imagem e pede aprovação. | Não |
| `/planejar-semana [foco]` | Monta o calendário da semana com as fotos livres, escreve todas as legendas e pede aprovação. | Não |
| `/publicar-agora [id] [agora]` | Envia ao Instagram (via Metricool) tudo que está **aprovado**: sem data sai em minutos, com data fica agendado. | Sim |

Fluxo:

```
produtos/foto.jpg ──/publique──▶ aguardando_aprovacao ──"sim"──▶ aprovado ──/publicar-agora──▶ publicado / agendado
                  ──/planejar-semana──▶ (vários)       ──"reprovar"──▶ reprovado
```

## Arquivos

- `config.json`: marca, id da marca no Metricool, fuso, quantos posts por semana, horário padrão.
- `marca.md`: tom de voz, produtos, preços, chamadas e hashtags. **Edite aqui para mudar como o agente escreve.**
- `posts/<id>.md`: um arquivo por publicação. Cabeçalho com status, fotos e data; abaixo, a legenda exatamente como vai ao ar. Dá para editar à mão.
- `midia/`: fotos recortadas e convertidas para o Instagram (geradas a partir de `produtos/`).
- `semanas/<AAAA-Www>.md`: resumo de cada semana planejada.
- `scripts/agente.py`: utilitário usado pelos comandos (`fotos`, `preparar-foto`, `listar`, `validar`, `status`, `payload`, `enviado`).

## Configuração (uma vez)

1. **Conecte o Instagram no Metricool**: o Instagram precisa ser conta profissional (Comercial ou Criador de conteúdo).
   Abra https://app.metricool.com/brands/connections?blogId=8211814 e conecte @jaguarniche.co.
2. **Revise `marca.md`**: preços, condições e hashtags.
3. **Coloque fotos em `produtos/`** e rode `/publique`.

## Como as fotos chegam ao Instagram

O Instagram só aceita imagens por URL pública. O agente faz commit das fotos, dá push e usa o link
`raw.githubusercontent.com` fixado no commit. Isso exige que o repositório continue **público**;
tudo em `produtos/` e `instagram-agent/midia/` fica visível na internet.

## Regras de segurança do agente

- `/publique` e `/planejar-semana` nunca publicam; só preparam e perguntam.
- `/publicar-agora` só é acionado quando você o digita e só envia posts com status `aprovado`.
- Preços, promoções e condições vêm apenas de `marca.md`; o agente não inventa ofertas.
