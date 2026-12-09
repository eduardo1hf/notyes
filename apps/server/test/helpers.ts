import type { AddressInfo } from 'node:net';
import WebSocket from 'ws';
import { createApp, type App } from '../src/app';
import { MemoryRateLimiter } from '../src/security/rateLimit';
import { MemoryRepository } from '../src/storage/memory';
import type { Repository } from '../src/storage/repo';

export async function startApp(opts: { repo?: Repository; bots?: number; admin?: string[] } = {}) {
  const app = await createApp({
    repo: opts.repo ?? new MemoryRepository(), limiter: new MemoryRateLimiter(), bots: opts.bots ?? 10,
    adminUsernames: opts.admin ?? ['chefe'], tickMs: 20, seed: 42,
  });
  await new Promise<void>((r) => app.server.listen(0, '127.0.0.1', () => r()));
  const port = (app.server.address() as AddressInfo).port;
  const base = `http://127.0.0.1:${port}`;
  const req = async (method: string, path: string, body?: unknown, token?: string) => {
    const res = await fetch(base + '/api' + path, {
      method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: res.status, body: (await res.json().catch(() => ({}))) as any };
  };
  const ws = (token: string) => {
    const sock = new WebSocket(`ws://127.0.0.1:${port}/ws?token=${encodeURIComponent(token)}`);
    const msgs: any[] = [];
    sock.on('message', (d) => msgs.push(JSON.parse(String(d))));
    const waitFor = (pred: (m: any) => boolean, ms = 4000) =>
      new Promise<any>((resolve, reject) => {
        const t0 = Date.now();
        const iv = setInterval(() => {
          const m = msgs.find(pred);
          if (m) { clearInterval(iv); resolve(m); }
          else if (Date.now() - t0 > ms) { clearInterval(iv); reject(new Error('timeout esperando mensagem')); }
        }, 20);
      });
    return { sock, msgs, waitFor };
  };
  return { app, base, req, ws };
}

export type TestApp = Awaited<ReturnType<typeof startApp>>;
export type { App };
