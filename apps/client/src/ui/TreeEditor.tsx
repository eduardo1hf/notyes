import { isBlock, type Action, type Condition, type Move, type Rule, type RuleBlock } from '@pacto/core';
import { ConditionEditor } from './ConditionEditor';
import { newRule } from './catalog';

const WORD: Record<Move, string> = { cooperate: 'cooperar', defect: 'trair', refuse: 'recusar' };
const NEXT: Record<Move, Move> = { cooperate: 'defect', defect: 'refuse', refuse: 'cooperate' };

/** Folha: a jogada. Clicar troca; "perguntar antes" transforma a folha numa nova pergunta. */
function Leaf({ action, onChange, onAsk }: { action: Action; onChange: (a: Action) => void; onAsk?: () => void }) {
  const has = action.chance !== undefined;
  return (
    <div className="leaf-wrap">
      <button className={`leaf ${action.do}`} onClick={() => onChange({ ...action, do: NEXT[action.do] })} title="clique para trocar">{WORD[action.do]}</button>
      {has && (
        <div className="leaf-chance">
          <input className="num" type="number" min={0} max={100} value={Math.round((action.chance ?? 0) * 100)}
            onChange={(e) => onChange({ ...action, chance: Math.min(100, Math.max(0, Number(e.target.value) || 0)) / 100 })} />% · senão{' '}
          <button className={`mw ${action.else ?? 'defect'}`} onClick={() => onChange({ ...action, else: NEXT[action.else ?? 'defect'] })}>{WORD[action.else ?? 'defect']}</button>
        </div>
      )}
      <div className="leaf-tools">
        {onAsk && <button className="tool" onClick={onAsk} title="colocar uma pergunta antes desta jogada">+ pergunta</button>}
        <button className="tool" onClick={() => onChange(has ? { do: action.do } : { do: action.do, chance: 0.7, else: action.do === 'cooperate' ? 'defect' : 'cooperate' })} title="decidir com uma chance">{has ? 'sem %' : '%'}</button>
      </div>
    </div>
  );
}

/**
 * Árvore de decisão. Cada regra é uma pergunta: "sim" leva à jogada (ou a uma sub-árvore),
 * "não" leva à pergunta seguinte. É a mesma estratégia das frases, só desenhada de outro jeito.
 */
export function Tree({ rules, otherwise, onChange, depth = 0 }: { rules: Rule[]; otherwise: Action; onChange: (r: Rule[], o: Action) => void; depth?: number }) {
  const i = rules.findIndex((r) => r.enabled !== false);
  if (i < 0) {
    return <Leaf action={otherwise} onChange={(a) => onChange(rules, a)} onAsk={rules.length < 30 ? () => onChange([...rules, newRule()], otherwise) : undefined} />;
  }
  const r = rules[i];
  const before = rules.slice(0, i), rest = rules.slice(i + 1);
  const setRule = (nr: Rule) => onChange([...before, nr, ...rest], otherwise);
  return (
    <div className="tq">
      <div className="q">
        <ConditionEditor cond={r.if} onChange={(c: Condition) => setRule({ ...r, if: c })} />
        <span className="qm">?</span>
        <button className="tool x" onClick={() => onChange([...before, ...rest], otherwise)} title="tirar esta pergunta (fica o ramo do não)">×</button>
      </div>
      <ul>
        <li>
          <span className="edge yes">sim</span>
          {isBlock(r.then) ? (
            <Tree rules={r.then.rules} otherwise={r.then.otherwise} depth={depth + 1}
              onChange={(rr, oo) => setRule({ ...r, then: rr.length ? ({ rules: rr, otherwise: oo } as RuleBlock) : oo })} />
          ) : (
            <Leaf action={r.then} onChange={(a) => setRule({ ...r, then: a })}
              onAsk={depth < 3 ? () => setRule({ ...r, then: { rules: [newRule()], otherwise: r.then as Action } }) : undefined} />
          )}
        </li>
        <li>
          <span className="edge no">não</span>
          <Tree rules={rest} otherwise={otherwise} depth={depth} onChange={(rr, oo) => onChange([...before, r, ...rr], oo)} />
        </li>
      </ul>
    </div>
  );
}
