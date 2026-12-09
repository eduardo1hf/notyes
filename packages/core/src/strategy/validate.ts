import type { Action, Condition, Rule, RuleBlock, Strategy } from './types';

export const STRATEGY_LIMITS = { maxDepth: 6, maxNodes: 120, maxRulesPerBlock: 30, maxNameLen: 40, maxLabelLen: 60, maxPythonLines: 100, maxPythonChars: 8000 };

const MOVES = new Set(['cooperate', 'defect', 'refuse']);
const SIMPLE = new Set(['cooperate', 'defect']);
const CMPS = new Set(['lt', 'lte', 'gt', 'gte', 'eq']);

export class StrategyError extends Error {}

/**
 * Valida (e normaliza) uma estratégia vinda do cliente. Rejeita qualquer campo
 * desconhecido, valores fora de faixa e árvores grandes demais.
 * Retorna uma cópia limpa: nunca confie no objeto original.
 */
export function validateStrategy(input: unknown): Strategy {
  let nodes = 0;
  const bump = () => {
    if (++nodes > STRATEGY_LIMITS.maxNodes) throw new StrategyError(`Estratégia grande demais (máx. ${STRATEGY_LIMITS.maxNodes} blocos)`);
  };
  const obj = (x: unknown, where: string): Record<string, unknown> => {
    if (typeof x !== 'object' || x === null || Array.isArray(x)) throw new StrategyError(`${where}: esperado objeto`);
    return x as Record<string, unknown>;
  };
  const allowKeys = (o: Record<string, unknown>, keys: string[], where: string) => {
    for (const k of Object.keys(o)) if (!keys.includes(k)) throw new StrategyError(`${where}: campo desconhecido "${k}"`);
  };
  const num = (x: unknown, min: number, max: number, where: string, int = false): number => {
    if (typeof x !== 'number' || !Number.isFinite(x) || x < min || x > max || (int && !Number.isInteger(x)))
      throw new StrategyError(`${where}: número entre ${min} e ${max} esperado`);
    return x;
  };

  const action = (x: unknown, where: string): Action => {
    bump();
    const o = obj(x, where);
    allowKeys(o, ['do', 'chance', 'else'], where);
    if (!MOVES.has(o.do as string)) throw new StrategyError(`${where}: ação inválida`);
    const a: Action = { do: o.do as Action['do'] };
    if (o.chance !== undefined) {
      a.chance = num(o.chance, 0, 1, `${where}.chance`);
      if (!MOVES.has(o.else as string)) throw new StrategyError(`${where}: "senão" inválido`);
      a.else = o.else as Action['do'];
    } else if (o.else !== undefined) throw new StrategyError(`${where}: "else" exige "chance"`);
    return a;
  };

  const cond = (x: unknown, depth: number, where: string): Condition => {
    bump();
    if (depth > STRATEGY_LIMITS.maxDepth) throw new StrategyError('Condições aninhadas demais');
    const o = obj(x, where);
    const t = o.type;
    const cmp = (): { op: any; value: number } => {
      if (!CMPS.has(o.op as string)) throw new StrategyError(`${where}: comparação inválida`);
      return { op: o.op, value: 0 };
    };
    switch (t) {
      case 'always':
      case 'allied':
      case 'theyHaveAlliance':
      case 'iHaveAlliance':
      case 'neverMet':
      case 'everBetrayedMe':
        allowKeys(o, ['type'], where);
        return { type: t } as Condition;
      case 'chance':
        allowKeys(o, ['type', 'p'], where);
        return { type: 'chance', p: num(o.p, 0, 1, `${where}.p`) };
      case 'theirLastMove':
      case 'myLastMove':
        allowKeys(o, ['type', 'move'], where);
        if (!SIMPLE.has(o.move as string)) throw new StrategyError(`${where}: decisão inválida`);
        return { type: t, move: o.move as 'cooperate' | 'defect' };
      case 'betrayedRecently':
        allowKeys(o, ['type', 'last', 'atLeast'], where);
        {
          const last = num(o.last, 1, 12, `${where}.last`, true);
          const atLeast = num(o.atLeast, 1, last, `${where}.atLeast`, true);
          return { type: t, last, atLeast };
        }
      case 'interactions':
        allowKeys(o, ['type', 'op', 'value'], where);
        return { type: t, op: cmp().op, value: num(o.value, 0, 1e6, `${where}.value`) };
      case 'coopRate':
        allowKeys(o, ['type', 'op', 'value'], where);
        return { type: t, op: cmp().op, value: num(o.value, 0, 100, `${where}.value`) };
      case 'relationBalance':
        allowKeys(o, ['type', 'op', 'value'], where);
        return { type: t, op: cmp().op, value: num(o.value, -1e6, 1e6, `${where}.value`) };
      case 'myWealth':
      case 'theirWealth':
        allowKeys(o, ['type', 'op', 'value'], where);
        return { type: t, op: cmp().op, value: num(o.value, 0, 1e9, `${where}.value`) };
      case 'wealthRatio':
        allowKeys(o, ['type', 'op', 'value'], where);
        return { type: t, op: cmp().op, value: num(o.value, 0, 1e6, `${where}.value`) };
      case 'and':
      case 'or': {
        const key = t === 'and' ? 'all' : 'any';
        allowKeys(o, ['type', key], where);
        const arr = o[key];
        if (!Array.isArray(arr) || arr.length < 1 || arr.length > 10) throw new StrategyError(`${where}: 1 a 10 condições`);
        const list = arr.map((c, i) => cond(c, depth + 1, `${where}.${key}[${i}]`));
        return t === 'and' ? { type: 'and', all: list } : { type: 'or', any: list };
      }
      case 'not':
        allowKeys(o, ['type', 'cond'], where);
        return { type: 'not', cond: cond(o.cond, depth + 1, `${where}.cond`) };
      default:
        throw new StrategyError(`${where}: condição desconhecida "${String(t)}"`);
    }
  };

  const rules = (x: unknown, depth: number, where: string): Rule[] => {
    if (!Array.isArray(x)) throw new StrategyError(`${where}: lista de regras esperada`);
    if (x.length > STRATEGY_LIMITS.maxRulesPerBlock) throw new StrategyError(`${where}: regras demais`);
    return x.map((r, i) => rule(r, depth, `${where}[${i}]`));
  };

  const rule = (x: unknown, depth: number, where: string): Rule => {
    bump();
    if (depth > STRATEGY_LIMITS.maxDepth) throw new StrategyError('Regras aninhadas demais');
    const o = obj(x, where);
    allowKeys(o, ['if', 'then', 'enabled', 'label'], where);
    const r: Rule = { if: cond(o.if, depth + 1, `${where}.if`), then: undefined as any };
    const th = obj(o.then, `${where}.then`);
    if ('rules' in th) {
      allowKeys(th, ['rules', 'otherwise'], `${where}.then`);
      const b: RuleBlock = { rules: rules(th.rules, depth + 1, `${where}.then.rules`), otherwise: action(th.otherwise, `${where}.then.otherwise`) };
      r.then = b;
    } else r.then = action(th, `${where}.then`);
    if (o.enabled !== undefined) {
      if (typeof o.enabled !== 'boolean') throw new StrategyError(`${where}.enabled: booleano`);
      r.enabled = o.enabled;
    }
    if (o.label !== undefined) {
      if (typeof o.label !== 'string') throw new StrategyError(`${where}.label: texto`);
      r.label = o.label.slice(0, STRATEGY_LIMITS.maxLabelLen);
    }
    return r;
  };

  const root = obj(input, 'estratégia');
  allowKeys(root, ['name', 'rules', 'otherwise', 'python'], 'estratégia');
  const name = typeof root.name === 'string' ? root.name.trim().slice(0, STRATEGY_LIMITS.maxNameLen) : '';
  const out: Strategy = {
    name: name || 'Sem nome',
    rules: rules(root.rules ?? [], 0, 'regras'),
    otherwise: action(root.otherwise ?? { do: 'cooperate' }, 'senão'),
  };
  if (root.python !== undefined) {
    if (typeof root.python !== 'string') throw new StrategyError('python: texto esperado');
    const code = root.python.replace(/\r\n?/g, '\n').replace(/\s+$/, '');
    if (code.length > STRATEGY_LIMITS.maxPythonChars) throw new StrategyError(`Script grande demais (máx. ${STRATEGY_LIMITS.maxPythonChars} caracteres)`);
    if (code.split('\n').length > STRATEGY_LIMITS.maxPythonLines) throw new StrategyError(`Script com mais de ${STRATEGY_LIMITS.maxPythonLines} linhas`);
    if (!/^def\s+decidir\s*\(/m.test(code)) throw new StrategyError('O script precisa definir a função decidir(eu, outro, memoria)');
    out.python = code;
  }
  return out;
}
