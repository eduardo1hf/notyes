import { readFileSync, readdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import type { GameConfig, Memory, NegotiationEvent, Strategy } from '@pacto/core';
import { DuplicateError, type AllianceRow, type AuditRow, type PlayerRow, type PlayerUpdate, type Repository } from './repo';

function migrationsDir(): string {
  const here = dirname(fileURLToPath(import.meta.url));
  for (const c of [resolve(here, 'migrations'), resolve(here, '../../migrations'), resolve(here, '../migrations')]) {
    try {
      readdirSync(c);
      return c;
    } catch {}
  }
  throw new Error('pasta migrations não encontrada');
}

const toPlayer = (r: any): PlayerRow => ({
  id: r.id,
  username: r.username,
  passwordHash: r.password_hash,
  isBot: r.is_bot,
  isAdmin: r.is_admin,
  wealth: Number(r.wealth),
  seedLocked: r.seed_locked,
  frozen: r.frozen,
  stats: { coop: 0, defect: 0, refuse: 0, negotiations: 0, ...(r.stats ?? {}) },
  cosmetics: r.cosmetics ?? {},
  createdAt: new Date(r.created_at).getTime(),
  lastSeen: new Date(r.last_seen).getTime(),
  strategy: r.strategy ?? null,
});

export class PgRepository implements Repository {
  private pool: pg.Pool;
  constructor(url: string) {
    this.pool = new pg.Pool({ connectionString: url, max: 10 });
  }

  async migrate() {
    const dir = migrationsDir();
    await this.pool.query('CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY, at TIMESTAMPTZ NOT NULL DEFAULT now())');
    const done = new Set((await this.pool.query('SELECT name FROM schema_migrations')).rows.map((r) => r.name));
    for (const f of readdirSync(dir).filter((x) => x.endsWith('.sql')).sort()) {
      if (done.has(f)) continue;
      const client = await this.pool.connect();
      try {
        await client.query('BEGIN');
        await client.query(readFileSync(resolve(dir, f), 'utf8'));
        await client.query('INSERT INTO schema_migrations(name) VALUES ($1)', [f]);
        await client.query('COMMIT');
      } catch (e) {
        await client.query('ROLLBACK');
        throw e;
      } finally {
        client.release();
      }
    }
  }

  async close() {
    await this.pool.end();
  }

  async createPlayer(p: PlayerRow) {
    try {
      await this.pool.query(
        `INSERT INTO players (id, username, password_hash, is_bot, is_admin, wealth, seed_locked, frozen, stats, cosmetics, created_at, last_seen)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,to_timestamp($11/1000.0),to_timestamp($12/1000.0))`,
        [p.id, p.username, p.passwordHash, p.isBot, p.isAdmin, p.wealth, p.seedLocked, p.frozen, p.stats, p.cosmetics, p.createdAt, p.lastSeen],
      );
      if (p.strategy) await this.saveStrategy(p.id, p.strategy);
    } catch (e: any) {
      if (e.code === '23505') throw new DuplicateError('username');
      throw e;
    }
  }

  async findPlayerByUsername(username: string) {
    const r = await this.pool.query(
      'SELECT p.*, s.strategy FROM players p LEFT JOIN strategies s ON s.player_id = p.id WHERE lower(p.username) = lower($1)',
      [username],
    );
    return r.rows[0] ? toPlayer(r.rows[0]) : null;
  }

  async loadPlayers() {
    const r = await this.pool.query('SELECT p.*, s.strategy FROM players p LEFT JOIN strategies s ON s.player_id = p.id');
    return r.rows.map(toPlayer);
  }

  async updatePlayers(rows: PlayerUpdate[]) {
    if (!rows.length) return;
    await this.pool.query(
      `UPDATE players p SET wealth = u.wealth, seed_locked = u.seed_locked, frozen = u.frozen, stats = u.stats,
         last_seen = COALESCE(to_timestamp(u.last_seen/1000.0), p.last_seen)
       FROM jsonb_to_recordset($1::jsonb) AS u(id text, wealth float8, seed_locked bool, frozen bool, stats jsonb, last_seen float8)
       WHERE p.id = u.id`,
      [JSON.stringify(rows.map((r) => ({ id: r.id, wealth: r.wealth, seed_locked: r.seedLocked, frozen: r.frozen, stats: r.stats, last_seen: r.lastSeen ?? null })))],
    );
  }

  async setAdmin(id: string, isAdmin: boolean) {
    await this.pool.query('UPDATE players SET is_admin = $2 WHERE id = $1', [id, isAdmin]);
  }

  async saveStrategy(playerId: string, s: Strategy) {
    await this.pool.query(
      `INSERT INTO strategies (player_id, strategy, updated_at) VALUES ($1, $2, now())
       ON CONFLICT (player_id) DO UPDATE SET strategy = EXCLUDED.strategy, updated_at = now()`,
      [playerId, JSON.stringify(s)],
    );
  }

  async saveCosmetics(playerId: string, cosmetics: { skin?: number }) {
    await this.pool.query('UPDATE players SET cosmetics = $2 WHERE id = $1', [playerId, cosmetics]);
  }

  async createSession(tokenHash: string, playerId: string, expiresAt: number) {
    await this.pool.query('INSERT INTO sessions (token_hash, player_id, expires_at) VALUES ($1,$2,to_timestamp($3/1000.0))', [tokenHash, playerId, expiresAt]);
  }
  async findSession(tokenHash: string) {
    const r = await this.pool.query('SELECT player_id FROM sessions WHERE token_hash = $1 AND expires_at > now()', [tokenHash]);
    return r.rows[0]?.player_id ?? null;
  }
  async deleteSessionsOf(playerId: string) {
    await this.pool.query('DELETE FROM sessions WHERE player_id = $1', [playerId]);
  }
  async claimAccount(playerId: string, username: string, passwordHash: string) {
    try {
      await this.pool.query('UPDATE players SET username = $2, password_hash = $3 WHERE id = $1', [playerId, username, passwordHash]);
    } catch (e: any) {
      if (e.code === '23505') throw new DuplicateError('username');
      throw e;
    }
  }
  async setPassword(playerId: string, passwordHash: string) {
    await this.pool.query('UPDATE players SET password_hash = $2 WHERE id = $1', [playerId, passwordHash]);
  }
  async deleteSession(tokenHash: string) {
    await this.pool.query('DELETE FROM sessions WHERE token_hash = $1', [tokenHash]);
  }

  async loadRelations() {
    const r = await this.pool.query('SELECT observer_id, target_id, memory FROM relations');
    return r.rows.map((x) => ({ observer: x.observer_id, target: x.target_id, memory: x.memory as Memory }));
  }
  async upsertRelations(rows: { observer: string; target: string; memory: Memory }[]) {
    for (let i = 0; i < rows.length; i += 1000) {
      const chunk = rows.slice(i, i + 1000);
      await this.pool.query(
        `INSERT INTO relations (observer_id, target_id, memory)
         SELECT u.o, u.t, u.m FROM jsonb_to_recordset($1::jsonb) AS u(o text, t text, m jsonb)
         ON CONFLICT (observer_id, target_id) DO UPDATE SET memory = EXCLUDED.memory`,
        [JSON.stringify(chunk.map((r) => ({ o: r.observer, t: r.target, m: r.memory })))],
      );
    }
  }

  async insertNegotiations(events: NegotiationEvent[]) {
    for (let i = 0; i < events.length; i += 1000) {
      const chunk = events.slice(i, i + 1000);
      await this.pool.query(
        `INSERT INTO negotiations (t, a_id, b_id, move_a, move_b, delta_a, delta_b, wealth_a, wealth_b, minted, transferred, burned)
         SELECT u.t, u.a, u.b, u.ma, u.mb, u.da, u.db, u.wa, u.wb, u.minted, u.transferred, u.burned
         FROM jsonb_to_recordset($1::jsonb) AS u(t float8, a text, b text, ma text, mb text, da float8, db float8, wa float8, wb float8, minted float8, transferred float8, burned float8)`,
        [JSON.stringify(chunk)],
      );
    }
  }

  async recentNegotiations(playerId: string, limit: number) {
    const r = await this.pool.query(
      `(SELECT * FROM negotiations WHERE a_id = $1 ORDER BY t DESC LIMIT $2)
       UNION ALL (SELECT * FROM negotiations WHERE b_id = $1 ORDER BY t DESC LIMIT $2)
       ORDER BY t DESC LIMIT $2`,
      [playerId, limit],
    );
    return r.rows.map((x) => ({
      t: x.t, a: x.a_id, b: x.b_id, ma: x.move_a, mb: x.move_b, da: x.delta_a, db: x.delta_b, wa: x.wealth_a, wb: x.wealth_b,
      minted: x.minted, transferred: x.transferred, burned: x.burned, x: 0, y: 0,
    }));
  }

  async insertWealthHistory(rows: { playerId: string; t: number; wealth: number }[]) {
    if (!rows.length) return;
    await this.pool.query(
      `INSERT INTO wealth_history (player_id, t, wealth)
       SELECT u.p, u.t, u.w FROM jsonb_to_recordset($1::jsonb) AS u(p text, t float8, w float8) ON CONFLICT DO NOTHING`,
      [JSON.stringify(rows.map((r) => ({ p: r.playerId, t: r.t, w: r.wealth })))],
    );
  }
  async wealthHistory(playerId: string, sinceT: number) {
    const r = await this.pool.query('SELECT t, wealth FROM wealth_history WHERE player_id = $1 AND t >= $2 ORDER BY t', [playerId, sinceT]);
    return r.rows.map((x) => ({ t: Number(x.t), wealth: Number(x.wealth) }));
  }

  async loadAlliances() {
    const r = await this.pool.query('SELECT * FROM alliances');
    return r.rows.map((x) => ({
      id: x.id, name: x.name, color: x.color, founderId: x.founder_id, open: x.open, members: x.members, requests: x.requests, createdAt: Number(x.created_at),
    }));
  }
  async saveAlliance(a: AllianceRow) {
    await this.pool.query(
      `INSERT INTO alliances (id, name, color, founder_id, open, members, requests, created_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
       ON CONFLICT (id) DO UPDATE SET name=EXCLUDED.name, color=EXCLUDED.color, founder_id=EXCLUDED.founder_id, open=EXCLUDED.open,
         members=EXCLUDED.members, requests=EXCLUDED.requests`,
      [a.id, a.name, a.color, a.founderId, a.open, JSON.stringify(a.members), JSON.stringify(a.requests), a.createdAt],
    );
  }
  async deleteAlliance(id: string) {
    await this.pool.query('DELETE FROM alliances WHERE id = $1', [id]);
  }

  async audit(kind: string, playerId: string | null, data: unknown = {}) {
    await this.pool.query('INSERT INTO audit_log (kind, player_id, data) VALUES ($1,$2,$3)', [kind, playerId, JSON.stringify(data)]);
  }
  async listAudit(limit: number, kind?: string): Promise<AuditRow[]> {
    const r = kind
      ? await this.pool.query('SELECT * FROM audit_log WHERE kind = $2 ORDER BY id DESC LIMIT $1', [limit, kind])
      : await this.pool.query('SELECT * FROM audit_log ORDER BY id DESC LIMIT $1', [limit]);
    return r.rows.map((x) => ({ id: Number(x.id), at: new Date(x.at).getTime(), kind: x.kind, playerId: x.player_id, data: x.data }));
  }

  async loadConfig() {
    const r = await this.pool.query('SELECT config FROM economy_config ORDER BY id DESC LIMIT 1');
    return (r.rows[0]?.config as GameConfig) ?? null;
  }
  async saveConfig(c: GameConfig, changedBy: string | null) {
    await this.pool.query('INSERT INTO economy_config (config, changed_by) VALUES ($1,$2)', [JSON.stringify(c), changedBy]);
  }
}
