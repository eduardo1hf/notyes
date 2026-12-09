import type { Condition } from '@pacto/core';
import { CONDITIONS, COND_BY_TYPE, OPS, type ParamSpec } from './catalog';

interface Props {
  cond: Condition;
  onChange: (c: Condition) => void;
  onRemove?: () => void;
  depth?: number;
}

function ParamInput({ spec, value, onChange }: { spec: ParamSpec; value: any; onChange: (v: any) => void }) {
  switch (spec.kind) {
    case 'move':
      return (
        <select value={value} onChange={(e) => onChange(e.target.value)} className="chip-select">
          <option value="cooperate">cooperou 🤝</option>
          <option value="defect">traiu 🗡️</option>
        </select>
      );
    case 'op':
      return (
        <select value={value} onChange={(e) => onChange(e.target.value)} className="chip-select">
          {OPS.map((o) => <option key={o.v} value={o.v}>{o.label}</option>)}
        </select>
      );
    case 'prob':
      return (
        <span className="param-range">
          <input type="range" min={0} max={100} value={Math.round(value * 100)} onChange={(e) => onChange(Number(e.target.value) / 100)} />
          <b>{Math.round(value * 100)}</b>
        </span>
      );
    case 'percent':
      return (
        <span className="param-range">
          <input type="range" min={0} max={100} value={value} onChange={(e) => onChange(Number(e.target.value))} />
          <b>{value}</b>
        </span>
      );
    default:
      return (
        <input
          type="number"
          className="chip-number"
          value={value}
          min={spec.min}
          max={spec.max}
          step={spec.kind === 'int' ? 1 : 'any'}
          onChange={(e) => {
            const n = Number(e.target.value);
            if (Number.isFinite(n)) onChange(spec.kind === 'int' ? Math.round(n) : n);
          }}
        />
      );
  }
}

/** Editor recursivo de condições com E / OU / NÃO. */
export function ConditionEditor({ cond, onChange, onRemove, depth = 0 }: Props) {
  if (cond.type === 'and' || cond.type === 'or') {
    const list = cond.type === 'and' ? cond.all : cond.any;
    const setList = (l: Condition[]) => {
      if (l.length === 1) return onChange(l[0]);
      onChange(cond.type === 'and' ? { type: 'and', all: l } : { type: 'or', any: l });
    };
    return (
      <div className={`cond-group ${cond.type}`}>
        <div className="cond-group-head">
          <button className={`logic ${cond.type === 'and' ? 'on' : ''}`} onClick={() => onChange({ type: 'and', all: list })} title="Todas as condições precisam ser verdadeiras">E (todas)</button>
          <button className={`logic ${cond.type === 'or' ? 'on' : ''}`} onClick={() => onChange({ type: 'or', any: list })} title="Basta uma condição ser verdadeira">OU (qualquer)</button>
          {onRemove && <button className="icon-btn" onClick={onRemove} title="Remover grupo">✕</button>}
        </div>
        {list.map((c, i) => (
          <div key={i} className="cond-group-item">
            {i > 0 && <span className="logic-word">{cond.type === 'and' ? 'E' : 'OU'}</span>}
            <ConditionEditor
              cond={c}
              depth={depth + 1}
              onChange={(nc) => setList(list.map((x, j) => (j === i ? nc : x)))}
              onRemove={() => setList(list.filter((_, j) => j !== i))}
            />
          </div>
        ))}
        {list.length < 10 && (
          <button className="add-cond" onClick={() => setList([...list, { type: 'neverMet' }])}>+ condição</button>
        )}
      </div>
    );
  }
  if (cond.type === 'not') {
    return (
      <div className="cond-not">
        <button className="logic on not" onClick={() => onChange(cond.cond)} title="Tirar o NÃO">NÃO</button>
        <ConditionEditor cond={cond.cond} depth={depth + 1} onChange={(c) => onChange({ type: 'not', cond: c })} onRemove={onRemove} />
      </div>
    );
  }
  const spec = COND_BY_TYPE[cond.type];
  const groups = ['Relação', 'Aliança', 'Riqueza', 'Outros'] as const;
  return (
    <div className="cond-simple">
      <span className="cond-emoji">{spec.emoji}</span>
      <select
        className="chip-select main"
        value={cond.type}
        onChange={(e) => onChange(COND_BY_TYPE[e.target.value as Condition['type']].make())}
      >
        {groups.map((g) => (
          <optgroup key={g} label={g}>
            {CONDITIONS.filter((c) => c.group === g).map((c) => (
              <option key={c.type} value={c.type}>{c.emoji} {c.label}</option>
            ))}
          </optgroup>
        ))}
      </select>
      {spec.params?.map((p) => (
        <span key={p.key} className="param">
          <ParamInput spec={p} value={(cond as any)[p.key]} onChange={(v) => onChange({ ...(cond as any), [p.key]: v })} />
          {p.suffix && <span className="suffix">{p.suffix}</span>}
        </span>
      ))}
      {depth < 4 && (
        <span className="cond-tools">
          <button className="mini" onClick={() => onChange({ type: 'and', all: [cond, { type: 'allied' }] })} title="Adicionar outra condição que também precisa ser verdadeira">+E</button>
          <button className="mini" onClick={() => onChange({ type: 'or', any: [cond, { type: 'allied' }] })} title="Adicionar uma alternativa">+OU</button>
          <button className="mini" onClick={() => onChange({ type: 'not', cond })} title="Inverter a condição">NÃO</button>
        </span>
      )}
      {onRemove && <button className="icon-btn" onClick={onRemove} title="Remover">✕</button>}
    </div>
  );
}
