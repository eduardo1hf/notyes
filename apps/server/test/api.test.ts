import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import { startApp, type TestApp } from './helpers';

let t: TestApp;
let alice: string, bob: string, chefe: string;
let aliceId: string, bobId: string;

beforeAll(async () => {
  t = await startApp({ bots: 12 });
  const a = await t.req('POST', '/auth/register', { username: 'alice', password: 'segredo1' });
  const b = await t.req('POST', '/auth/register', { username: 'bob', password: 'segredo2' });
  const c = await t.req('POST', '/auth/register', { username: 'chefe', password: 'segredo3' });
  alice = a.body.token; bob = b.body.token; chefe = c.body.token;
  aliceId = a.body.player.id; bobId = b.body.player.id;
});
afterAll(async () => {
  await t.app.close();
});

describe('contas e identidade persistente', () => {
  it('registra, faz login e rejeita duplicados/senha errada', async () => {
    const me = await t.req('GET', '/me', undefined, alice);
    expect(me.status).toBe(200);
    expect(me.body.player).toMatchObject({ username: 'alice', wealth: 10, seedLocked: true });
    expect((await t.req('POST', '/auth/register', { username: 'ALICE', password: 'xxxxxxxx' })).status).toBe(409);
    expect((await t.req('POST', '/auth/login', { username: 'alice', password: 'errada' })).status).toBe(401);
    const ok = await t.req('POST', '/auth/login', { username: 'alice', password: 'segredo1' });
    expect(ok.status).toBe(200);
    expect(ok.body.token).not.toBe(alice);
  });

  it('bots não podem fazer login', async () => {
    const bot = [...t.app.game.players.values()].find((p) => p.isBot)!;
    expect((await t.req('POST', '/auth/login', { username: bot.username, password: '!' })).status).toBe(401);
  });

  it('limita criação de contas por IP (anti-Sybil)', async () => {
    // limite padrão = 5 tentativas/hora: 3 no beforeAll + 1 duplicada acima (tentativas também contam)
    expect((await t.req('POST', '/auth/register', { username: 'sybil1', password: 'segredo00' })).status).toBe(200);
    const blocked = await t.req('POST', '/auth/register', { username: 'sybil2', password: 'segredo00' });
    expect(blocked.status).toBe(429);
  });

  it('exige autenticação', async () => {
    expect((await t.req('GET', '/me')).status).toBe(401);
    expect((await t.req('GET', '/me', undefined, 'token-falso')).status).toBe(401);
  });
});

describe('estratégias (validadas no servidor, privadas)', () => {
  it('aceita estratégia válida e aplica no personagem', async () => {
    const strategy = { name: 'Traidor', rules: [], otherwise: { do: 'defect' } };
    const r = await t.req('PUT', '/strategy', { strategy }, alice);
    expect(r.status).toBe(200);
    expect(t.app.game.world.agents.get(aliceId)!.strategy.otherwise.do).toBe('defect');
  });
  it('rejeita estratégia inválida ou maliciosa', async () => {
    expect((await t.req('PUT', '/strategy', { strategy: { name: 'x', rules: [], otherwise: { do: 'win' } } }, alice)).status).toBe(400);
    expect((await t.req('PUT', '/strategy', { strategy: { name: 'x', rules: 'DROP TABLE', otherwise: { do: 'defect' } } }, alice)).status).toBe(400);
    const huge = { name: 'x', rules: Array.from({ length: 200 }, () => ({ if: { type: 'always' }, then: { do: 'defect' } })), otherwise: { do: 'defect' } };
    expect((await t.req('PUT', '/strategy', { strategy: huge }, alice)).status).toBe(400);
  });
  it('a estratégia de um jogador nunca é exposta a outro', async () => {
    const me = await t.req('GET', '/me', undefined, bob);
    expect(me.body.strategy.name).not.toBe('Traidor');
    const lb = await t.req('GET', '/leaderboard');
    expect(JSON.stringify(lb.body)).not.toContain('Traidor');
  });
});

