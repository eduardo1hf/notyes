import type { EventMove } from '@pacto/core';

/** Decisão como letra matemática colorida: C (cooperou), T (traiu), R (recusou). */
export function M({ m }: { m: EventMove | 'C' | 'D' | 'R' }) {
  if (m === '-') return <i className="mv none">·</i>;
  const cls = m === 'C' ? 'coop' : m === 'D' ? 'def' : 'ref';
  return <i className={`mv ${cls}`} title={m === 'C' ? 'cooperou' : m === 'D' ? 'traiu' : 'recusou'}>{m === 'D' ? 'T' : m}</i>;
}

/** Ilustração da tela inicial: a matriz de pagamentos, composta como num quadro. */
export function Hero() {
  return (
    <svg className="hero" viewBox="0 0 420 210" role="img" aria-label="Matriz de pagamentos do dilema do prisioneiro">
      <text x="200" y="40" className="h-lab coop">B coopera</text>
      <text x="330" y="40" className="h-lab def">B trai</text>
      <text x="14" y="104" className="h-lab coop">A coopera</text>
      <text x="14" y="168" className="h-lab def">A trai</text>
      <path className="bracket" d="M150 66 h-8 v126 h8 M378 66 h8 v126 h-8" />
      <text x="205" y="108" className="h-cell">(1, 1)</text>
      <text x="320" y="108" className="h-cell">(−2, 2)</text>
      <text x="205" y="172" className="h-cell">(2, −2)</text>
      <text x="320" y="172" className="h-cell">(0, 0)</text>
      <circle cx="190" cy="100" r="34" className="h-ring coop" />
    </svg>
  );
}
