# Instagram Automation System

Plataforma para **organizar, aprovar, agendar e publicar automaticamente** conteúdos em uma conta
profissional do Instagram usando **somente a API oficial da Meta (Instagram Graph API)**.

> Sem automação de navegador, sem scraping e sem APIs privadas. Toda publicação passa pelos
> endpoints documentados de *Content Publishing* (`/media`, `/media_publish`, `content_publishing_limit`).

![Stack](https://img.shields.io/badge/Node.js-20%2B-339933) ![Next.js](https://img.shields.io/badge/Next.js-16-000) ![SQLite](https://img.shields.io/badge/SQLite-WAL-003B57) ![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6)

| Dashboard | Calendário semanal |
|---|---|
| ![Dashboard](docs/screenshots/dashboard.png) | ![Calendário semanal](docs/screenshots/calendar-week.png) |
| **Editor de publicação** | **Configurações** |
| ![Editor](docs/screenshots/editor.png) | ![Configurações](docs/screenshots/settings.png) |

---

## Sumário

1. [Funcionalidades](#funcionalidades)
2. [Arquitetura](#arquitetura)
3. [Pré-requisitos](#pré-requisitos)
4. [Instalação e execução local](#instalação-e-execução-local)
5. [Obtendo as credenciais da Meta](#obtendo-as-credenciais-da-meta)
6. [Como funciona a publicação](#como-funciona-a-publicação)
7. [Variáveis de ambiente](#variáveis-de-ambiente)
8. [Hospedagem em produção](#hospedagem-em-produção)
9. [Testes](#testes)
10. [Segurança](#segurança)
11. [Estrutura do projeto](#estrutura-do-projeto)
12. [Solução de problemas](#solução-de-problemas)

---

## Funcionalidades

| # | Funcionalidade | Onde |
|---|---|---|
| 1 | Dashboard com indicadores, próximas publicações, erros recentes e gráfico de publicações/dia | `/` |
| 2 | Cadastro de imagens e vídeos (arrastar e soltar, conversão automática para JPEG, miniaturas, leitura de duração/dimensões do vídeo, deduplicação por hash) | `/media` |
| 3 | Agendamento de **posts de imagem, carrosséis (2–10 itens, imagens e vídeos) e Reels** | `/posts/new` |
| 4 | Editor de legendas com contadores (2.200 caracteres, 30 hashtags, 20 menções) e pré-visualização no estilo do feed | editor |
| 5 | **IA opcional** (Claude, da Anthropic) para gerar legendas comerciais, hashtags e descrições, analisando as imagens | editor e `/captions` |
| 6 | Fila automática processada por um **worker com node-cron** | `npm run worker` |
| 7 | Publicação pela **Instagram Graph API** (contêiner → processamento → `media_publish`) | `src/lib/instagram` |
| 8 | Histórico de publicações realizadas, com link permanente e exportação CSV | `/history` |
| 9 | Registro de **cada tentativa** (etapa, código de erro da Meta, detalhes) e log de eventos do sistema | `/logs` |
| 10 | Configuração de **dias e horários** de publicação + “próximo horário livre” | `/settings` |
| 11 | **Aprovação** obrigatória (opcional) de cada publicação antes do envio, com rejeição motivada | `/approvals` |
| 12 | Indicadores de publicadas, agendadas, pendentes e com falha | `/` |

Extras: calendário **semanal e mensal** (com horários livres), gerenciador de legendas/hashtags reutilizáveis,
ações em lote, “publicar agora”, pausa da fila, modo simulação (dry-run), simulador local da Graph API.

## Arquitetura

```
┌──────────────────────────┐        ┌─────────────────────────────┐
│  Next.js (interface+API) │        │  Worker (node-cron)         │
│  • páginas React         │        │  • a cada minuto: runQueueTick│
│  • rotas /api (auth)     │        │  • recupera travados        │
│  • /media/* (público)    │        │  • publica o que venceu     │
└────────────┬─────────────┘        └──────────────┬──────────────┘
             │        SQLite (WAL) — data/app.db   │
             └──────────────┬──────────────────────┘
                            │
                 src/lib/instagram/publisher.ts ──► Instagram Graph API (graph.facebook.com)
                            ▲                                   │
                            └──── Meta baixa a mídia em PUBLIC_BASE_URL/media/<uuid>.jpg
```

* **Node.js + TypeScript** (modo estrito) em todo o código.
* **Next.js 16 (App Router)** para a interface e para as rotas de API. As rotas usam o runtime Node.
* **SQLite** via `better-sqlite3` com WAL, migrações versionadas (`PRAGMA user_version`).
* **node-cron** no processo `worker` (separado do servidor web — pode reiniciar um sem afetar o outro).
* **sharp** para normalizar imagens em JPEG (formato exigido pela API) e gerar miniaturas.
* **Anthropic SDK** (opcional) para a IA de legendas.

### Estados de uma publicação

```
 rascunho ──enviar──► aguardando aprovação ──aprovar──► agendada ──worker──► publicando ──► publicada
    ▲                        │ rejeitar                     ▲  │                    │
    └──── voltar ◄── rejeitada                              │  └─ erro temporário ──┘ (nova tentativa com backoff)
                                                            └──── tentar novamente ◄── falhou (erro permanente ou limite de tentativas)
```

Se a aprovação não for obrigatória, “enviar” leva direto para **agendada**.

## Pré-requisitos

* **Node.js 20.9+** (recomendado 22 LTS) e npm.
* Ferramentas de compilação só são necessárias se não houver binário pré-compilado do `better-sqlite3`/`sharp`
  para sua plataforma (`python3`, `make`, `g++`).
* Uma **conta profissional do Instagram** (Business ou Creator) e um **app na Meta** com acesso à
  Instagram API (detalhes abaixo).
* Para publicar de verdade: o sistema precisa estar acessível por **HTTPS público**, porque a Meta baixa
  as mídias a partir da sua URL.

## Instalação e execução local

```bash
cd instagram-automation
npm install
cp .env.example .env            # edite SESSION_SECRET, IG_USER_ID, IG_ACCESS_TOKEN, PUBLIC_BASE_URL...
npm run user:create             # cria o primeiro administrador (pede e-mail, nome e senha)

# desenvolvimento (servidor web + worker juntos)
npm run dev:all
# ou em terminais separados:
npm run dev        # http://localhost:3000
npm run worker
```

Gere um `SESSION_SECRET` com:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
```

### Testar localmente sem tocar na conta real

Existe um **simulador da Graph API** que implementa os mesmos endpoints de publicação (inclusive o download
das mídias pela URL pública e o processamento assíncrono de vídeos):

```bash
npm run mock:graph       # sobe em http://127.0.0.1:4010
```

No `.env`:

```dotenv
PUBLIC_BASE_URL=http://127.0.0.1:3000
IG_API_BASE_URL=http://127.0.0.1:4010
IG_USER_ID=17841400000000000
IG_ACCESS_TOKEN=mock-token
```

Alternativa: `PUBLISH_DRY_RUN=true` marca as publicações como publicadas sem nenhuma chamada externa.

### Expondo a URL pública em desenvolvimento

Para publicar na conta real a partir da sua máquina, exponha a porta 3000 por um túnel HTTPS
(ex.: Cloudflare Tunnel ou ngrok) e coloque a URL do túnel em `PUBLIC_BASE_URL`.

## Obtendo as credenciais da Meta

Existem dois caminhos oficiais. Ambos funcionam com este sistema; escolha um e ajuste `IG_API_BASE_URL`.

### Opção A — Instagram API com Login do Facebook (`graph.facebook.com`)

1. Converta a conta do Instagram em **profissional** e vincule-a a uma **Página do Facebook**.
2. Em <https://developers.facebook.com/apps>, crie um app do tipo **Business** e adicione o produto
   **Instagram** (“API setup with Facebook login”).
3. Gere um token de usuário com as permissões `instagram_basic`, `instagram_content_publish`,
   `pages_show_list`, `pages_read_engagement` (e `business_management` se a página estiver num Business Manager).
4. Troque-o por um **token de longa duração** e, de preferência, use um **token de Usuário do Sistema**
   (Business Manager → Usuários do sistema), que não expira a cada 60 dias.
5. Descubra o **IG User ID**: `GET /me/accounts` → id da página → `GET /{page-id}?fields=instagram_business_account`.
6. Preencha `IG_USER_ID`, `IG_ACCESS_TOKEN`, `IG_API_BASE_URL=https://graph.facebook.com` e,
   opcionalmente, `META_APP_SECRET` (ativa o `appsecret_proof`).

### Opção B — Instagram API com Login do Instagram (`graph.instagram.com`)

1. No app da Meta, adicione o produto Instagram → “API setup with Instagram login”.
2. Autorize a conta com `instagram_business_basic` e `instagram_business_content_publish`.
3. Gere o token de longa duração (60 dias, renovável via `refresh_access_token`).
4. Use `IG_API_BASE_URL=https://graph.instagram.com` e o ID da conta retornado por `GET /me`.

> Enquanto o app estiver em modo de desenvolvimento, só contas com função no app podem ser usadas.
> Para uso por terceiros é necessária a **Revisão do App** da Meta para `instagram_content_publish`.

Depois de configurar, a página **Configurações** mostra o @ da conta e o uso do limite diário — se aparecer
erro, ele vem diretamente da API da Meta.

## Como funciona a publicação

A cada minuto (configurável em `WORKER_CRON`) o worker executa um ciclo:

1. **Batimento**: grava o horário do ciclo (o dashboard mostra se o worker está ativo).
2. **Recuperação**: publicações presas em “publicando” há mais de `STALE_LOCK_MINUTES` são verificadas na
   API; se o contêiner já estiver `PUBLISHED`, são marcadas como publicadas **sem reenviar**; caso contrário,
   voltam para a fila.
3. **Seleção**: busca publicações `agendadas` cujo horário chegou, sem nova tentativa pendente para o futuro
   e — se a aprovação for obrigatória — aprovadas.
4. Para cada uma, `publishPost()`:
   * **Reivindicação atômica** (`UPDATE ... WHERE status='scheduled'` numa transação `IMMEDIATE`): mesmo com
     o worker e um “publicar agora” ao mesmo tempo, só um processo segue. Publicações já publicadas ou com
     `ig_media_id` são ignoradas e a tentativa é registrada como “ignorada”.
   * **Validação**: arquivos existem no disco; JPEG ≤ 8 MB com proporção entre 4:5 e 1.91:1; vídeo MP4/MOV,
     ≤ 300 MB, 3 s a 15 min (Reels) ou até 60 s (carrossel); carrossel com 2–10 itens; legenda ≤ 2.200
     caracteres, ≤ 30 hashtags, ≤ 20 menções.
   * **Anti-duplicação por conteúdo**: hash de (formato + mídias + legenda normalizada); se o mesmo conteúdo
     foi publicado nas últimas `DEDUP_WINDOW_HOURS`, a publicação é bloqueada.
   * **Limite da conta**: consulta `content_publishing_limit`; se a cota de 24 h acabou, a publicação é
     **adiada** 1 h (sem consumir tentativa).
   * **Contêiner**: cria o contêiner (`POST /{ig-user-id}/media`), grava o ID imediatamente e, numa nova
     tentativa, **reaproveita o mesmo contêiner** — como um contêiner só pode ser publicado uma vez, isso
     torna o envio idempotente.
   * **Processamento**: consulta `status_code` até `FINISHED` (vídeos são assíncronos).
   * **Publicação**: `POST /{ig-user-id}/media_publish` e gravação imediata do `ig_media_id`; depois busca o
     `permalink`.
5. **Erros**: erros temporários (rede, 5xx, `is_transient`, limites de taxa, mídia ainda não pronta) geram nova
   tentativa com backoff exponencial (`RETRY_BASE_DELAY_MINUTES` × 2ⁿ) até `MAX_PUBLISH_ATTEMPTS`. Erros
   permanentes (parâmetro inválido, token expirado, permissão) marcam como **falhou** imediatamente.
   Tudo fica registrado em **Logs e tentativas**.

## Variáveis de ambiente

Todas estão documentadas em [`.env.example`](.env.example). Principais:

| Variável | Obrigatória | Descrição |
|---|---|---|
| `SESSION_SECRET` | sim | Segredo (≥ 32 caracteres) para assinar sessões. |
| `PUBLIC_BASE_URL` | sim | URL HTTPS pública do sistema (a Meta baixa as mídias daqui). |
| `IG_USER_ID` / `IG_ACCESS_TOKEN` | sim (para publicar) | Conta e token da Graph API. |
| `IG_API_BASE_URL` / `IG_API_VERSION` | não | Host e versão da Graph API (padrão `graph.facebook.com`, `v23.0`). |
| `META_APP_SECRET` | não | Ativa `appsecret_proof`. |
| `DATABASE_PATH` / `UPLOAD_DIR` | não | Local do banco e das mídias (padrão `./data`). |
| `WORKER_CRON` | não | Frequência do worker (padrão: a cada minuto). |
| `MAX_PUBLISH_ATTEMPTS`, `RETRY_BASE_DELAY_MINUTES`, `DEDUP_WINDOW_HOURS`, `STALE_LOCK_MINUTES` | não | Política de tentativas e proteção. |
| `PUBLISH_DRY_RUN` | não | `true` simula as publicações. |
| `ANTHROPIC_API_KEY`, `AI_MODEL` | não | Ativa a IA de legendas (padrão `claude-opus-5-5`). |

## Hospedagem em produção

O sistema usa **SQLite, arquivos locais e um processo contínuo (worker)**, portanto precisa de um servidor
com disco persistente (VPS, máquina dedicada, contêiner com volume). **Plataformas serverless** (Vercel,
Netlify Functions etc.) **não são adequadas**: não mantêm o worker rodando nem o disco entre execuções.

### Opção 1 — VPS com PM2 + Nginx/Caddy

```bash
# no servidor (Ubuntu, por exemplo)
git clone <seu-repositorio> && cd instagram-automation
npm ci
cp .env.example .env && nano .env          # NODE_ENV não precisa estar no .env
npm run build
npm run user:create
npm i -g pm2
pm2 start ecosystem.config.cjs             # sobe "web" e "worker"
pm2 save && pm2 startup                    # inicia junto com o sistema
```

Proxy reverso com HTTPS automático (Caddy):

```caddyfile
social.seudominio.com.br {
    reverse_proxy 127.0.0.1:3000
    request_body {
        max_size 300MB
    }
}
```

Com Nginx, lembre-se de `client_max_body_size 300m;` e de repassar `Host`/`X-Forwarded-*`.

### Opção 2 — Docker / Docker Compose

```bash
cp .env.example .env    # preencha
docker compose up -d --build
docker compose exec web npm run user:create
```

O `docker-compose.yml` sobe dois serviços (`web` e `worker`) a partir da mesma imagem, compartilhando o
volume `app-data` (banco + mídias). Coloque um proxy HTTPS na frente da porta 3000.

### Backup

Faça backup da pasta `data/` (banco + uploads). Para uma cópia consistente do banco com o sistema rodando:

```bash
sqlite3 data/app.db ".backup 'backup-$(date +%F).db'"
```

### Checklist de produção

- [ ] `PUBLIC_BASE_URL` com **HTTPS** e acessível pela internet (teste abrindo uma URL `/media/...`).
- [ ] `SESSION_SECRET` forte e exclusivo; `.env` fora do controle de versão e com permissão `600`.
- [ ] Token de longa duração (ideal: Usuário do Sistema) e `META_APP_SECRET` configurado.
- [ ] Worker rodando (o dashboard mostra “Worker ativo”).
- [ ] Rotina de backup de `data/`.
- [ ] Rodar **apenas um** processo worker por banco (vários não duplicam publicações graças à reivindicação
      atômica, mas não há ganho).

## Testes

```bash
npm test            # testes unitários e de integração (vitest)
npm run build
npm run test:e2e    # ponta a ponta: next start + worker + simulador da Graph API
npm run typecheck
```

* **Unitários/integração** (`tests/`): cálculo de horários livres e fusos, validações da API, leitura de MP4,
  conversão de imagens, publicação de imagem/carrossel/Reels contra o simulador, idempotência sob concorrência,
  nova tentativa com reaproveitamento de contêiner, limite de tentativas, erros permanentes e de token,
  anti-duplicação, aprovação obrigatória, recuperação de publicação travada e adiamento por cota.
* **E2E** (`scripts/e2e.ts`): login/logout, proteção de rotas, CSRF, uploads reais, URL pública de mídia com
  `Range`, path traversal, aprovação, worker real publicando, “publicar agora”, Reels, validação, duplicidade,
  erro temporário com nova tentativa, indicadores, histórico, logs, IA não configurada e todas as páginas.

## Segurança

* **Credenciais só no servidor**: tokens e chaves vêm de variáveis de ambiente, são lidos apenas em
  `src/lib/config.ts` e nunca são retornados por nenhuma rota (a tela de configurações mostra apenas se estão
  definidos). O token é enviado à Meta no cabeçalho `Authorization`, nunca na URL; `appsecret_proof` opcional.
* **Autenticação**: senhas com `scrypt` + sal; sessão em cookie `httpOnly`, `SameSite=Lax` e `Secure` em
  produção, assinado (JWT HS256) e com expiração; limite de tentativas de login.
* **Autorização em todas as rotas de API** (verificação no próprio handler) e redirecionamento das páginas
  via `proxy.ts`.
* **CSRF**: requisições que alteram dados precisam vir da mesma origem (`Origin`/`Sec-Fetch-Site`).
* **Uploads**: tipos permitidos por lista, limite de tamanho, imagens re-codificadas (remove metadados/EXIF),
  nomes aleatórios (UUID), proteção contra *path traversal*. As mídias em `/media/*` são públicas por
  necessidade (a Meta precisa baixá-las), mas os nomes não são enumeráveis.
* **Respeito aos limites da API**: consulta de `content_publishing_limit` antes de publicar, backoff
  exponencial, limite de tentativas e nenhuma chamada fora dos endpoints oficiais.
* Cabeçalhos de segurança (`X-Frame-Options`, `nosniff`, `Referrer-Policy`, `Permissions-Policy`).

## Estrutura do projeto

```
instagram-automation/
├── src/
│   ├── app/                    # Next.js (App Router)
│   │   ├── (app)/              # páginas autenticadas: dashboard, calendar, posts, media, captions...
│   │   ├── api/                # rotas REST (auth, posts, media, settings, ai, queue...)
│   │   ├── media/[...path]/    # entrega pública das mídias (usada pela Meta)
│   │   └── login/
│   ├── components/             # componentes de interface
│   ├── lib/
│   │   ├── instagram/graph.ts      # cliente da Graph API + classificação de erros
│   │   ├── instagram/publisher.ts  # fluxo idempotente de publicação e recuperação
│   │   ├── queue.ts                # ciclo da fila
│   │   ├── posts.ts / media.ts     # regras de negócio e acesso a dados
│   │   ├── validation.ts           # limites da API do Instagram
│   │   ├── slots.ts                # dias/horários e próximo horário livre
│   │   ├── ai.ts                   # IA de legendas (opcional)
│   │   ├── auth.ts / session.ts    # autenticação
│   │   └── db.ts                   # SQLite + migrações
│   ├── worker/index.ts         # processo agendado (node-cron)
│   └── proxy.ts                # proteção das páginas
├── scripts/                    # create-user, simulador da Graph API, e2e
├── tests/                      # vitest
├── Dockerfile, docker-compose.yml, ecosystem.config.cjs
└── .env.example
```

## Solução de problemas

| Sintoma | Causa provável / solução |
|---|---|
| Falha com `GRAPH_9004` / “Media download failed” | A Meta não conseguiu baixar a mídia: `PUBLIC_BASE_URL` não é público/HTTPS ou o proxy bloqueia `/media`. |
| `GRAPH_190` | Token inválido ou expirado. Gere um novo token de longa duração. |
| `GRAPH_10` / `GRAPH_200` | Permissão ausente (`instagram_content_publish`) ou conta não profissional. |
| `GRAPH_9_2207042` | Limite de publicações de 24 h atingido — o sistema tenta novamente mais tarde. |
| Proporção fora do intervalo | Recorte a imagem para 4:5 (1080×1350), 1:1 ou 1.91:1. |
| Dashboard mostra “Worker inativo” | O processo `npm run worker` não está rodando (veja `pm2 logs worker`). |
| Login não persiste em HTTP | Em produção o cookie é `Secure`; use HTTPS ou defina `COOKIE_SECURE=false` só para testes. |
