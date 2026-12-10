import { useMemo, useState } from 'react';
import {
  DEFAULT_CONFIG, PRESETS, RelationStore, World, cloneConfig, createRng, decide, isBlock, presetById, resolveNegotiation, validateStrategy,
  type Action, type DecisionContext, type Move, type Rule, type RuleBlock, type Strategy,
} from '@pacto/core';
import { api, IS_LOCAL } from '../api';
import { PY_TEMPLATE, compilePython, decidePython } from '../local/python';
import { ConditionEditor } from './ConditionEditor';
import { M } from './Glyph';
import { newRule } from './catalog';
import { Tree } from './TreeEditor';
import { toPython } from '../local/toPython';

const WORD: Record<Move, string> = { cooperate: 'cooperar', defect: 'trair', refuse: 'recusar' };
const NEXT: Record<Move, Move> = { cooperate: 'defect', defect: 'refuse', refuse: 'cooperate' };

/** Uma jogada como palavra colorida; clicar troca (cooperar → trair → recusar). */
function MoveWord({ m, onChange }: { m: Move; onChange: (m: Move) => void }) {
  return <button className={`mw ${m}`} onClick={() => onChange(NEXT[m])} title="clique para trocar">{WORD[m]}</button>;
}

function ActionLine({ action, onChange }: { action: Action; onChange: (a: Action) => void }) {
  const has = action.chance !== undefined;
  return (
    <span className="act">
      <MoveWord m={action.do} onChange={(m) => onChange({ ...action, do: m })} />
      {has ? (
        <>
          {' '}com{' '}
          <input className="num" type="number" min={0} max={100} value={Math.round((action.chance ?? 0) * 100)}
            onChange={(e) => onChange({ ...action, chance: Math.min(100, Math.max(0, Number(e.target.value) || 0)) / 100 })} />
          % de chance, senão <MoveWord m={action.else ?? 'defect'} onChange={(m) => onChange({ ...action, else: m })} />
          <button className="tool" onClick={() => onChange({ do: action.do })} title="tirar a chance">×</button>
        </>
      ) : (
        <button className="tool" onClick={() => onChange({ do: action.do, chance: 0.7, else: action.do === 'cooperate' ? 'defect' : 'cooperate' })} title="decidir com uma chance">%</button>
      )}
    </span>
  );
}

function Rules({ rules, otherwise, onChange, depth }: { rules: Rule[]; otherwise: Action; onChange: (r: Rule[], o: Action) => void; depth: number }) {
  const set = (i: number, r: Rule) => onChange(rules.map((x, j) => (j === i ? r : x)), otherwise);
  const swap = (i: number, j: number) => {
    if (j < 0 || j >= rules.length) return;
    const c = [...rules];
    [c[i], c[j]] = [c[j], c[i]];
    onChange(c, otherwise);
  };
  return (
    <ol className={`rules d${depth}`}>
      {rules.map((r, i) => (
        <li key={i} className={`rule ${r.enabled === false ? 'off' : ''}`}>
          <div className="line">
            <span className="n">{i + 1}</span>
            <span className="kw">se</span>
            <ConditionEditor cond={r.if} onChange={(c) => set(i, { ...r, if: c })} />
            <span className="arrow">→</span>
            {isBlock(r.then) ? <span className="kw">ver abaixo</span> : <ActionLine action={r.then} onChange={(a) => set(i, { ...r, then: a })} />}
            <span className="tools">
              <button className="tool" disabled={i === 0} onClick={() => swap(i, i - 1)} title="subir">↑</button>
              <button className="tool" disabled={i === rules.length - 1} onClick={() => swap(i, i + 1)} title="descer">↓</button>
              {depth < 3 && (
                <button className="tool" onClick={() => set(i, { ...r, then: isBlock(r.then) ? r.then.otherwise : { rules: [newRule()], otherwise: r.then as Action } })}>
                  {isBlock(r.then) ? 'sem sub-regras' : 'sub-regras'}
                </button>
              )}
              <button className="tool" onClick={() => set(i, { ...r, enabled: r.enabled === false ? undefined : false })}>{r.enabled === false ? 'ligar' : 'desligar'}</button>
              <button className="tool" onClick={() => onChange(rules.filter((_, j) => j !== i), otherwise)} title="apagar">×</button>
            </span>
          </div>
          {isBlock(r.then) && (
            <Rules rules={r.then.rules} otherwise={r.then.otherwise} depth={depth + 1} onChange={(rr, oo) => set(i, { ...r, then: { rules: rr, otherwise: oo } as RuleBlock })} />
          )}
        </li>
      ))}
      <li className="rule last">
        <div className="line">
          <span className="n" />
          <span className="kw">{rules.length ? 'senão' : 'sempre'}</span>
          <span className="arrow">→</span>
          <ActionLine action={otherwise} onChange={(a) => onChange(rules, a)} />
        </div>
      </li>
      {rules.length < 30 && <li className="add"><button onClick={() => onChange([...rules, newRule()], otherwise)}>+ regra</button></li>}
    </ol>
  );
}

