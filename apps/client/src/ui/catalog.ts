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
  { type: 'neverMet', emoji: '', label: 'nunca negociei com ele', group: 'Relação', make: () => ({ type: 'neverMet' }) },
  { type: 'theirLastMove', emoji: '', label: 'da última vez ele', group: 'Relação', params: [{ key: 'move', kind: 'move' }], make: () => ({ type: 'theirLastMove', move: 'defect' }) },
  { type: 'myLastMove', emoji: '', label: 'da última vez eu', group: 'Relação', params: [{ key: 'move', kind: 'move' }], make: () => ({ type: 'myLastMove', move: 'cooperate' }) },
  { type: 'everBetrayedMe', emoji: '', label: 'ele já me traiu', group: 'Relação', make: () => ({ type: 'everBetrayedMe' }) },
  { type: 'betrayedRecently', emoji: '', label: 'ele me traiu', group: 'Relação', params: [{ key: 'atLeast', kind: 'int', min: 1, max: 12, suffix: 'vezes ou mais nas últimas' }, { key: 'last', kind: 'int', min: 1, max: 12, suffix: 'negociações' }], make: () => ({ type: 'betrayedRecently', last: 2, atLeast: 2 }) },
  { type: 'coopRate', emoji: '', label: 'ele coopera comigo', group: 'Relação', params: [{ key: 'op', kind: 'op' }, { key: 'value', kind: 'percent', suffix: '% das vezes' }], make: () => ({ type: 'coopRate', op: 'gt', value: 80 }) },
  { type: 'interactions', emoji: '', label: 'já negociamos', group: 'Relação', params: [{ key: 'op', kind: 'op' }, { key: 'value', kind: 'int', min: 0, max: 1000, suffix: 'vezes' }], make: () => ({ type: 'interactions', op: 'gte', value: 3 }) },
  { type: 'relationBalance', emoji: '', label: 'meu saldo com ele é', group: 'Relação', params: [{ key: 'op', kind: 'op' }, { key: 'value', kind: 'number', min: -100000, max: 100000, suffix: 'pontos' }], make: () => ({ type: 'relationBalance', op: 'lt', value: 0 }) },
  { type: 'allied', emoji: '', label: 'ele é da minha aliança', group: 'Aliança', make: () => ({ type: 'allied' }) },
  { type: 'theyHaveAlliance', emoji: '', label: 'ele tem uma aliança', group: 'Aliança', make: () => ({ type: 'theyHaveAlliance' }) },
  { type: 'iHaveAlliance', emoji: '', label: 'eu tenho uma aliança', group: 'Aliança', make: () => ({ type: 'iHaveAlliance' }) },
  { type: 'myWealth', emoji: '', label: 'minha riqueza é', group: 'Riqueza', params: [{ key: 'op', kind: 'op' }, { key: 'value', kind: 'number', min: 0, max: 1e9, suffix: 'pontos' }], make: () => ({ type: 'myWealth', op: 'lt', value: 5 }) },
  { type: 'theirWealth', emoji: '', label: 'a riqueza dele é', group: 'Riqueza', params: [{ key: 'op', kind: 'op' }, { key: 'value', kind: 'number', min: 0, max: 1e9, suffix: 'pontos' }], make: () => ({ type: 'theirWealth', op: 'gt', value: 100 }) },
  { type: 'wealthRatio', emoji: '', label: 'ele tem', group: 'Riqueza', params: [{ key: 'op', kind: 'op' }, { key: 'value', kind: 'number', min: 0, max: 1e6, suffix: '× a minha riqueza' }], make: () => ({ type: 'wealthRatio', op: 'lt', value: 0.25 }) },
  { type: 'chance', emoji: '', label: 'por sorte, com', group: 'Outros', params: [{ key: 'p', kind: 'prob', suffix: '% de chance' }], make: () => ({ type: 'chance', p: 0.2 }) },
  { type: 'always', emoji: '', label: 'sempre', group: 'Outros', make: () => ({ type: 'always' }) },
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
  { v: 'cooperate', emoji: 'C', label: 'cooperar', cls: 'coop' },
  { v: 'defect', emoji: 'T', label: 'trair', cls: 'defect' },
  { v: 'refuse', emoji: 'R', label: 'recusar', cls: 'refuse' },
];

export const newRule = () => ({ if: { type: 'neverMet' } as Condition, then: { do: 'cooperate' } as Action });
