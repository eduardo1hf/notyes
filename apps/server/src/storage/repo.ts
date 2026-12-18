import type { GameConfig, Memory, NegotiationEvent, Strategy } from '@pacto/core';

export interface PlayerRow {
  id: string;
  username: string;
  passwordHash: string;
  isBot: boolean;
  isAdmin: boolean;
  wealth: number;
  seedLocked: boolean;
  frozen: boolean;
  stats: { coop: number; defect: number; refuse: number; negotiations: number };
  cosmetics: { skin?: number };
  createdAt: number; // epoch ms
  lastSeen: number; // epoch ms
  strategy: Strategy | null;
}

export interface PlayerUpdate {
  id: string;
  wealth: number;
  seedLocked: boolean;
  frozen: boolean;
  stats: PlayerRow['stats'];
  lastSeen?: number;
}

export interface AllianceRow {
  id: string;
  name: string;
  color: number;
  founderId: string;
  open: boolean;
  members: string[];
  requests: string[];
  createdAt: number;
}

export interface AuditRow {
  id: number;
  at: number;
  kind: string;
  playerId: string | null;
  data: unknown;
}

export class DuplicateError extends Error {}

/** Persistência. Implementações: PostgreSQL (produção) e memória (testes/dev). */
export interface Repository {
  migrate(): Promise<void>;
  close(): Promise<void>;

  createPlayer(p: PlayerRow): Promise<void>;
  findPlayerByUsername(username: string): Promise<PlayerRow | null>;
  loadPlayers(): Promise<PlayerRow[]>;
  updatePlayers(rows: PlayerUpdate[]): Promise<void>;
  setAdmin(id: string, isAdmin: boolean): Promise<void>;
  saveStrategy(playerId: string, s: Strategy): Promise<void>;
  saveCosmetics(playerId: string, cosmetics: { skin?: number }): Promise<void>;

  createSession(tokenHash: string, playerId: string, expiresAt: number): Promise<void>;
  findSession(tokenHash: string): Promise<string | null>;
  deleteSession(tokenHash: string): Promise<void>;
  deleteSessionsOf(playerId: string): Promise<void>;
  setPassword(playerId: string, passwordHash: string): Promise<void>;
  /** Dá nome e senha a uma conta de visitante. Lança DuplicateError se o nome já existe. */
  claimAccount(playerId: string, username: string, passwordHash: string): Promise<void>;

  loadRelations(): Promise<{ observer: string; target: string; memory: Memory }[]>;
  upsertRelations(rows: { observer: string; target: string; memory: Memory }[]): Promise<void>;

  insertNegotiations(events: NegotiationEvent[]): Promise<void>;
  recentNegotiations(playerId: string, limit: number): Promise<NegotiationEvent[]>;

  insertWealthHistory(rows: { playerId: string; t: number; wealth: number }[]): Promise<void>;
  wealthHistory(playerId: string, sinceT: number): Promise<{ t: number; wealth: number }[]>;

  loadAlliances(): Promise<AllianceRow[]>;
  saveAlliance(a: AllianceRow): Promise<void>;
  deleteAlliance(id: string): Promise<void>;

  audit(kind: string, playerId: string | null, data?: unknown): Promise<void>;
  listAudit(limit: number, kind?: string): Promise<AuditRow[]>;

  loadConfig(): Promise<GameConfig | null>;
  saveConfig(c: GameConfig, changedBy: string | null): Promise<void>;
}
