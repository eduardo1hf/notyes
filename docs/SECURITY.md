# Notyes — Revisão de segurança

Revisão feita antes da abertura ao público. Cada item diz o risco, o que o código faz e onde está.

## Contas e sessões

| Risco | Proteção | Onde |
|---|---|---|
| Vazamento de senhas | scrypt com sal aleatório por conta; comparação em tempo constante | `security/auth.ts` |
| Senhas fracas | 8 a 128 caracteres; não pode ser igual ao nome | `game/service.ts` (`register`, `changePassword`) |
| Força bruta por IP | 20 tentativas de login por minuto por IP | `game/service.ts` (`login`) |
| Força bruta distribuída | 10 tentativas a cada 15 min **por conta**, venha de onde vier | idem |
| Descobrir nomes pelo tempo de resposta | o login sempre gasta um scrypt, exista a conta ou não | idem (`DUMMY_HASH`) |
| Roubo de token do banco | só o SHA-256 do token é guardado; sessões expiram em 30 dias | `security/auth.ts`, `storage/*` |
| Sessão roubada | trocar a senha encerra todas as sessões e derruba os WebSockets abertos; há "sair de todos os aparelhos" | `changePassword`, `logoutEverywhere`, `net/gateway.ts` |
| Token em logs de proxy | o token do WebSocket vai no subprotocolo, nunca na URL | `net/gateway.ts`, cliente `net.ts` |
| Personificação | nomes normalizados (NFKC), únicos sem diferenciar maiúsculas, e nomes como "admin" reservados; bots não fazem login | `game/service.ts` |
| Registro em massa | 5 contas por IP por hora; teto de contas (`MAX_PLAYERS`) | `game/service.ts` |

## Navegador

| Risco | Proteção |
|---|---|
| XSS | React escapa todo texto; nenhum `innerHTML`; CSP `script-src 'self'` sem `unsafe-inline` nem `unsafe-eval` (o PixiJS usa o módulo `pixi.js/unsafe-eval`, que dispensa `eval`) |
| Clickjacking | `frame-ancestors 'none'` e `X-Frame-Options: DENY` |
| CSRF | a autenticação é por cabeçalho `Authorization` (não há cookie); além disso, escritas de outra origem são recusadas (403) e só JSON é aceito (415) |
| WebSocket de outro site | a origem do handshake precisa ser a do próprio servidor |
| Downgrade para HTTP | HSTS em produção |
| Cache de dados privados | `Cache-Control: no-store` em toda a API |

## Servidor

| Risco | Proteção |
|---|---|
| IP forjado no `X-Forwarded-For` | o IP é lido **da direita**, na posição `TRUST_PROXY` (número de proxies confiáveis) | 
| Inundação da API | 240 requisições por minuto por IP; corpo de no máximo 32 KB |
| Inundação do WebSocket | 30 conexões/min por IP, 8 simultâneas por IP, 3 por conta, 30 mensagens/s, 2 KB por mensagem |
| Trapaça pelo cliente | o servidor é autoritativo: o cliente só envia câmera, inspeção e direção de movimento; decisões e saldos nunca vêm do cliente |
| Estratégia maliciosa | validação estrita (campos, profundidade, tamanho); Python é recusado no servidor |
| Injeção de SQL | todas as consultas usam parâmetros |
| Vazamento de estratégia alheia | a estratégia só é devolvida ao dono; a inspeção mostra apenas a memória do observador |
| Erros internos expostos | respostas de erro genéricas; detalhes só no log |
| Dependências | `pnpm audit --prod` limpo (zod atualizado) |
| Contêiner | roda como usuário sem privilégios (`USER node`) |

## Variáveis que importam em produção

- `DATABASE_URL`: sem ela as contas somem a cada reinício.
- `TRUST_PROXY=1` atrás de um proxy (Railway): sem isso todos os jogadores teriam o mesmo IP nos limites.
- `IP_SALT`: texto aleatório longo, para os hashes de IP da auditoria serem estáveis.
- `ADMIN_USERNAMES`: quem registrar esse nome vira administrador. **Registre o seu nome antes de divulgar o link**, ou deixe vazio.

## O que fica para depois

- Recuperação de senha (exige e-mail; hoje não se coleta e-mail nenhum).
- Segundo fator para administradores.
- Executar Python de jogadores no servidor (precisa de processo isolado com limite de CPU e memória).

## Entrada sem cadastro (visitante)

- `POST /api/auth/guest` cria um personagem `visitante_NNNNNN` com a marca `!guest` no lugar do hash de senha. Como não é um hash válido, ninguém faz login por senha nessa conta: o acesso é só pelo token guardado no navegador.
- Limite por rede: o dobro de `registrationsPerIpPerHour` por hora. Visitantes contam no teto `MAX_PLAYERS` e começam com a mesma trava anti-Sybil (`seedLocked`) das contas novas.
- `POST /api/auth/link` (autenticado) só funciona em conta de visitante: valida nome e senha como no cadastro, troca o nome e grava o hash scrypt. O personagem é o mesmo (id, riqueza, reputação, alianças). Contas já cadastradas recebem 400, então a rota não serve para trocar nome ou senha sem a senha atual.
- O prefixo `visitante_` é reservado no cadastro.
