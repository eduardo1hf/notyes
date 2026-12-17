# 🤝 Notyes

Jogo multiplayer de navegador, no estilo `.io`, sobre **confiança, traição, reputação e riqueza**. Você não controla o personagem: você **programa a estratégia** dele com blocos visuais, e ele vive sozinho num mundo 2D persistente, negociando com todos que encontra.

* Cada encontro é um Dilema do Prisioneiro simultâneo: 🤝 cooperar, 🗡️ trair ou ✋ recusar.
* Reputação **individual e relativa**: cada personagem lembra só do que viveu com cada outro.
* Riqueza pública, ranking mundial, alianças que **não** garantem cooperação.
* Servidor autoritativo; economia configurável em tempo real; simulador econômico com o mesmo motor de produção.

## Começar em 1 minuto

```bash
corepack enable && pnpm install
pnpm dev:server      # http://localhost:3001 (sem banco: memória)
pnpm dev:client      # http://localhost:5173
```

Ou tudo com Docker (PostgreSQL + Redis + app):

```bash
cp .env.example .env && docker compose up -d --build   # http://localhost:3001
```

Detalhes de instalação, variáveis e publicação: [`docs/DEPLOY.md`](docs/DEPLOY.md).

## Documentação

| Documento | Conteúdo |
|---|---|
| [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) | Arquitetura, módulos, DSL de estratégias, dados, monetização preparada |
| [`docs/EXPLOITS.md`](docs/EXPLOITS.md) | Análise de explorações econômicas e defesas (Sybil, conluio, inflação…) |
| [`docs/SIMULATION_RESULTS.md`](docs/SIMULATION_RESULTS.md) | Resultados das simulações e decisões de balanceamento |
| [`docs/DEPLOY.md`](docs/DEPLOY.md) | Instalação, testes, Docker, HTTPS, operação, escala |

## Estrutura

```
packages/core   motor puro: simulação, estratégias, economia, reputação, alianças, protocolo
apps/server     Node + Express + ws + PostgreSQL (Redis opcional): API, WebSocket, bots, anti-abuso
apps/client     React + PixiJS: mundo, HUD, painéis, editor visual de estratégias
tools/sim       simulador econômico (cenários, métricas, relatório)
```

## Comandos

```bash
pnpm test        # 41 testes: núcleo + API + WebSocket + anti-Sybil (+ persistência com TEST_DATABASE_URL)
pnpm typecheck   # TypeScript estrito em todos os pacotes
pnpm sim         # simulações econômicas → tools/sim/out/report.md
pnpm build       # servidor (esbuild) + cliente (Vite)
```
