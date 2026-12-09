/**
 * Estratégias em Python no navegador, com Pyodide (CPython em WebAssembly).
 * Carrega sob demanda, só quando alguém usa Python. Tudo roda na máquina do próprio jogador.
 */
import type { DecisionContext, Move } from '@pacto/core';
import GLUE from './pyglue.py?raw';

const VERSIONS = ['v314.0.8', 'v0.29.5'];
type Py = { runPython: (c: string) => unknown; globals: { get: (k: string) => any } };
let loading: Promise<Py> | null = null;
let compiled = '';
let call: ((...a: unknown[]) => string | null) | null = null;
export let lastError: string | null = null;
export let errorCount = 0;

function loadScript(src: string) {
  return new Promise<void>((res, rej) => {
    const s = document.createElement('script');
    s.src = src;
    s.onload = () => res();
    s.onerror = () => rej(new Error('falhou: ' + src));
    document.head.appendChild(s);
  });
}

export function loadPython(): Promise<Py> {
  loading ??= (async () => {
    let lastErr: unknown;
    for (const v of VERSIONS) {
      const base = `https://cdn.jsdelivr.net/pyodide/${v}/full/`;
      try {
        if (!(window as any).loadPyodide) await loadScript(base + 'pyodide.js');
        const py: Py = await (window as any).loadPyodide({ indexURL: base });
        py.runPython(GLUE);
        return py;
      } catch (e) {
        lastErr = e;
        delete (window as any).loadPyodide;
      }
    }
    loading = null;
    throw new Error('Não consegui carregar o Python (' + String((lastErr as Error)?.message ?? lastErr) + ').');
  })();
  return loading;
}

/** Mensagem curta em português a partir do traceback do Python. */
export function pyMessage(e: unknown): string {
  const text = String((e as Error)?.message ?? e);
  const lines = text.split('\n').map((l) => l.trimEnd()).filter(Boolean);
  const last = lines[lines.length - 1] ?? text;
  const m = [...text.matchAll(/File "estrategia\.py", line (\d+)/g)].pop();
  return (m ? `linha ${m[1]}: ` : '') + last.replace(/^\w*Error: |^TempoEsgotado: /, (s) => (s.startsWith('Tempo') ? '' : s));
}

/** Compila o script (lança erro legível se houver problema). */
export async function compilePython(code: string) {
  const py = await loadPython();
  try {
    py.globals.get('_compilar')(code);
  } catch (e) {
    throw new Error(pyMessage(e));
  }
  compiled = code;
  call = py.globals.get('_chamar');
  lastError = null;
  errorCount = 0;
}

export function clearPython() {
  compiled = '';
  call = null;
}

export function pythonActive(code?: string) {
  return !!call && (!code || code === compiled);
}

/** Decide com o script. null = usar a regra reserva ("otherwise"). */
export function decidePython(ctx: DecisionContext): Move | null {
  if (!call) return null;
  const m = ctx.memory;
  const tl = (x: string | null | undefined) => (x === 'cooperate' ? 'C' : x === 'defect' ? 'T' : null);
  try {
    const r = call(
      ctx.myWealth, ctx.iHaveAlliance ? 1 : 0, ctx.theirWealth, ctx.theyHaveAlliance ? 1 : 0, ctx.allied ? 1 : 0,
      m?.n ?? 0, m?.coop ?? 0, m?.defect ?? 0, m?.refusals ?? 0, tl(m?.lastTheirs), tl(m?.lastMine),
      (m?.recent ?? '').replace(/D/g, 'T'), m?.balance ?? 0,
    );
    return (r as Move) ?? null;
  } catch (e) {
    errorCount++;
    lastError = pyMessage(e);
    return null;
  }
}

export const PY_TEMPLATE = `# Até 100 linhas. O jogo chama decidir() a cada encontro.
# eu.riqueza, eu.tem_alianca
# outro.riqueza, outro.tem_alianca, outro.aliado
# memoria.conhece, memoria.negociacoes, memoria.cooperou, memoria.traiu,
#   memoria.recusou, memoria.saldo, memoria.ultima_dele ("C", "T" ou None),
#   memoria.minha_ultima, memoria.historico (ex.: "CCTC", do mais antigo ao mais novo)
# Devolva "cooperar", "trair" ou "recusar".

def decidir(eu, outro, memoria):
    if not memoria.conhece:
        return "cooperar"
    if memoria.historico.endswith("TT"):
        return "trair"
    return "cooperar"
`;
