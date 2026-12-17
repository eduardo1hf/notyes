import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import { ipFrom } from '../src/security/ip';
import { startApp, type TestApp } from './helpers';

let t: TestApp;
beforeAll(async () => { t = await startApp({ bots: 4 }); });
afterAll(async () => { await t.app.close(); });

describe('segurança', () => {
  it('lê o IP da direita do X-Forwarded-For (o cliente não consegue forjar)', () => {
    expect(ipFrom('1.1.1.1, 9.9.9.9', '10.0.0.1', 1)).toBe('9.9.9.9');
    expect(ipFrom('forjado, 1.1.1.1, 9.9.9.9', '10.0.0.1', 2)).toBe('1.1.1.1');
    expect(ipFrom('1.1.1.1', '10.0.0.1', 0)).toBe('10.0.0.1');
    expect(ipFrom(undefined, '10.0.0.1', 1)).toBe('10.0.0.1');
  });

  it('envia cabeçalhos de segurança', async () => {
    const res = await fetch(t.base + '/api/health');
    expect(res.headers.get('content-security-policy')).toContain("frame-ancestors 'none'");
    expect(res.headers.get('x-frame-options')).toBe('DENY');
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(res.headers.get('x-powered-by')).toBeNull();
  });

  it('recusa escrita vinda de outra origem e corpo que não é JSON', async () => {
    const cross = await fetch(t.base + '/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json', origin: 'https://malicioso.example' }, body: '{}' });
    expect(cross.status).toBe(403);
    const form = await fetch(t.base + '/api/auth/login', { method: 'POST', headers: { 'content-type': 'text/plain' }, body: 'username=a' });
    expect(form.status).toBe(415);
  });

  it('exige senha de 8+ caracteres, diferente do nome, e reserva nomes', async () => {
    expect((await t.req('POST', '/auth/register', { username: 'curta', password: '1234567' })).status).toBe(400);
    expect((await t.req('POST', '/auth/register', { username: 'igualzinho', password: 'IGUALZINHO' })).status).toBe(400);
    expect((await t.req('POST', '/auth/register', { username: 'Admin', password: 'senhaforte1' })).status).toBe(400);
  });

  it('trava a conta depois de muitas senhas erradas', async () => {
    expect((await t.req('POST', '/auth/register', { username: 'vitima', password: 'senhaforte1' })).status).toBe(200);
    let last = 0;
    for (let i = 0; i < 11; i++) last = (await t.req('POST', '/auth/login', { username: 'vitima', password: 'errada' + i })).status;
    expect(last).toBe(429);
    expect((await t.req('POST', '/auth/login', { username: 'vitima', password: 'senhaforte1' })).status).toBe(429);
  });

  it('WebSocket recusa outra origem e token na URL', async () => {
    const port = new URL(t.base).port;
    const code = (sock: WebSocket) => new Promise<string>((res) => { sock.on('close', (c) => res(String(c))); sock.on('unexpected-response', (_r, r) => res('http' + r.statusCode)); sock.on('error', () => {}); });
    expect(await code(new WebSocket(`ws://127.0.0.1:${port}/ws`, ['notyes', 'x'], { origin: 'https://malicioso.example' }))).toMatch(/http40[13]/);
    expect(await code(new WebSocket(`ws://127.0.0.1:${port}/ws?token=abc`, ['notyes']))).toBe('4001');
  });
});
