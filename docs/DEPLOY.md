# Notyes — Instalação, execução e publicação

## Requisitos

* Node.js 20+ e pnpm 10 (`corepack enable`)
* PostgreSQL 14+ (opcional em desenvolvimento: sem `DATABASE_URL` o servidor usa memória)
* Redis 7 (opcional: rate limit distribuído entre várias instâncias)
* Docker 24+ (para a forma mais simples de publicar)

## 1. Desenvolvimento local

```bash
pnpm install

# (opcional) banco local
createdb pacto   # ou: docker run -d -p 5432:5432 -e POSTGRES_USER=pacto -e POSTGRES_PASSWORD=pacto -e POSTGRES_DB=pacto postgres:16-alpine

# terminal 1: servidor (API + WebSocket) em http://localhost:3001
DATABASE_URL=postgres://pacto:pacto@localhost:5432/pacto ADMIN_USERNAMES=admin pnpm dev:server

# terminal 2: cliente com hot reload em http://localhost:5173 (proxy para o servidor)
pnpm dev:client
```

Crie uma conta chamada `admin` (ou o nome que você colocou em `ADMIN_USERNAMES`) para ver o botão ⚙️ de administração, que ajusta a economia em tempo real.

Sem `DATABASE_URL`, tudo funciona em memória (útil para testar), mas os dados somem ao reiniciar.

## 2. Testes e simulações

```bash
pnpm test                    # núcleo + servidor (unitários e integração HTTP/WebSocket)
TEST_DATABASE_URL=postgres://pacto:pacto@localhost:5432/pacto_test pnpm --filter @pacto/server test
                             # inclui o teste de persistência no PostgreSQL (o banco de teste é APAGADO)
pnpm typecheck               # TypeScript em todos os pacotes
pnpm sim                     # todos os cenários econômicos (~3 min); relatório em tools/sim/out/report.md
pnpm sim tournament sybil    # só alguns cenários
pnpm sim --quick             # versão curta
```

## 3. Produção com Docker Compose (recomendado)

```bash
cp .env.example .env         # troque senhas, IP_SALT e ADMIN_USERNAMES
docker compose up -d --build
# abra http://SEU_SERVIDOR:3001
```

O compose sobe três serviços: `db` (PostgreSQL com volume persistente), `redis` e `app` (uma imagem que contém o servidor e o cliente compilado). As migrações rodam sozinhas na inicialização.

### Atrás de HTTPS (obrigatório em produção)

Coloque um proxy reverso na frente e defina `TRUST_PROXY=1` (para o rate limit enxergar o IP real). Exemplo com Caddy (`Caddyfile`):

```
pacto.seudominio.com {
    reverse_proxy app:3001
}
```

Com nginx, lembre de repassar o upgrade de WebSocket em `/ws`:

```nginx
location / {
    proxy_pass http://127.0.0.1:3001;
    proxy_http_version 1.1;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection "upgrade";
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
}
```

## 4. Variáveis de ambiente

| Variável | Padrão | Descrição |
|---|---|---|
| `PORT` | 3001 | Porta HTTP/WebSocket |
| `DATABASE_URL` | — | PostgreSQL. Sem ela, armazenamento em memória |
| `REDIS_URL` | — | Redis para rate limit compartilhado entre instâncias |
| `BOTS` | 100 | Quantidade de bots que habitam o mundo |
| `ADMIN_USERNAMES` | — | Nomes (separados por vírgula) que viram administradores |
| `IP_SALT` | `pacto-dev-salt` | Sal para guardar IPs apenas como hash na auditoria. **Troque em produção** |
| `TRUST_PROXY` | 0 | número de proxies confiáveis na frente (`1` no Railway ou atrás de um Caddy/Nginx) |
| `MAX_PLAYERS` | 5000 | teto de contas humanas |
| `CLIENT_DIST` | `apps/client/dist` | Pasta do cliente compilado servida pelo servidor |

## 5. Publicação em plataformas

* **VPS (Hetzner, DigitalOcean, Lightsail, etc.)**: Docker Compose acima + Caddy. Uma máquina de 2 vCPU / 2 GB roda milhares de personagens (ver desempenho em `SIMULATION_RESULTS.md`).
* **Fly.io / Railway / Render**: use o `Dockerfile` da raiz, um PostgreSQL gerenciado (`DATABASE_URL`) e, se quiser, um Redis gerenciado. Exponha a porta 3001 e habilite WebSocket. Rode **uma instância** por mundo (o estado do mundo vive em memória na instância; veja abaixo).
* Build manual sem Docker: `pnpm build` gera `apps/server/dist/index.js` e `apps/client/dist`; rode `node apps/server/dist/index.js` com as variáveis acima.

### Railway (passo a passo)

O repositório já traz `railway.json`: o Railway constrói pelo `Dockerfile` e confere a saúde em `/api/health`.

1. No Railway: **New Project → Deploy from GitHub repo** e escolha o repositório do Notyes.
2. No mesmo projeto: **New → Database → PostgreSQL**. (Opcional: **Redis**, para limites de taxa compartilhados.)
3. No serviço do Notyes, aba **Variables**:
   - `DATABASE_URL` = `${{Postgres.DATABASE_URL}}`
   - `TRUST_PROXY` = `1` (o Railway fica na frente como proxy; sem isso todos teriam o mesmo IP nos limites anti-abuso)
   - `IP_SALT` = um texto aleatório longo
   - `ADMIN_USERNAMES` = seu nome de usuário no jogo
   - `BOTS` = `80` (quantos bots povoam o mundo)
   - `REDIS_URL` = `${{Redis.REDIS_URL}}` (só se criou o Redis)
4. Aba **Settings → Networking → Generate Domain**. Não defina `PORT`: o Railway injeta e o servidor lê.
5. As tabelas são criadas sozinhas na primeira subida. WebSocket funciona no mesmo domínio, sem configuração extra.

A cada `git push` na branch principal o Railway publica de novo.

## 6. Operação

* **Backup**: `pg_dump` do banco `pacto`. A tabela `negotiations` cresce sem parar (é o log de auditoria); para arquivar, mova registros antigos para armazenamento frio periodicamente.
* **Desligamento seguro**: o servidor salva o estado ao receber SIGTERM/SIGINT (`docker compose stop`). Durante a execução, salva a cada 5 s.
* **Balanceamento**: ajuste no painel ⚙️ ou via `PUT /api/admin/config`; cada mudança fica versionada em `economy_config` e registrada em `audit_log`. Antes de mudar em produção, teste com `pnpm sim` alterando `DEFAULT_CONFIG`.
* **Anti-abuso**: padrões suspeitos aparecem no painel ⚙️ e em `audit_log` (`kind = 'anomaly.flag'`). Para congelar transferências automaticamente, configure `antiAbuse.anomalyAction = "freeze"`.

## 7. Escalar além de uma instância

O motor é puro e determinístico (`@pacto/core`), então o caminho de crescimento é por **shards**: vários mundos (ou regiões de um mundo grande), cada um em um processo, com PostgreSQL compartilhado e Redis para rate limit, sessões e ranking global. O protocolo já envia só a área de interesse de cada cliente. Para isso, falta implementar o roteamento de jogadores para o shard certo e a migração de personagens entre regiões.
