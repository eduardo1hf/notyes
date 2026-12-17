# Notyes — Arquitetura técnica

Notyes é um jogo multiplayer de navegador, no estilo dos jogos `.io`, em que cada jogador **programa a estratégia** de um personagem autônomo que circula por um mundo 2D persistente e negocia (coopera, trai ou recusa) com os personagens que encontra. A riqueza é pública; a reputação é individual e relativa a cada observador.

## 1. Visão geral

```
┌───────────────────────── Navegador ─────────────────────────┐
│ React (HUD, editor de estratégias, painéis)                 │
│ PixiJS (mundo 2D, câmera, zoom, animações de negociação)    │
│ @pacto/core (validação e "testar estratégia" local)          │
└──────────────┬──────────────────────────────┬───────────────┘
        REST (JSON, auth)              WebSocket (snapshots/eventos)
┌──────────────┴──────────────────────────────┴───────────────┐
│ apps/server (Node.js, autoritativo)                          │
│  ├─ http/      rotas REST (contas, estratégia, alianças, adm)│
│  ├─ net/       gateway WebSocket, serialização, AOI          │
│  ├─ game/      GameService: laço de ticks, bots, persistência│
│  ├─ security/  rate limit, anti-Sybil, detector de anomalias │
│  └─ storage/   repositórios (PostgreSQL | memória)           │
│                         │                                     │
│  @pacto/core (motor de simulação, estratégias, economia,      │
│               reputação, alianças) — o MESMO código usado    │
│               pelo simulador econômico                        │
└──────────────┬──────────────────────────────┬───────────────┘
          PostgreSQL                     Redis (opcional)
   contas, estratégias, memórias,     rate limit distribuído,
   negociações, auditoria, config     (futuro: shards/pub-sub)
```

## 2. Separação de responsabilidades

| Módulo | Local | Responsabilidade |
|---|---|---|
| Motor de simulação | `packages/core/src/world.ts`, `spatial.ts` | Mundo, movimento autônomo, detecção de encontros (grade espacial), cooldowns, ticks determinísticos |
| Motor de estratégias | `packages/core/src/strategy/*` | DSL JSON de regras (condições E/OU/NÃO, prioridades, sub-regras, probabilidades), validação, avaliação determinística, presets, descrição em linguagem natural |
| Motor econômico | `packages/core/src/economy.ts` | Matriz de pagamentos configurável, limitação por saldo, semente bloqueada, retornos decrescentes por par, depreciação, taxas |
| Reputação | `packages/core/src/reputation.ts` | Memória individual por par (observador → alvo): interações, cooperações, traições, última decisão, histórico recente, % de cooperação, saldo da relação |
| Alianças | `packages/core/src/alliances.ts` | Estado e regras de alianças (criar, entrar, sair, limite de membros). Aliança **não** força cooperação: é só uma condição disponível para estratégias |
| Comunicação | `apps/server/src/net/*`, `apps/client/src/net/*` | Protocolo tipado (`packages/core/src/protocol.ts`), snapshots compactos a 5 Hz, eventos de negociação, consultas privadas de memória |
| Interface | `apps/client` | React + PixiJS, responsivo (desktop e mobile) |
| Persistência | `apps/server/src/storage/*` | Interface `Repository` com implementação PostgreSQL e em memória (testes/dev) |
| Segurança | `apps/server/src/security/*` | Autenticação (scrypt + tokens de sessão com hash), rate limit, limite de criação de contas, detecção de padrões anormais, auditoria |

O núcleo (`@pacto/core`) é **puro**: não acessa rede, disco nem relógio. Recebe tempo (ticks) e um gerador pseudoaleatório semeado. Isso garante:

* reprodutibilidade (simulações e testes determinísticos);
* o simulador econômico mede exatamente o mesmo motor que roda em produção;
* a possibilidade futura de fragmentar o mundo em várias instâncias (shards por região) sem reescrever o motor.

