import type { CSSProperties } from 'react';
import type { EventMove } from '@pacto/core';

/** Decisão como letra matemática colorida: C (cooperou), T (traiu), R (recusou). */
export function M({ m }: { m: EventMove | 'C' | 'D' | 'R' }) {
  if (m === '-') return <i className="mv none">·</i>;
  const cls = m === 'C' ? 'coop' : m === 'D' ? 'def' : 'ref';
  return <i className={`mv ${cls}`} title={m === 'C' ? 'cooperou' : m === 'D' ? 'traiu' : 'recusou'}>{m === 'D' ? 'T' : m}</i>;
}

const d = (s: number) => ({ '--d': `${s}s` }) as CSSProperties;

/** A matriz de pagamentos, escrita na tela como numa cena do Manim. Linha = você, coluna = o outro. */
export function Matrix() {
  return (
    <svg className="mx" viewBox="0 0 480 215" role="img" aria-label="Se os dois cooperam, ganham 1 cada. Se você trai quem coopera, ganha 2 e ele perde 2. Se os dois traem, ninguém ganha.">
      <path className="draw" pathLength={1} style={d(0)} d="M160 58 h-10 v138 h10" />
      <path className="draw" pathLength={1} style={d(0)} d="M440 58 h10 v138 h-10" />
      <text className="cell wr" style={d(0.35)} x="230" y="112">(1, 1)</text>
      <text className="cell wr" style={d(0.5)} x="370" y="112">(−2, 2)</text>
      <text className="cell wr" style={d(0.65)} x="230" y="172">(2, −2)</text>
      <text className="cell wr" style={d(0.8)} x="370" y="172">(0, 0)</text>
      <text className="lab coop wr" style={d(1.05)} x="230" y="34">ele coopera</text>
      <text className="lab def wr" style={d(1.15)} x="370" y="34">ele trai</text>
      <text className="lab coop wr end" style={d(1.25)} x="132" y="112">eu coopero</text>
      <text className="lab def wr end" style={d(1.35)} x="132" y="172">eu traio</text>
      <circle className="draw ring" pathLength={1} style={d(1.6)} cx="230" cy="105" r="40" transform="rotate(-90 230 105)" />
    </svg>
  );
}
