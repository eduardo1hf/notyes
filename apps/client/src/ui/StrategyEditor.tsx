import { useMemo, useState } from 'react';
import {
  DEFAULT_CONFIG, PRESETS, RelationStore, World, cloneConfig, createRng, decide, describeStrategy, isBlock, presetById, resolveNegotiation, validateStrategy,
  type Action, type Rule, type RuleBlock, type Strategy,
} from '@pacto/core';
import { api } from '../api';
import { ConditionEditor } from './ConditionEditor';
import { MOVES, newRule } from './catalog';

function ActionEditor({ action, onChange }: { action: Action; onChange: (a: Action) => void }) {
  const hasChance = action.chance !== undefined;
  return (
    <div className="action-editor">
      <div className="move-buttons">
        {MOVES.map((m) => (
          <button key={m.v} className={`move ${m.cls} ${action.do === m.v ? 'on' : ''}`} onClick={() => onChange({ ...action, do: m.v })}>
            <span>{m.emoji}</span> {m.label}
          </button>
        ))}
      </div>
      <label className="chance-toggle">
        <input
          type="checkbox"
          checked={hasChance}
          onChange={(e) => onChange(e.target.checked ? { do: action.do, chance: 0.7, else: action.do === 'cooperate' ? 'defect' : 'cooperate' } : { do: action.do })}
        />
        🎲 com probabilidade
      </label>
      {hasChance && (
        <div className="chance-row">
          <input type="range" min={0} max={100} value={Math.round((action.chance ?? 0) * 100)} onChange={(e) => onChange({ ...action, chance: Number(e.target.value) / 100 })} />
          <b>{Math.round((action.chance ?? 0) * 100)}%</b>
          <span>senão</span>
          <select className="chip-select" value={action.else} onChange={(e) => onChange({ ...action, else: e.target.value as Action['do'] })}>
            {MOVES.map((m) => <option key={m.v} value={m.v}>{m.emoji} {m.label}</option>)}
          </select>
        </div>
      )}
    </div>
  );
}

function RuleList({ rules, otherwise, onChange, depth }: { rules: Rule[]; otherwise: Action; onChange: (r: Rule[], o: Action) => void; depth: number }) {
  const set = (i: number, r: Rule) => onChange(rules.map((x, j) => (j === i ? r : x)), otherwise);
  const move = (i: number, d: number) => {
    const j = i + d;
    if (j < 0 || j >= rules.length) return;
    const copy = [...rules];
    [copy[i], copy[j]] = [copy[j], copy[i]];
    onChange(copy, otherwise);
  };
  return (
    <div className={`rule-list depth-${depth}`}>
      {rules.map((r, i) => (
        <div key={i} className={`rule-card ${r.enabled === false ? 'disabled' : ''}`}>
          <div className="rule-head">
            <span className="prio" title="Prioridade: regras de cima são verificadas primeiro">{i + 1}</span>
            <span className="kw">{i === 0 ? 'SE' : 'SENÃO, SE'}</span>
            <div className="rule-tools">
              <button className="icon-btn" disabled={i === 0} onClick={() => move(i, -1)} title="Subir prioridade">▲</button>
              <button className="icon-btn" disabled={i === rules.length - 1} onClick={() => move(i, 1)} title="Descer prioridade">▼</button>
              <button className="icon-btn" onClick={() => set(i, { ...r, enabled: r.enabled === false ? undefined : false })} title={r.enabled === false ? 'Ativar' : 'Desativar'}>
                {r.enabled === false ? '○' : '●'}
              </button>
              <button className="icon-btn danger" onClick={() => onChange(rules.filter((_, j) => j !== i), otherwise)} title="Apagar regra">🗑</button>
            </div>
          </div>
          <ConditionEditor cond={r.if} onChange={(c) => set(i, { ...r, if: c })} />
          <div className="then-row">
            <span className="kw">ENTÃO</span>
            {depth < 3 && (
              <button
                className="mini"
                onClick={() => set(i, { ...r, then: isBlock(r.then) ? r.then.otherwise : { rules: [newRule()], otherwise: r.then as Action } })}
                title="Sub-regras criam uma hierarquia: só são avaliadas se a condição acima for verdadeira"
              >
                {isBlock(r.then) ? '− sub-regras' : '+ sub-regras'}
              </button>
            )}
          </div>
          {isBlock(r.then) ? (
            <RuleList
              rules={r.then.rules}
              otherwise={r.then.otherwise}
              depth={depth + 1}
              onChange={(rr, oo) => set(i, { ...r, then: { rules: rr, otherwise: oo } as RuleBlock })}
            />
          ) : (
            <ActionEditor action={r.then} onChange={(a) => set(i, { ...r, then: a })} />
          )}
        </div>
      ))}
      <button className="add-rule" onClick={() => onChange([...rules, newRule()], otherwise)}>+ nova regra</button>
      <div className="rule-card otherwise">
        <div className="rule-head"><span className="kw">{rules.length ? 'SENÃO (nenhuma regra acima valeu)' : 'SEMPRE'}</span></div>
        <ActionEditor action={otherwise} onChange={(a) => onChange(rules, a)} />
      </div>
    </div>
  );
}