## 3. Servidor autoritativo

* O cliente **nunca** envia decisões, saldos ou resultados. Ele envia apenas: credenciais, a estratégia (JSON validado por esquema e por limites de complexidade), pedidos de aliança, a janela de visão e consultas de inspeção.
* Toda negociação é resolvida no servidor, dentro do tick, com RNG do servidor.
* Toda alteração de saldo passa por `economy.resolveNegotiation`, que registra o evento (tabela `negotiations`) — trilha completa de auditoria.

### Laço de jogo

* 10 ticks/s (`TICK_MS=100`). Cada tick: movimento → grade espacial → encontros → negociações → depreciação (a cada 10 s).
* Movimento autônomo com **territórios locais** (cada personagem circula perto de um lar que deriva devagar) e **escolha de parceiros pela memória individual** (vai em direção a quem já cooperou com ele, se afasta de quem o traiu). As duas regras vieram das simulações: sem elas, "Sempre Trair" dominava (ver `SIMULATION_RESULTS.md`).
* Snapshots a 5 Hz com área de interesse (só personagens na janela de visão do cliente, mais margem), codificados como arrays compactos.
* Persistência em lote a cada 5 s (saldos, memórias alteradas, negociações, histórico patrimonial amostrado por minuto).
* O mundo continua rodando com jogadores desconectados. Personagens de jogadores ausentes há mais de `dormantAfterHours` (padrão 72 h) ficam **dormentes** (saem do mundo com saldo congelado) para limitar processamento; voltam ao reconectar.

### Escalabilidade futura

* Grade espacial O(n) por tick; o motor suporta milhares de personagens por instância (medido: ver `docs/SIMULATION_RESULTS.md`).
* Estado de jogo vive em memória numa instância; PostgreSQL é a fonte durável. Para crescer: shards por região/mundo, cada um com seu processo; Redis para rate limit compartilhado, sessões e pub/sub do ranking global. A interface `RateLimiter` já tem implementação Redis.
* Protocolo versionado (`PROTOCOL_VERSION`).

## 4. Estratégias (DSL)

Uma estratégia é um JSON:

```jsonc
{
  "name": "Minha estratégia",
  "rules": [
    { "if": { "type": "allied" }, "then": { "do": "cooperate" } },
    { "if": { "type": "neverMet" }, "then": { "do": "cooperate", "chance": 0.8, "else": "defect" } },
    { "if": { "type": "betrayedRecently", "last": 2, "atLeast": 2 }, "then": { "do": "defect" } },
    { "if": { "type": "and", "all": [ { "type": "myWealth", "op": "lt", "value": 5 },
                                        { "type": "not", "cond": { "type": "allied" } } ] },
      "then": { "rules": [ ... ], "otherwise": { "do": "refuse" } } }   // sub-regras
  ],
  "otherwise": { "do": "cooperate" }
}
```

* Avaliação: primeira regra (de cima para baixo) cuja condição for verdadeira decide → prioridade explícita; `then` pode ser uma ação ou um bloco de sub-regras (hierarquia).
* Ações: `cooperate`, `defect`, `refuse`, com probabilidade opcional (`chance` + `else`).
* Condições: `always`, `chance`, `allied`, `theyHaveAlliance`, `neverMet`, `interactions`, `theirLastMove`, `myLastMove`, `everBetrayedMe`, `betrayedRecently`, `coopRate`, `relationBalance`, `myWealth`, `theirWealth`, `wealthRatio`, `and`, `or`, `not`.
* Limites: profundidade ≤ 6, ≤ 120 nós, validados com `zod` no servidor. Avaliação O(nós) — microssegundos, sem IA generativa.
* Privacidade: a estratégia só é enviada ao próprio dono. Outros veem apenas comportamento (resultados de negociações) e saldo.

## 5. Economia (resumo — detalhes em `EXPLOITS.md` e `SIMULATION_RESULTS.md`)

