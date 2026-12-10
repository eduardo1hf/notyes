import { isBlock, type Action, type Condition, type Rule, type Strategy } from '@pacto/core';

const OP: Record<string, string> = { lt: '<', lte: '<=', gt: '>', gte: '>=', eq: '==' };
const WORD = { cooperate: 'cooperar', defect: 'trair', refuse: 'recusar' } as const;
const L = (m: 'cooperate' | 'defect') => (m === 'cooperate' ? 'C' : 'T');

function cond(c: Condition): string {
  switch (c.type) {
    case 'always': return 'True';
    case 'chance': return `random.random() < ${c.p}`;
    case 'allied': return 'outro.aliado';
    case 'theyHaveAlliance': return 'outro.tem_alianca';
    case 'iHaveAlliance': return 'eu.tem_alianca';
    case 'neverMet': return 'memoria.negociacoes == 0';
    case 'interactions': return `memoria.negociacoes ${OP[c.op]} ${c.value}`;
    case 'theirLastMove': return `memoria.ultima_dele == "${L(c.move)}"`;
    case 'myLastMove': return `memoria.minha_ultima == "${L(c.move)}"`;
    case 'everBetrayedMe': return 'memoria.traiu > 0';
    case 'betrayedRecently': return `memoria.historico[-${c.last}:].count("T") >= ${c.atLeast}`;
    case 'coopRate': return `(memoria.negociacoes > 0 and 100 * memoria.cooperou / memoria.negociacoes ${OP[c.op]} ${c.value})`;
    case 'relationBalance': return `(memoria.negociacoes > 0 and memoria.saldo ${OP[c.op]} ${c.value})`;
    case 'myWealth': return `eu.riqueza ${OP[c.op]} ${c.value}`;
    case 'theirWealth': return `outro.riqueza ${OP[c.op]} ${c.value}`;
    case 'wealthRatio': return `outro.riqueza / max(eu.riqueza, 0.01) ${OP[c.op]} ${c.value}`;
    case 'and': return '(' + c.all.map(cond).join(' and ') + ')';
    case 'or': return '(' + c.any.map(cond).join(' or ') + ')';
    case 'not': return `not (${cond(c.cond)})`;
  }
}

function action(a: Action): string {
  if (a.chance === undefined) return `return "${WORD[a.do]}"`;
  return `return "${WORD[a.do]}" if random.random() < ${a.chance} else "${WORD[a.else ?? 'cooperate']}"`;
}

function block(rules: Rule[], otherwise: Action, ind: string, out: string[]) {
  for (const r of rules) {
    if (r.enabled === false) continue;
    out.push(`${ind}if ${cond(r.if)}:`);
    if (isBlock(r.then)) block(r.then.rules, r.then.otherwise, ind + '    ', out);
    else out.push(`${ind}    ${action(r.then)}`);
  }
  out.push(`${ind}${action(otherwise)}`);
}

/** A mesma estratégia, escrita como a função Python que o jogo aceita. */
export function toPython(s: Strategy): string {
  const body: string[] = [];
  block(s.rules, s.otherwise, '    ', body);
  const code = body.join('\n');
  return `${code.includes('random.') ? 'import random\n\n' : ''}# ${s.name}\ndef decidir(eu, outro, memoria):\n${code}\n`;
}
