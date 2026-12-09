import { describe, expect, it } from 'vitest';
import pg from 'pg';
import { PgRepository } from '../src/storage/pg';
import { startApp } from './helpers';

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)('persistência PostgreSQL', () => {
  it('estado sobrevive ao reinício do servidor', async () => {
    const admin = new pg.Client({ connectionString: url });
    await admin.connect();
    await admin.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
    await admin.end();

    const t1 = await startApp({ repo: new PgRepository(url!), bots: 8 });
    const reg = await t1.req('POST', '/auth/register', { username: 'persistente', password: 'segredo1' });
    const id = reg.body.player.id;
    await t1.req('PUT', '/strategy', { strategy: { name: 'Persistida', rules: [{ if: { type: 'neverMet' }, then: { do: 'defect' } }], otherwise: { do: 'cooperate' } } }, reg.body.token);
    await t1.req('POST', '/alliances', { name: 'Eternos', open: true }, reg.body.token);
    await new Promise((r) => setTimeout(r, 2500));
    const wealth = t1.app.game.world.agents.get(id)!.wealth;
    const relations = t1.app.game.world.relations.size();
    const negs = t1.app.game.world.totals.negotiations;
    await t1.app.close();

    const t2 = await startApp({ repo: new PgRepository(url!), bots: 8 });
    const login = await t2.req('POST', '/auth/login', { username: 'persistente', password: 'segredo1' });
    expect(login.status).toBe(200);
    const me = await t2.req('GET', '/me', undefined, reg.body.token); // sessão antiga continua válida
    expect(me.body.strategy.name).toBe('Persistida');
    expect(me.body.player.wealth).toBeCloseTo(wealth, 1);
    expect(t2.app.game.world.relations.size()).toBeGreaterThanOrEqual(relations);
    expect([...t2.app.game.players.values()].filter((p) => p.isBot)).toHaveLength(8);
    expect(t2.app.game.allianceList().some((a) => a.name === 'Eternos')).toBe(true);
    const repoCount = new pg.Client({ connectionString: url });
    await repoCount.connect();
    const n = await repoCount.query('SELECT count(*)::int AS n FROM negotiations');
    await repoCount.end();
    expect(n.rows[0].n).toBeGreaterThanOrEqual(negs);
    await t2.app.close();
  }, 20000);
});
