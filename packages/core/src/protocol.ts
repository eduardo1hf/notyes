/**
 * Protocolo cliente ⇄ servidor (WebSocket, JSON).
 * O cliente nunca envia decisões, saldos ou resultados — apenas intenções de visualização.
 */
import type { Memory } from './reputation';
import type { EventMove } from './world';

export const PROTOCOL_VERSION = 1;

/** [id numérico curto, x, y, riqueza, índice da aliança (-1 = nenhuma), skin, flags] */
export type EntityTuple = [number, number, number, number, number, number, number];
export const FLAG_SELF = 1;
export const FLAG_BOT = 2;
export const FLAG_COOLDOWN = 4;

export interface PublicAgentMeta {
  sid: number;
  id: string;
  name: string;
  bot: boolean;
}

export interface AllianceInfo {
  idx: number;
  id: string;
  name: string;
  color: number;
  open: boolean;
  founderId: string;
  members: string[];
  totalWealth: number;
}

export interface NegotiationView {
  t: number;
  a: number; // sid
  b: number;
  ma: EventMove;
  mb: EventMove;
  da: number;
  db: number;
  x: number;
  y: number;
}

export interface SelfState {
  id: string;
  sid: number;
  name: string;
  wealth: number;
  rank: number;
  population: number;
  allianceId: string | null;
  seedLocked: boolean;
  stats: { coop: number; defect: number; refuse: number; negotiations: number };
}

export interface MyNegotiation {
  t: number;
  otherId: string;
  otherName: string;
  mine: EventMove;
  theirs: EventMove;
  delta: number;
}

export type ServerMsg =
  | { type: 'welcome'; protocol: number; selfId: string; world: { width: number; height: number }; tickMs: number }
  | { type: 'meta'; agents: PublicAgentMeta[]; removed?: number[] }
  | { type: 'snap'; t: number; e: EntityTuple[] }
  | { type: 'neg'; list: NegotiationView[] }
  | { type: 'self'; state: SelfState }
  | { type: 'mine'; list: MyNegotiation[] }
  | { type: 'alliances'; list: AllianceInfo[] }
  | { type: 'inspect'; id: string; name: string; wealth: number; allianceId: string | null; bot: boolean; memory: Memory | null; stats: { negotiations: number } }
  | { type: 'leaderboard'; top: { id: string; name: string; wealth: number; allianceId: string | null }[] }
  | { type: 'error'; message: string }
  | { type: 'pong'; t: number };

export type ClientMsg =
  | { type: 'view'; x: number; y: number; w: number; h: number }
  | { type: 'inspect'; id: string }
  /** Controle manual: direção desejada (normalizada no servidor). release = voltar ao automático. */
  | { type: 'move'; dx: number; dy: number }
  | { type: 'release' }
  | { type: 'ping'; t: number };