const SIM_PRESETS = ['always-cooperate', 'always-defect', 'tit-for-tat', 'grim-trigger', 'random', 'pavlov', 'generous-tft', 'opportunist'];

/** Teste local, usando o MESMO motor do servidor: confrontos diretos e um mini-torneio. */
function runTests(s: Strategy, ext: ((ctx: DecisionContext) => Move | null) | null) {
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
      const a = (ext && ext(ctxMe)) || decide(s, ctxMe, rng).move, b = decide(other.strategy, ctxThem, rng).move;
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
    return { id, name: other.name, myPts, theirPts, seq };
  });
  cfg.world.width = cfg.world.height = 1200;
  const w = new World(cfg, { seed: 7 });
  if (ext) w.externalDecide = (ag, ctx) => (ag.tag === 'me' ? ext(ctx) : null);
  for (const id of SIM_PRESETS) for (let k = 0; k < 5; k++) w.addAgent({ id: `${id}#${k}`, name: id, wealth: 10, strategy: presetById(id)!.strategy, tag: id, seedLocked: false });
  for (let k = 0; k < 5; k++) w.addAgent({ id: `me#${k}`, name: 'você', wealth: 10, strategy: s, tag: 'me', seedLocked: false });
  for (let i = 0; i < 60 * 20 * 5; i++) w.step(0.2); // 20 min simulados
  const by: Record<string, { sum: number; n: number }> = {};
  for (const a of w.agents.values()) {
    by[a.tag] ??= { sum: 0, n: 0 };
    by[a.tag].sum += a.wealth;
    by[a.tag].n++;
  }
  const table = Object.entries(by).map(([tag, v]) => ({ tag, mean: v.sum / v.n })).sort((a, b) => b.mean - a.mean);
  return { duels, table };
}

type View = 'tree' | 'presets' | 'rules' | 'python' | 'test';

