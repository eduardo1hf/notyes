import { useSyncExternalStore } from 'react';
import type { AllianceInfo, Memory, MyNegotiation, NegotiationView, PublicAgentMeta, SelfState, ServerMsg } from '@pacto/core';

export interface Entity {
  sid: number;
  x: number; // alvo (servidor)
  y: number;
  dx: number; // exibido (interpolado)
  dy: number;
  px: number; // posição exibida quando chegou o último snapshot
  py: number;
  t0: number;
  wealth: number;
  alliance: number;
  skin: number;
  flags: number;
  seenAt: number;
}

export interface InspectInfo {
  id: string;
  name: string;
  wealth: number;
  allianceId: string | null;
  bot: boolean;
  memory: Memory | null;
  stats: { negotiations: number };
}

export interface State {
  connected: boolean;
  selfId: string | null;
  world: { width: number; height: number };
  self: SelfState | null;
  mine: MyNegotiation[];
  alliances: AllianceInfo[];
  leaderboard: { id: string; name: string; wealth: number; allianceId: string | null }[];
  inspect: InspectInfo | null;
  selectedId: string | null;
  history: { t: number; wealth: number }[];
}

type Listener = () => void;

/** Store mínima: dados "quentes" (entidades, eventos) ficam fora do React para não re-renderizar a 60 fps. */
class GameStore {
  state: State = {
    connected: false, selfId: null, world: { width: 2000, height: 2000 }, self: null, mine: [], alliances: [], leaderboard: [],
    inspect: null, selectedId: null, history: [],
  };
  entities = new Map<number, Entity>();
  /** Intervalo médio entre snapshots (ms): a interpolação percorre um snapshot nesse tempo, em velocidade constante. */
  snapGap = 100;
  private lastSnap = 0;
  meta = new Map<number, PublicAgentMeta>();
  sidById = new Map<string, number>();
  negQueue: NegotiationView[] = [];
  private listeners = new Set<Listener>();
  private lastHistoryPush = 0;

  subscribe = (l: Listener) => {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  };

  set(patch: Partial<State>) {
    this.state = { ...this.state, ...patch };
    for (const l of this.listeners) l();
  }

  reset() {
    this.entities.clear();
    this.meta.clear();
    this.sidById.clear();
    this.negQueue = [];
    this.set({ connected: false, self: null, mine: [], inspect: null, selectedId: null, history: [] });
  }

  handle(msg: ServerMsg) {
    switch (msg.type) {
      case 'welcome':
        this.set({ selfId: msg.selfId, world: msg.world, connected: true });
        break;
      case 'meta':
        for (const m of msg.agents) {
          this.meta.set(m.sid, m);
          this.sidById.set(m.id, m.sid);
        }
        break;
      case 'snap': {
        const now = performance.now();
        if (this.lastSnap) this.snapGap += (Math.min(1000, now - this.lastSnap) - this.snapGap) * 0.2;
        this.lastSnap = now;
        for (const [sid, x, y, wealth, alliance, skin, flags] of msg.e) {
          const e = this.entities.get(sid);
          if (e) {
            e.px = e.dx; e.py = e.dy; e.t0 = now;
            e.x = x; e.y = y; e.wealth = wealth; e.alliance = alliance; e.skin = skin; e.flags = flags; e.seenAt = now;
          } else this.entities.set(sid, { sid, x, y, dx: x, dy: y, px: x, py: y, t0: now, wealth, alliance, skin, flags, seenAt: now });
        }
        for (const [sid, e] of this.entities) if (now - e.seenAt > 1500) this.entities.delete(sid);
        break;
      }
      case 'neg':
        this.negQueue.push(...msg.list);
        if (this.negQueue.length > 400) this.negQueue.splice(0, this.negQueue.length - 400);
        break;
      case 'self': {
        const patch: Partial<State> = { self: msg.state };
        const now = Date.now();
        if (now - this.lastHistoryPush > 15000) {
          this.lastHistoryPush = now;
          patch.history = [...this.state.history, { t: now / 1000, wealth: msg.state.wealth }].slice(-2000);
        }
        this.set(patch);
        break;
      }
      case 'mine':
        this.set({ mine: msg.list });
        break;
      case 'alliances':
        this.set({ alliances: msg.list });
        break;
      case 'leaderboard':
        this.set({ leaderboard: msg.top });
        break;
      case 'inspect':
        if (msg.id === this.state.selectedId) this.set({ inspect: msg });
        break;
    }
  }
}

export const store = new GameStore();

export function useGame<T>(sel: (s: State) => T): T {
  return useSyncExternalStore(store.subscribe, () => sel(store.state));
}
