import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startApp, type TestApp } from './helpers';

let t: TestApp;
beforeAll(async () => { t = await startApp({ bots: 4 }); });
afterAll(async () => { await t.app.close(); });

describe('visitante', () => {
  it('entra sem cadastro, não faz login por senha e depois vira conta com o mesmo personagem', async () => {
    const g = await t.req('POST', '/auth/guest', {});
    expect(g.status).toBe(200);
    expect(g.body.player.guest).toBe(true);
    expect(g.body.player.username).toMatch(/^visitante_\d{6}$/);
    const tok = g.body.token as string;
    const id = g.body.player.id as string;

    expect((await t.req('POST', '/auth/login', { username: g.body.player.username, password: '!guest' })).status).toBe(401);
    expect((await t.req('POST', '/auth/register', { username: 'Visitante_x1', password: 'senhaforte1' })).status).toBe(400);
    expect((await t.req('PUT', '/auth/password', { current: '!guest', next: 'outrasenha1' }, tok)).status).toBe(400);
    expect((await t.req('POST', '/auth/link', { username: 'semtoken', password: 'senhaforte1' })).status).toBe(401);
    expect((await t.req('POST', '/auth/link', { username: 'curta', password: '123' }, tok)).status).toBe(400);

    const other = await t.req('POST', '/auth/register', { username: 'jaexiste', password: 'senhaforte1' });
    expect(other.status).toBe(200);
    expect((await t.req('POST', '/auth/link', { username: 'JaExiste', password: 'senhaforte1' }, tok)).status).toBe(409);
    // conta já cadastrada não pode ser "vinculada" de novo (não troca nome nem senha por aqui)
    expect((await t.req('POST', '/auth/link', { username: 'outronome', password: 'senhaforte1' }, other.body.token)).status).toBe(400);

    const l = await t.req('POST', '/auth/link', { username: 'agora_sou_eu', password: 'senhaforte1' }, tok);
    expect(l.status).toBe(200);
    expect(l.body.player).toMatchObject({ id, username: 'agora_sou_eu', guest: false });
    const me = await t.req('GET', '/me', undefined, tok);
    expect(me.body.player.username).toBe('agora_sou_eu');
    const login = await t.req('POST', '/auth/login', { username: 'agora_sou_eu', password: 'senhaforte1' });
    expect(login.status).toBe(200);
    expect(login.body.player.id).toBe(id);
    expect((await t.req('POST', '/auth/link', { username: 'denovo', password: 'senhaforte1' }, tok)).status).toBe(400);
  });

  it('limita visitantes por rede', async () => {
    let last = 200;
    for (let i = 0; i < 12 && last === 200; i++) last = (await t.req('POST', '/auth/guest', {})).status;
    expect(last).toBe(429);
  });
});