export function StrategyEditor({ initial, onClose, onSaved, apply }: { initial: Strategy; onClose: () => void; onSaved: (s: Strategy) => void; apply?: (s: Strategy) => Promise<Strategy> }) {
  const [s, setS] = useState<Strategy>(() => structuredClone(initial));
  const [code, setCode] = useState(initial.python ?? '');
  const [mode, setMode] = useState<'rules' | 'python'>(initial.python ? 'python' : 'rules');
  const [view, setView] = useState<View>(initial.python ? 'python' : 'tree');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [tests, setTests] = useState<ReturnType<typeof runTests> | null>(null);
  const generated = useMemo(() => toPython({ name: s.name, rules: s.rules, otherwise: s.otherwise }), [s]);
  const shown = mode === 'python' ? code : generated;
  const lines = shown.replace(/\s+$/, '').split('\n').length;
  /** Mexer na árvore ou nas frases faz as regras voltarem a valer. */
  const setRules = (rules: Rule[], otherwise: Action) => { setS({ ...s, rules, otherwise }); setMode('rules'); };

  const current = (): Strategy => {
    const base: Strategy = { name: s.name, rules: s.rules, otherwise: s.otherwise };
    if (mode === 'python') return { ...base, python: code }; // a árvore fica como reserva se o código falhar
    return base;
  };
  const validation = useMemo(() => {
    try { validateStrategy(current()); return null; } catch (e: any) { return e.message as string; }
  }, [s, code, mode]);

  const prepare = async () => {
    const st = validateStrategy(current());
    if (st.python) {
      setBusy('carregando o Python…');
      await compilePython(st.python);
    }
    return st;
  };
  const save = async () => {
    setError(null);
    try {
      const st = await prepare();
      setBusy('aplicando…');
      const r = apply ? await apply(st) : (await api.saveStrategy(st)).strategy;
      onSaved(r);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(null);
    }
  };
  const test = async () => {
    setView('test');
    setTests(null);
    setError(null);
    try {
      const st = await prepare();
      setBusy('testando…');
      await new Promise((r) => setTimeout(r, 30));
      setTests(runTests(st, st.python ? decidePython : null));
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="stage ed-stage">
      <button className="stage-close" onClick={onClose} aria-label="Fechar">×</button>
      <div className="ed">
        <input className="ed-name" value={s.name} maxLength={40} onChange={(e) => setS({ ...s, name: e.target.value })} aria-label="Nome da estratégia" />
        <nav className="switch">
          <button className={view === 'tree' ? 'on' : ''} onClick={() => setView('tree')}>árvore</button>
          <button className={view === 'rules' ? 'on' : ''} onClick={() => setView('rules')}>frases</button>
          <button className={view === 'python' ? 'on' : ''} onClick={() => setView('python')}>código</button>
          <button className={view === 'presets' ? 'on' : ''} onClick={() => setView('presets')}>prontas</button>
          <button className={view === 'test' ? 'on' : ''} onClick={test}>testar</button>
        </nav>

        <div className="ed-body">
          {view === 'presets' && (
            <ul className="choices left">
              {PRESETS.map((p) => (
                <li key={p.id}>
                  <button onClick={() => { setS(structuredClone(p.strategy)); setMode('rules'); setView('tree'); }}>{p.name}</button>
                  <span className="sum">{p.summary}</span>
                </li>
              ))}
            </ul>
          )}
          {view === 'tree' && (
            <>
              <p className="ed-hint">A cada encontro, seu personagem começa no topo e desce pelas respostas até uma jogada. Clique numa jogada para trocar.</p>
              <div className="tree-scroll"><div className="tree"><Tree rules={s.rules} otherwise={s.otherwise} onChange={setRules} /></div></div>
            </>
          )}
          {view === 'rules' && (
            <>
              <p className="ed-hint">A mesma árvore, escrita em frases. Lidas de cima para baixo; a primeira que valer decide.</p>
              <Rules rules={s.rules} otherwise={s.otherwise} depth={0} onChange={setRules} />
            </>
          )}
          {view === 'python' && (
            <div className="py">
              <textarea value={shown} readOnly={!IS_LOCAL} onChange={(e) => { setCode(e.target.value); setMode('python'); }} spellCheck={false} rows={18} aria-label="Estratégia em Python" />
              <div className="py-foot">
                <span className={lines > 100 ? 'bad' : ''}>{lines} / 100 linhas</span>
                {!IS_LOCAL ? <span>Aqui o código é só para leitura: no servidor valem a árvore e as frases.</span>
                  : mode === 'python' ? <span>Vale este código. <button className="tool" onClick={() => setMode('rules')}>voltar para a árvore</button></span>
                  : <span>Gerado a partir da sua árvore. Se você editar, passa a valer o código.</span>}
                {IS_LOCAL && <button className="tool" onClick={() => { setCode(PY_TEMPLATE); setMode('python'); }}>exemplo comentado</button>}
              </div>
            </div>
          )}
          {view === 'test' && tests && (
            <div className="tests">
              <p className="ed-hint">20 encontros contra cada estratégia.</p>
              <div className="duels">
                {tests.duels.map((d) => (
                  <div key={d.id} className="duel">
                    <span className="name">{d.name.replace(/\s*\(.*\)$/, '')}</span>
                    <span className={`v ${d.myPts >= d.theirPts ? 'pos' : 'neg'}`}>{d.myPts.toFixed(0)}</span>
                    <span className="v them">{d.theirPts.toFixed(0)}</span>
                    <span className="seq hide-m">{d.seq.map((x, i) => (x === 'R' ? <M key={i} m="R" /> : <M key={i} m={x[0] as 'C' | 'D'} />))}</span>
                  </div>
                ))}
              </div>
              <p className="ed-hint">Num mundo pequeno, 20 minutos, 5 de cada:</p>
              <div className="bars">
                {tests.table.map((r, i) => {
                  const max = tests.table[0].mean || 1;
                  return (
                    <div key={r.tag} className={`bar-row ${r.tag === 'me' ? 'me' : ''}`}>
                      <span className="n">{i + 1}</span>
                      <span className="name">{r.tag === 'me' ? 'a sua' : presetById(r.tag)?.name}</span>
                      <span className="track"><i style={{ width: `${(r.mean / max) * 100}%` }} /></span>
                      <span className="v">{r.mean.toFixed(0)}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        <footer className="ed-foot">
          <span className="err">{busy ? <i className="busy">{busy}</i> : error ?? validation}</span>
          <button className="go alt" onClick={onClose}>cancelar</button>
          <button className="go on" disabled={!!validation || !!busy} onClick={save}>aplicar</button>
        </footer>
      </div>
    </div>
  );
}
