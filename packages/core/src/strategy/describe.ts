import type { Action, Cmp, Condition, Move, Rule, Strategy } from './types';
import { isBlock } from './types';

const MOVE_PT: Record<Move, string> = { cooperate: 'Cooperar', defect: 'Trair', refuse: 'Recusar' };
const CMP_PT: Record<Cmp, string> = { lt: 'menor que', lte: 'até', gt: 'maior que', gte: 'pelo menos', eq: 'igual a' };

export function describeMove(m: Move): string {
  return MOVE_PT[m];
}

export function describeAction(a: Action): string {
  if (a.chance === undefined) return MOVE_PT[a.do];
  return `${MOVE_PT[a.do]} com ${Math.round(a.chance * 100)}% de chance (senão ${MOVE_PT[a.else ?? 'cooperate'].toLowerCase()})`;
}

const fmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(2));

export function describeCondition(c: Condition): string {
  switch (c.type) {
    case 'always': return 'sempre';
    case 'chance': return `por sorte (${Math.round(c.p * 100)}%)`;
    case 'allied': return 'ele é da minha aliança';
    case 'theyHaveAlliance': return 'ele tem aliança';
    case 'iHaveAlliance': return 'eu tenho aliança';
    case 'neverMet': return 'nunca negociei com ele';
    case 'interactions': return `já negociamos ${CMP_PT[c.op]} ${fmt(c.value)} vezes`;
    case 'theirLastMove': return `da última vez ele ${c.move === 'cooperate' ? 'cooperou' : 'me traiu'}`;
    case 'myLastMove': return `da última vez eu ${c.move === 'cooperate' ? 'cooperei' : 'traí'}`;
    case 'everBetrayedMe': return 'ele já me traiu alguma vez';
    case 'betrayedRecently': return `ele me traiu ${c.atLeast}+ vezes nas últimas ${c.last}`;
    case 'coopRate': return `ele coopera ${CMP_PT[c.op]} ${fmt(c.value)}% das vezes comigo`;
    case 'relationBalance': return `meu saldo com ele é ${CMP_PT[c.op]} ${fmt(c.value)}`;
    case 'myWealth': return `minha riqueza é ${CMP_PT[c.op]} ${fmt(c.value)}`;
    case 'theirWealth': return `a riqueza dele é ${CMP_PT[c.op]} ${fmt(c.value)}`;
    case 'wealthRatio': return `ele tem ${CMP_PT[c.op]} ${fmt(c.value)}× a minha riqueza`;
    case 'and': return c.all.map(describeCondition).join(' E ');
    case 'or': return '(' + c.any.map(describeCondition).join(' OU ') + ')';
    case 'not': return `NÃO (${describeCondition(c.cond)})`;
  }
}

function describeRules(rules: Rule[], otherwise: Action, indent: string): string[] {
  const out: string[] = [];
  let first = true;
  for (const r of rules) {
    if (r.enabled === false) continue;
    const kw = first ? 'SE' : 'SENÃO, SE';
    first = false;
    if (isBlock(r.then)) {
      out.push(`${indent}${kw} ${describeCondition(r.if)}:`);
      out.push(...describeRules(r.then.rules, r.then.otherwise, indent + '    '));
    } else out.push(`${indent}${kw} ${describeCondition(r.if)}: ${describeAction(r.then)}.`);
  }
  out.push(`${indent}${first ? 'SEMPRE' : 'SENÃO'}: ${describeAction(otherwise)}.`);
  return out;
}

/** Texto legível da estratégia inteira (pré-visualização no editor). */
export function describeStrategy(s: Strategy): string {
  return describeRules(s.rules, s.otherwise, '').join('\n');
}
