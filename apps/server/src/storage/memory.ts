import type { GameConfig, Memory, NegotiationEvent, Strategy } from '@pacto/core';
import { DuplicateError, type AllianceRow, type AuditRow, type PlayerRow, type PlayerUpdate, type Repository } from './repo';

/** Repositório em memória: para testes e desenvolvimento sem banco. */
export class MemoryRepository implements Repository {
  players = new Map<string, PlayerRow>();
  sessions = new Map<string, { playerId: string; expiresAt: number }>();
  relations = new Map<string, { observer: string; target: string; memory: Memory }>();
  negotiations: NegotiationEvent[] = [];
  history: { playerId: string; t: number; wealth: number }[] = [];
  alliances = new Map<string, AllianceRow>();
  auditRows: AuditRow[] = [];
  configs: GameConfig[] = [];

  async migrate() {}
  async close() {}

  async createPlayer(p: PlayerRow) {
    for (const x of this.players.values()) if (x.username.toLowerCase() === p.username.toLowerCase()) throw new DuplicateError('username');
    this.players.set(p.id, structuredClone(p));
  }
  async findPlayerByUsername(u: string) {
    for (const x of this.players.values()) if (x.username.toLowerCase() === u.toLowerCase()) return structuredClone(x);
    return null;
  }
  async loadPlayers() {
    return [...this.players.values()].map((p) => structuredClone(p));
  }
  async updatePlayers(rows: PlayerUpdate[]) {
    for (const r of rows) {
      const p = this.players.get(r.id);
      if (!p) continue;
      Object.assign(p, { wealth: r.wealth, seedLocked: r.seedLocked, frozen: r.frozen, stats: { ...r.stats } });
      if (r.lastSeen) p.lastSeen = r.lastSeen;
    }
  }
  async setAdmin(id: string, isAdmin: boolean) {
    const p = this.players.get(id);
    if (p) p.isAdmin = isAdmin;
  }
  async saveStrategy(id: string, s: Strategy) {
    const p = this.players.get(id);
    if (p) p.strategy = structuredClone(s);
  }
  async saveCosmetics(id: string, cosmetics: { skin?: number }) {
    const p = this.players.get(id);
    if (p) p.cosmetics = { ...cosmetics };
  }
  async createSession(h: string, playerId: string, expiresAt: number) {
    this.sessions.set(h, { playerId, expiresAt });
  }
  async findSession(h: string) {
    const s = this.sessions.get(h);
    return s && s.expiresAt > Date.now() ? s.playerId : null;
  }
  async deleteSessionsOf(playerId: string) {
    for (const [h, s] of this.sessions) if (s.playerId === playerId) this.sessions.delete(h);
  }
  async claimAccount(playerId: string, username: string, passwordHash: string) {
    for (const o of this.players.values()) if (o.id !== playerId && o.username.toLowerCase() === username.toLowerCase()) throw new DuplicateError('username');
    const p = this.players.get(playerId);
    if (p) { p.username = username; p.passwordHash = passwordHash; }
  }
  async setPassword(playerId: string, passwordHash: string) {
    const p = this.players.get(playerId);
    if (p) p.passwordHash = passwordHash;
  }
  async deleteSession(h: string) {
    this.sessions.delete(h);
  }
  async loadRelations() {
    return [...this.relations.values()];
  }
  async upsertRelations(rows: { observer: string; target: string; memory: Memory }[]) {
    for (const r of rows) this.relations.set(r.observer + '|' + r.target, structuredClone(r));
  }
  async insertNegotiations(e: NegotiationEvent[]) {
    this.negotiations.push(...e);
    if (this.negotiations.length > 200000) this.negotiations.splice(0, 100000);
  }
  async recentNegotiations(id: string, limit: number) {
    const out: NegotiationEvent[] = [];
    for (let i = this.negotiations.length - 1; i >= 0 && out.length < limit; i--) {
      const n = this.negotiations[i];
      if (n.a === id || n.b === id) out.push(n);
    }
    return out;
  }
  async insertWealthHistory(rows: { playerId: string; t: number; wealth: number }[]) {
    this.history.push(...rows);
  }
  async wealthHistory(id: string, since: number) {
    return this.history.filter((h) => h.playerId === id && h.t >= since).map(({ t, wealth }) => ({ t, wealth }));
  }
  async loadAlliances() {
    return [...this.alliances.values()].map((a) => structuredClone(a));
  }
  async saveAlliance(a: AllianceRow) {
    this.alliances.set(a.id, structuredClone(a));
  }
  async deleteAlliance(id: string) {
    this.alliances.delete(id);
  }
  async audit(kind: string, playerId: string | null, data: unknown = {}) {
    this.auditRows.push({ id: this.auditRows.length + 1, at: Date.now(), kind, playerId, data });
  }
  async listAudit(limit: number, kind?: string) {
    return this.auditRows.filter((r) => !kind || r.kind === kind).slice(-limit).reverse();
  }
  async loadConfig() {
    return this.configs.length ? structuredClone(this.configs[this.configs.length - 1]) : null;
  }
  async saveConfig(c: GameConfig) {
    this.configs.push(structuredClone(c));
  }
}
