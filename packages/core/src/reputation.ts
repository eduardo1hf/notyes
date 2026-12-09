/**
 * Reputação individual e relativa ao observador. Não existe reputação global:
 * cada personagem guarda sua própria memória de cada adversário.
 */
export type SimpleMove = 'C' | 'D';

export interface Memory {
  /** Negociações efetivas (sem recusas). */
  n: number;
  coop: number;
  defect: number;
  refusals: number;
  lastTheirs: SimpleMove | null;
  lastMine: SimpleMove | null;
  /** Últimas decisões dele (mais recente no fim), até RECENT_LEN. */
  recent: string;
  /** Ganhos e perdas acumulados nesta relação (do ponto de vista do observador). */
  balance: number;
  firstAt: number;
  lastAt: number;
}

export const RECENT_LEN = 12;

export function emptyMemory(t: number): Memory {
  return { n: 0, coop: 0, defect: 0, refusals: 0, lastTheirs: null, lastMine: null, recent: '', balance: 0, firstAt: t, lastAt: t };
}

export function coopRate(m: Memory | undefined): number | null {
  if (!m || m.n === 0) return null;
  return (m.coop / m.n) * 100;
}

export class RelationStore {
  private map = new Map<string, Map<string, Memory>>();
  /** Pares (observador|alvo) alterados desde o último flush de persistência. */
  readonly dirty = new Set<string>();

  get(observer: string, target: string): Memory | undefined {
    return this.map.get(observer)?.get(target);
  }

  set(observer: string, target: string, m: Memory) {
    let inner = this.map.get(observer);
    if (!inner) {
      inner = new Map();
      this.map.set(observer, inner);
    }
    inner.set(target, m);
  }

  private ensure(observer: string, target: string, t: number): Memory {
    let m = this.get(observer, target);
    if (!m) {
      m = emptyMemory(t);
      this.set(observer, target, m);
    }
    return m;
  }

  record(observer: string, target: string, mine: SimpleMove, theirs: SimpleMove, delta: number, t: number) {
    const m = this.ensure(observer, target, t);
    m.n++;
    if (theirs === 'C') m.coop++;
    else m.defect++;
    m.lastTheirs = theirs;
    m.lastMine = mine;
    m.recent = (m.recent + theirs).slice(-RECENT_LEN);
    m.balance += delta;
    m.lastAt = t;
    this.dirty.add(observer + '|' + target);
  }

  recordRefusal(observer: string, target: string, t: number) {
    const m = this.ensure(observer, target, t);
    m.refusals++;
    m.lastAt = t;
    this.dirty.add(observer + '|' + target);
  }

  /** Todas as memórias de um observador. */
  of(observer: string): Map<string, Memory> {
    return this.map.get(observer) ?? new Map();
  }

  deleteObserver(observer: string) {
    this.map.delete(observer);
  }

  size(): number {
    let s = 0;
    for (const inner of this.map.values()) s += inner.size;
    return s;
  }
}