describe('alianças', () => {
  it('criar, pedir entrada, aprovar e sair', async () => {
    const c = await t.req('POST', '/alliances', { name: 'Clube Fechado', open: false }, alice);
    expect(c.status).toBe(200);
    const j = await t.req('POST', `/alliances/${c.body.id}/join`, undefined, bob);
    expect(j.body.result).toBe('requested');
    expect((await t.req('POST', `/alliances/${c.body.id}/approve`, { playerId: bobId }, bob)).status).toBe(400);
    expect((await t.req('POST', `/alliances/${c.body.id}/approve`, { playerId: bobId }, alice)).status).toBe(200);
    expect(t.app.game.world.alliances.sameAlliance(aliceId, bobId)).toBe(true);
    expect((await t.req('POST', '/alliances/leave', undefined, bob)).status).toBe(200);
    expect(t.app.game.world.alliances.sameAlliance(aliceId, bobId)).toBe(false);
  });
});

describe('administração', () => {
  it('somente administradores alteram a economia', async () => {
    expect((await t.req('GET', '/admin/config', undefined, alice)).status).toBe(403);
    const r = await t.req('PUT', '/admin/config', { config: { economy: { payoffs: { T: 3 } } } }, chefe);
    expect(r.status).toBe(200);
    expect(t.app.game.world.config.economy.payoffs.T).toBe(3);
    expect((await t.req('PUT', '/admin/config', { config: { economy: { payoffs: { T: 'muito' } } } }, chefe)).status).toBe(400);
    await t.req('PUT', '/admin/config', { config: { economy: { payoffs: { T: 2 } } } }, chefe);
    const audit = await t.req('GET', '/admin/audit?kind=config.update', undefined, chefe);
    expect(audit.body.rows.length).toBeGreaterThanOrEqual(2);
  });
});

describe('tempo real (WebSocket) e servidor autoritativo', () => {
  it('rejeita token inválido', async () => {
    const { sock } = t.ws('invalido');
    const code = await new Promise<number>((r) => sock.on('close', (c) => r(c)));
    expect(code).toBe(4001);
  });

  it('envia boas-vindas, metadados, snapshots e negociações', async () => {
    const c = t.ws(bob);
    const welcome = await c.waitFor((m) => m.type === 'welcome');
    expect(welcome.selfId).toBe(bobId);
    await c.waitFor((m) => m.type === 'meta');
    const snap = await c.waitFor((m) => m.type === 'snap' && m.e.some((e: number[]) => e[6] & 1));
    expect(snap.e[0]).toHaveLength(7);
    const self = await c.waitFor((m) => m.type === 'self');
    expect(self.state.id).toBe(bobId);
    c.sock.close();
  });

  it('inspeção retorna só a memória do observador, nunca a estratégia', async () => {
    const c = t.ws(bob);
    await c.waitFor((m) => m.type === 'welcome');
    c.sock.send(JSON.stringify({ type: 'inspect', id: aliceId }));
    const ins = await c.waitFor((m) => m.type === 'inspect');
    expect(ins.id).toBe(aliceId);
    expect(ins).not.toHaveProperty('strategy');
    expect(JSON.stringify(ins)).not.toContain('Traidor');
    c.sock.close();
  });

  it('ignora mensagens forjadas do cliente (saldo, decisões)', async () => {
    const before = t.app.game.world.agents.get(bobId)!.wealth;
    const c = t.ws(bob);
    await c.waitFor((m) => m.type === 'welcome');
    for (const fake of [{ type: 'setWealth', value: 1e9 }, { type: 'decide', move: 'defect' }, { type: 'view', x: 'NaN', y: {}, w: -5, h: 1e12 }, 'lixo']) c.sock.send(JSON.stringify(fake));
    c.sock.send('não é json');
    await new Promise((r) => setTimeout(r, 200));
    expect(t.app.game.world.agents.get(bobId)!.wealth).toBeLessThan(before + 50);
    expect(c.sock.readyState).toBe(WebSocket.OPEN);
    c.sock.close();
  });

  it('o mundo avança e as negociações acontecem no servidor', async () => {
    const n0 = t.app.game.world.totals.negotiations;
    await new Promise((r) => setTimeout(r, 1500));
    expect(t.app.game.world.totals.negotiations).toBeGreaterThan(n0);
  });
});
