export type Move = 'cooperate' | 'defect' | 'refuse';
export type Cmp = 'lt' | 'lte' | 'gt' | 'gte' | 'eq';

export interface Action {
  do: Move;
  /** Probabilidade (0..1) de executar `do`; caso contrário executa `else`. */
  chance?: number;
  else?: Move;
}

export type Condition =
  | { type: 'always' }
  | { type: 'chance'; p: number }
  | { type: 'allied' }
  | { type: 'theyHaveAlliance' }
  | { type: 'iHaveAlliance' }
  | { type: 'neverMet' }
  | { type: 'interactions'; op: Cmp; value: number }
  | { type: 'theirLastMove'; move: 'cooperate' | 'defect' }
  | { type: 'myLastMove'; move: 'cooperate' | 'defect' }
  | { type: 'everBetrayedMe' }
  | { type: 'betrayedRecently'; last: number; atLeast: number }
  | { type: 'coopRate'; op: Cmp; value: number }
  | { type: 'relationBalance'; op: Cmp; value: number }
  | { type: 'myWealth'; op: Cmp; value: number }
  | { type: 'theirWealth'; op: Cmp; value: number }
  | { type: 'wealthRatio'; op: Cmp; value: number }
  | { type: 'and'; all: Condition[] }
  | { type: 'or'; any: Condition[] }
  | { type: 'not'; cond: Condition };

export type ConditionType = Condition['type'];

export interface RuleBlock {
  rules: Rule[];
  otherwise: Action;
}

export interface Rule {
  if: Condition;
  then: Action | RuleBlock;
  enabled?: boolean;
  label?: string;
}

export interface Strategy {
  name: string;
  rules: Rule[];
  otherwise: Action;
  /**
   * Opcional: script Python (até 100 linhas) com uma função decidir(eu, outro, memoria).
   * Roda só no navegador (modo demonstração). Se falhar ou demorar, vale "otherwise".
   */
  python?: string;
}

export function isBlock(x: Action | RuleBlock): x is RuleBlock {
  return (x as RuleBlock).rules !== undefined;
}