const SIM_PRESETS = ['always-cooperate', 'always-defect', 'tit-for-tat', 'grim-trigger', 'random', 'pavlov', 'generous-tft', 'opportunist'];

/** Teste local, usando o MESMO motor do servidor: confrontos diretos e um mini-torneio. */
function runTests(s: Strategy) {
  const cfg = cloneConfig(DEFAULT_CONFIG);
  const rng = createRng(12345);
  const duels = SIM_PRESETS.map((id) => {
    const other = presetById(id)!;
    const rel = new RelationStore();
    let me = 50, them = 50, myPts = 0, theirPts = 0;
    const seq: string[] = [];
    for (let r = 0; r < 20; r++) {
      const ctxMe = { myWealth: me, theirWealth: them, allied: false, iHaveAlliance: false, theyHaveAlliance: false, memory: rel.get('me', 'x') };
      const ctxThem = { myWealth: them, theirWealth: me, allied: false, iHaveAlliance: false, theyHaveAlliance: false, memory: rel.get('x', 'me') };
      const a = decide(s, ctxMe, rng).move, b = decide(other.strategy, ctxThem, rng).move;
      if (a === 'refuse' || b === 'refuse') {
        seq.push('R');
        continue;
      }
      const ma = a === 'cooperate' ? 'C' : 'D', mb = b === 'cooperate' ? 'C' : 'D';
      const res = resolveNegotiation(cfg.economy, ma, mb, { wealth: me, protectedAmount: 0, frozen: false }, { wealth: them, protectedAmount: 0, frozen: false });
      me += res.deltaA; them += res.deltaB; myPts += res.deltaA; theirPts += res.deltaB;
      rel.record('me', 'x', ma, mb, res.deltaA, r);
      rel.record('x', 'me', mb, ma, res.deltaB, r);
      seq.push(ma + mb);
    }
    return { id, name: other.name, emoji: other.emoji, myPts, theirPts, seq };
  });
  cfg.world.width = cfg.world.height = 1200;
  const w = new World(cfg, { seed: 7 });
  for (const id of SIM_PRESETS) for (let k = 0; k < 5; k++) w.addAgent({ id: `${id}#${k}`, name: id, wealth: 10, strategy: presetById(id)!.strategy, tag: id, seedLocked: false });
  for (let k = 0; k < 5; k++) w.addAgent({ id: `me#${k}`, name: 'você', wealth: 10, strategy: s, tag: 'me', seedLocked: false });
  for (let i = 0; i < 60 * 30 * 5; i++) w.step(0.2); // 30 min simulados
  const by: Record<string, { sum: number; n: number }> = {};
  for (const a of w.agents.values()) {
    by[a.tag] ??= { sum: 0, n: 0 };
    by[a.tag].sum += a.wealth;
    by[a.tag].n++;
  }
  const table = Object.entries(by).map(([tag, v]) => ({ tag, mean: v.sum / v.n })).sort((a, b) => b.mean - a.mean);
  return { duels, table };
}

