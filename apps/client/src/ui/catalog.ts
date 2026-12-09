import type { Action, Condition, ConditionType, Move } from '@pacto/core';

export type ParamKind = 'move' | 'op' | 'int' | 'number' | 'percent' | 'prob';
export interface ParamSpec {
  key: string;
  kind: ParamKind;
  min?: number;
  max?: number;
  suffix?: string;
  prefix?: string;
}
export interface CondSpec {
  type: ConditionType;
  emoji: string;
  label: string;
  group: 'Relação' | 'Aliança' | 'Riqueza' | 'Outros';
  params?: ParamSpec[];
  make: () => Condition;
}

export const CONDITIONS: CondSpec[] = [
  { type: 'neverMet', emoji: '❓', label: 'Nunca negociei com ele', group: 'Relação', make: () => ({ type: 'neverMet' }) },
  { type: 'theirLastMove', emoji: '↩️', label: 'Da última vez ele', group: 'Relação', params: [{ key: 'move', kind: 'move' }], make: () => ({ type: 'theirLastMove', move: 'defect' }) },
  { type: 'myLastMove', emoji: '🪞', label: 'Da última vez eu', group: 'Relação', params: [{ key: 'move', kind: 'move' }], make: () => ({ type: 'myLastMove', move: 'cooperate' }) },
  { type: 'everBetrayedMe', emoji: '💔', label: 'Ele já me traiu', group: 'Relação', make: () => ({ type: 'everBetrayedMe' }) },
  { type: 'betrayedRecently', emoji: '🗡️', label: 'Ele me traiu', group: 'Relação', params: [{ key: 'atLeast', kind: 'int', min: 1, max: 12, suffix: 'vezes ou mais nas últimas' }, { key: 'last', kind: 'int', min: 1, max: 12, suffix: 'negociações' }], make: () => ({ type: 'betrayedRecently', last: 2, atLeast: 2 }) },
  { type: 'coopRate', emoji: '⭐', label: 'Ele coopera comigo', group: 'Relação', params: [{ key: 'op', kind: 'op' }, { key: 'value', kind: 'percent', suffix: '% das vezes' }], make: () => ({ type: 'coopRate', op: 'gt', value: 80 }) },
  { type: 'interactions', emoji: '🔁', label: 'Já negociamos', group: 'Relação', params: [{ key: 'op', kind: 'op' }, { key: 'value', kind: 'int', min: 0, max: 1000, suffix: 'vezes' }], make: () => ({ type: 'interactions', op: 'gte', value: 3 }) },
  { type: 'relationBalance', emoji: '⚖️', label: 'Meu saldo com ele é', group: 'Relação', params: [{ key: 'op', kind: 'op' }, { key: 'value', kind: 'number', min: -100000, max: 100000, suffix: 'pontos' }], make: () => ({ type: 'relationBalance', op: 'lt', value: 0 }) },
  { type: 'allied', emoji: '🛡️', label: 'Ele é da minha aliança', group: 'Aliança', make: () => ({ type: 'allied' }) },
  { type: 'theyHaveAlliance', emoji: '🏳️', label: 'Ele tem uma aliança', group: 'Aliança', make: () => ({ type: 'theyHaveAlliance' }) },
  { type: 'iHaveAlliance', emoji: '🚩', label: 'Eu tenho uma aliança', group: 'Aliança', make: () => ({ type: 'iHaveAlliance' }) },
  { type: 'myWealth', emoji: '💰', label: 'Minha riqueza é', group: 'Riqueza', params: [{ key: 'op', kind: 'op' }, { key: 'value', kind: 'number', min: 0, max: 1e9, suffix: 'pontos' }], make: () => ({ type: 'myWealth', op: 'lt', value: 5 }) },
  { type: 'theirWealth', emoji: '💎', label: 'A riqueza dele é', group: 'Riqueza', params: [{ key: 'op', kind: 'op' }, { key: 'value', kind: 'number', min: 0, max: 1e9, suffix: 'pontos' }], make: () => ({ type: 'theirWealth', op: 'gt', value: 100 }) },
  { type: 'wealthRatio', emoji: '📊', label: 'Ele tem', group: 'Riqueza', params: [{ key: 'op', kind: 'op' }, { key: 'value', kind: 'number', min: 0, max: 1e6, suffix: '× a minha riqueza' }], make: () => ({ type: 'wealthRatio', op: 'lt', value: 0.25 }) },
  { type: 'chance', emoji: '🎲', label: 'Por sorte, com', group: 'Outros', params: [{ key: 'p', kind: 'prob', suffix: '% de chance' }], make: () => ({ type: 'chance', p: 0.2 }) },
  { type: 'always', emoji: '✅', label: 'Sempre', group: 'Outros', make: () => ({ type: 'always' }) },
];

export const COND_BY_TYPE = Object.fromEntries(CONDITIONS.map((c) => [c.type, c])) as Record<ConditionType, CondSpec>;

export const OPS: { v: string; label: string }[] = [
  { v: 'gt', label: 'mais que' },
  { v: 'gte', label: 'pelo menos' },
  { v: 'lt', label: 'menos que' },
  { v: 'lte', label: 'no máximo' },
  { v: 'eq', label: 'igual a' },
];

export const MOVES: { v: Move; emoji: string; label: string; cls: string }[] = [
  { v: 'cooperate', emoji: '🤝', label: 'Cooperar', cls: 'coop' },
  { v: 'defect', emoji: '🗡️', label: 'Trair', cls: 'defect' },
  { v: 'refuse', emoji: '✋', label: 'Recusar', cls: 'refuse' },
];

export const newRule = () => ({ if: { type: 'neverMet' } as Condition, then: { do: 'cooperate' } as Action });
