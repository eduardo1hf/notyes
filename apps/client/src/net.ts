import type { ClientMsg, ServerMsg } from '@pacto/core';
import { store } from './store';
import { IS_LOCAL, getToken } from './api';
import { local } from './local/localGame';

/** Conexão WebSocket com reconexão automática (backoff exponencial). */
export class Connection {
  private ws: WebSocket | null = null;
  private retry = 0;
  private closed = false;
  private pingTimer: number | undefined;

  constructor(private token: string, private onAuthFail: () => void) {}

  connect() {
    if (IS_LOCAL) {
      local!.connect((m) => store.handle(m));
      return;
    }
    const proto = location.protocol === 'https:' ? 'wss' : 'ws';
    const ws = new WebSocket(`${proto}://${location.host}/ws`, ['notyes', this.token]); // token fora da URL
    this.ws = ws;
    ws.onopen = () => {
      this.retry = 0;
      this.pingTimer = window.setInterval(() => this.send({ type: 'ping', t: Date.now() }), 20000);
    };
    ws.onmessage = (ev) => {
      try {
        store.handle(JSON.parse(ev.data) as ServerMsg);
      } catch (e) {
        console.error(e);
      }
    };
    ws.onclose = (ev) => {
      window.clearInterval(this.pingTimer);
      store.set({ connected: false });
      if (this.closed) return;
      if (ev.code === 4001) {
        // A sessão foi encerrada. Se a própria página acabou de trocar a senha, um token novo chega logo: espera e reconecta com ele.
        setTimeout(() => {
          if (this.closed) return;
          const fresh = getToken();
          if (fresh && fresh !== this.token) { this.token = fresh; this.connect(); }
          else this.onAuthFail();
        }, 1500);
        return;
      }
      const delay = Math.min(10000, 500 * 2 ** this.retry++);
      setTimeout(() => !this.closed && this.connect(), delay);
    };
  }

  send(msg: ClientMsg) {
    if (IS_LOCAL) return local?.onClientMsg(msg);
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(msg));
  }

  close() {
    this.closed = true;
    if (IS_LOCAL) local?.close();
    this.ws?.close();
  }
}