export function StrategyEditor({ initial, onClose, onSaved }: { initial: Strategy; onClose: () => void; onSaved: (s: Strategy) => void }) {
  const [s, setS] = useState<Strategy>(() => structuredClone(initial));
  const [tab, setTab] = useState<'edit' | 'presets' | 'test'>('edit');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [tests, setTests] = useState<ReturnType<typeof runTests> | null>(null);
  const preview = useMemo(() => describeStrategy(s), [s]);
  const validation = useMemo(() => {
    try {
      validateStrategy(s);
      return null;
    } catch (e: any) {
      return e.message as string;
    }
  }, [s]);

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      const r = await api.saveStrategy(validateStrategy(s));
      onSaved(r.strategy);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal editor" onClick={(e) => e.stopPropagation()}>
        <header className="modal-head">
          <h2>🧠 Minha estratégia</h2>
          <input className="name-input" value={s.name} maxLength={40} onChange={(e) => setS({ ...s, name: e.target.value })} aria-label="Nome da estratégia" />
          <button className="icon-btn" onClick={onClose} aria-label="Fechar">✕</button>
        </header>
        <nav className="tabs">
          <button className={tab === 'edit' ? 'on' : ''} onClick={() => setTab('edit')}>✏️ Regras</button>
          <button className={tab === 'presets' ? 'on' : ''} onClick={() => setTab('presets')}>📚 Prontas</button>
          <button className={tab === 'test' ? 'on' : ''} onClick={() => { setTab('test'); setTests(runTests(s)); }}>🧪 Testar</button>
        </nav>
        <div className="modal-body">
          {tab === 'edit' && (
            <>
              <p className="hint">Quando seu personagem encontra alguém, ele lê as regras <b>de cima para baixo</b>. A primeira regra verdadeira decide. Ninguém além de você vê estas regras.</p>
              <RuleList rules={s.rules} otherwise={s.otherwise} depth={0} onChange={(rules, otherwise) => setS({ ...s, rules, otherwise })} />
              <details className="preview">
                <summary>📖 Ler em português</summary>
                <pre>{preview}</pre>
              </details>
            </>
          )}
          {tab === 'presets' && (
            <div className="preset-grid">
              {PRESETS.map((p) => (
                <button key={p.id} className="preset-card" onClick={() => { setS(structuredClone(p.strategy)); setTab('edit'); }}>
                  <span className="preset-emoji">{p.emoji}</span>
                  <b>{p.name}</b>
                  <span>{p.summary}</span>
                </button>
              ))}
            </div>
          )}
          {tab === 'test' && tests && (
            <div className="tests">
              <h3>⚔️ Confrontos diretos (20 encontros)</h3>
              <table className="table">
                <thead><tr><th>Contra</th><th>Você</th><th>Ele</th><th className="hide-m">Rodadas</th></tr></thead>
                <tbody>
                  {tests.duels.map((d) => (
                    <tr key={d.id}>
                      <td>{d.emoji} {d.name}</td>
                      <td className={d.myPts >= d.theirPts ? 'pos' : 'neg'}>{d.myPts.toFixed(0)}</td>
                      <td>{d.theirPts.toFixed(0)}</td>
                      <td className="seq hide-m">{d.seq.slice(0, 20).map((x, i) => <i key={i} className={`dot ${x === 'R' ? 'r' : x === 'CC' ? 'cc' : x === 'DD' ? 'dd' : x[0] === 'C' ? 'cd' : 'dc'}`} title={x} />)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <h3>🌍 Mini-mundo (30 min simulados, 5 de cada)</h3>
              <ol className="mini-rank">
                {tests.table.map((r) => (
                  <li key={r.tag} className={r.tag === 'me' ? 'me' : ''}>
                    {r.tag === 'me' ? '⭐ Sua estratégia' : `${presetById(r.tag)?.emoji} ${presetById(r.tag)?.name}`} — {r.mean.toFixed(1)}
                  </li>
                ))}
              </ol>
              <p className="hint">Lembre: no mundo real, o resultado depende de <b>quem</b> você encontra. Nenhuma estratégia vence sempre.</p>
            </div>
          )}
        </div>
        <footer className="modal-foot">
          {(error || validation) && <span className="error">{error ?? validation}</span>}
          <button className="btn ghost" onClick={onClose}>Cancelar</button>
          <button className="btn primary" disabled={!!validation || saving} onClick={save}>{saving ? 'Salvando…' : '💾 Salvar e aplicar'}</button>
        </footer>
      </div>
    </div>
  );
}