Matriz padrão (configurável pelo administrador em tempo real, via `/api/admin/config`):

| | B coopera | B trai |
|---|---|---|
| A coopera | +1 / +1 | −2 / +2 |
| A trai | +2 / −2 | 0 / 0 |

Só a cooperação mútua cria riqueza; a traição transfere. Salvaguardas:

1. **Sem juros compostos**: ganhos são absolutos por encontro e a taxa de encontros é igual para todos (tamanho visual não altera velocidade nem raio de encontro). Ser rico não aumenta a renda por si só.
2. **Saldo nunca negativo**: a perda é limitada ao saldo; o traidor só recebe o que a vítima realmente pagou (não há criação de dinheiro por traição contra falidos).
3. **Depreciação proporcional uniforme** (padrão 0,5%/min acima de 10 pontos): impede inflação ilimitada e faz a riqueza refletir desempenho recente. A mesma taxa vale para todos, acima de um piso, então não pune o sucesso especificamente e não drena os pobres.
4. **Semente bloqueada**: os 10 pontos iniciais não são transferíveis até a conta ter idade e diversidade de parceiros mínimas; perdas que saem da semente são queimadas, não transferidas (anti-Sybil).
5. **Retornos decrescentes por par**: cooperação mútua repetida com o mesmo parceiro, dentro de uma janela, gera cada vez menos riqueza nova (mas nunca zero); cooldown entre o mesmo par. Cooperar muito com muita gente não é afetado.

## 6. Dados (PostgreSQL)

| Tabela | Conteúdo |
|---|---|
| `players` | id, username, hash de senha (scrypt), is_bot, is_admin, wealth, locked_seed, created_at, last_seen, cosmetics (JSON, monetização futura) |
| `sessions` | hash do token, player_id, expiração |
| `strategies` | player_id, JSON da estratégia, atualizada em |
| `relations` | (observer_id, target_id) → memória individual |
| `alliances` | alianças (membros e pedidos em JSONB) |
| `negotiations` | log append-only de todas as negociações (auditoria) |
| `wealth_history` | amostras por minuto |
| `audit_log` | registros, logins, mudanças de estratégia/config, flags anti-Sybil |
| `economy_config` | versões da configuração econômica |
| `entitlements` | **monetização futura**: itens cosméticos (skins, efeitos). Nenhuma coluna afeta economia |

## 7. Monetização (preparada, não implementada)

* `players.cosmetics` e `entitlements` guardam apenas atributos visuais (skin, cor, efeito de negociação, moldura de perfil). O renderizador lê `skin` do snapshot.
* Por construção, o motor econômico não tem acesso a nenhum campo de monetização: não há caminho de código para comprar riqueza ou vantagem.
* Estatísticas avançadas futuras são apenas leituras de dados que o jogador já poderia observar.

## 8. Estrutura de arquivos

```
pacto/
├─ packages/core/          # motor puro compartilhado (TypeScript)
│  ├─ src/strategy/        # DSL, validação, avaliador, presets, descrição
│  ├─ src/economy.ts       # resolução de negociações e config
│  ├─ src/reputation.ts    # memória individual
│  ├─ src/alliances.ts     # alianças
│  ├─ src/world.ts         # simulação (movimento, encontros, ticks)
│  ├─ src/spatial.ts       # grade espacial
│  ├─ src/rng.ts           # PRNG semeado
│  ├─ src/protocol.ts      # mensagens cliente/servidor
│  └─ test/                # testes unitários (vitest)
├─ apps/server/            # servidor autoritativo (Node + ws + pg)
│  ├─ src/http, net, game, security, storage
│  ├─ migrations/          # SQL
│  └─ test/                # testes de integração (HTTP + WS)
├─ apps/client/            # React + PixiJS (Vite)
├─ tools/sim/              # simulador econômico (CLI) e cenários
├─ docs/                   # arquitetura, explorações, simulações, deploy
├─ docker-compose.yml
└─ Dockerfile(s)
```
