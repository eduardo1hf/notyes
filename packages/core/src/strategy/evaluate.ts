import type { Rng } from '../rng';
import { coopRate, type Memory } from '../reputation';
import { isBlock, type Action, type Cmp, type Condition, type Move, type Rule } from './types';

/** Tudo que uma estratégia pode "ver" no momento da negociação. */
export interface DecisionContext {
  myWealth: number;
  theirWealth: number;
  allied: boolean;
  iHaveAlliance: boolean;
  theyHaveAlliance: boolean;
  /** Minha memória sobre este adversário (undefined = nunca negociamos). */
  memory: Memory | undefined;
}

function compare(a: number, op: Cmp, b: number): boolean {
  switch (op) {
    case 'lt': return a < b;
    case 'lte': return a <= b;
    case 'gt': return a > b;
    case 'gte': return a >= b;
    case 'eq': return Math.abs(a - b) < 1e-9;
  }
}

export function evalCondition(c: Condition, ctx: DecisionContext, rng: Rng): boolean {
  const m = ctx.memory;
  const met = !!m && m.n > 0;
  switch (c.type) {
    case 'always': return true;
    case 'chance': return rng.next() < c.p;
    case 'allied': return ctx.allied;
    case 'theyHaveAlliance': return ctx.theyHaveAlliance;
    case 'iHaveAlliance': return ctx.iHaveAlliance;
    case 'neverMet': return !met;
    case 'interactions': return compare(m?.n ?? 0, c.op, c.value);
    case 'theirLastMove': return met && m!.lastTheirs === (c.move === 'cooperate' ? 'C' : 'D');
    case 'myLastMove': return met && m!.lastMine === (c.move === 'cooperate' ? 'C' : 'D');
    case 'everBetrayedMe': return met && m!.defect > 0;
    case 'betrayedRecently': {
      if (!met) return false;
      const recent = m!.recent.slice(-c.last);
      let d = 0;
      for (const ch of recent) if (ch === 'D') d++;
      return d >= c.atLeast;
    }
    case 'coopRate': {
      const r = coopRate(m);
      return r !== null && compare(r, c.op, c.value);
    }
    case 'relationBalance': return met && compare(m!.balance, c.op, c.value);
    case 'myWealth': return compare(ctx.myWealth, c.op, c.value);
    case 'theirWealth': return compare(ctx.theirWealth, c.op, c.value);
    case 'wealthRatio': {
      const ratio = ctx.theirWealth / Math.max(ctx.myWealth, 0.01);
      return compare(ratio, c.op, c.value);
    }
    case 'and':
      for (const x of c.all) if (!evalCondition(x, ctx, rng)) return false;
      return true;
    case 'or':
      for (const x of c.any) if (evalCondition(x, ctx, rng)) return true;
      return false;
    case 'not': return !evalCondition(c.cond, ctx, rng);
  }
}

export function runAction(a: Action, rng: Rng): Move {
  if (a.chance === undefined) return a.do;
  return rng.next() < a.chance ? a.do : (a.else ?? 'cooperate');
}

export interface Decision {
  move: Move;
  /** Caminho da regra que decidiu (ex.: [2] ou [1,0]); vazio = "senão" geral. */
  path: number[];
}

function evalRules(rules: Rule[], otherwise: Action, ctx: DecisionContext, rng: Rng, path: number[]): Decision {
  for (let i = 0; i < rules.length; i++) {
    const r = rules[i];
    if (r.enabled === false) continue;
    if (evalCondition(r.if, ctx, rng)) {
      if (isBlock(r.then)) return evalRules(r.then.rules, r.then.otherwise, ctx, rng, [...path, i]);
      return { move: runAction(r.then, rng), path: [...path, i] };
    }
  }
  return { move: runAction(otherwise, rng), path };
}

/** Executa a estratégia: primeira regra verdadeira (de cima para baixo) decide. */
export function decide(s: { rules: Rule[]; otherwise: Action }, ctx: DecisionContext, rng: Rng): Decision {
  return evalRules(s.rules, s.otherwise, ctx, rng, []);
}
