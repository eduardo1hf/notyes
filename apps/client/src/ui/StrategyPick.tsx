import { useEffect, useState } from 'react';
import { presetById, type Strategy } from '@pacto/core';

const CHOICES = ['tit-for-tat', 'generous-tft', 'always-cooperate', 'always-defect', 'grim-trigger', 'pavlov', 'random'];

/** Antes de entrar no mundo: como o seu personagem vai agir. Uma lista curta; o detalhe só na linha escolhida. */
export function StrategyPick({ name, custom, ready = true, onPick, onCustom, paused = false }: { paused?: boolean; name: string; custom?: Strategy | null; ready?: boolean; onPick: (s: Strategy) => void; onCustom?: () => void }) {
  const options = [
    ...(custom && !CHOICES.some((id) => presetById(id)!.strategy.name === custom.name) ? [{ key: 'custom', title: custom.name, summary: 'A estratégia que você escreveu.', strategy: custom }] : []),
    ...CHOICES.map((id) => {
      const p = presetById(id)!;
      return { key: id, title: p.name, summary: p.summary, strategy: p.strategy as Strategy | null };
    }),
    ...(onCustom ? [{ key: 'write', title: 'Escrever a minha', summary: 'Com regras em português ou com um script Python de até 100 linhas.', strategy: null }] : []),
  ];
  const choose = (o: (typeof options)[number]) => (o.strategy ? ready && onPick(o.strategy) : onCustom?.());
  const [i, setI] = useState(0);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (paused) return;
      if (e.key === 'ArrowDown') { e.preventDefault(); setI((v) => (v + 1) % options.length); }
      if (e.key === 'ArrowUp') { e.preventDefault(); setI((v) => (v - 1 + options.length) % options.length); }
      if (e.key === 'Enter' && !(e.target as HTMLElement)?.closest('textarea, input')) choose(options[i]);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [i, ready, options.length, paused]);
  return (
    <div className="scene">
      <div className="mark">Notyes</div>
      <div className="scene-inner pick">
        <p className="line wr">Como {name} deve agir?</p>
        <ul className="choices wr" style={{ '--d': '.2s' } as React.CSSProperties}>
          {options.map((o, k) => (
            <li key={o.key} className={`${k === i ? 'on' : ''} ${o.strategy ? '' : 'write'}`} onMouseEnter={() => setI(k)}>
              <button onClick={() => (k !== i ? setI(k) : choose(o))}>{o.title.replace(/\s*\(.*\)$/, '')}</button>
              {k === i && <span className="sum">{o.summary}</span>}
            </li>
          ))}
        </ul>
        <p className="fine wr" style={{ '--d': '.4s' } as React.CSSProperties}>{ready ? 'Dá para mudar e escrever a sua depois, em estratégia.' : 'preparando o mundo…'}</p>
      </div>
    </div>
  );
}
