import { useEffect, useState } from 'react';
import type { Strategy } from '@pacto/core';
import { LocalGame, startLocal } from '../local/localGame';
import { Game } from './Game';
import { Matrix } from './Glyph';
import { StrategyPick } from './StrategyPick';
import { StrategyEditor } from './StrategyEditor';
import { presetById } from '@pacto/core';

/** Modo demonstração: nome, depois estratégia, depois o mundo. */
export function LocalStart() {
  const saved = LocalGame.saved();
  const [name, setName] = useState(saved?.name ?? '');
  const [step, setStep] = useState<'name' | 'pick' | 'play'>('name');
  const [game, setGame] = useState<{ key: number; name: string; g: LocalGame; ready: boolean } | null>(null);

  const begin = () => {
    const n = name.trim() || 'Você';
    const g = startLocal(n);
    const key = Date.now();
    setGame({ key, name: n, g, ready: false });
    setStep('pick');
    g.warm().then(() => setGame((cur) => (cur && cur.g === g ? { ...cur, ready: true } : cur)));
  };
  const [pending, setPending] = useState<Strategy | null>(null);
  const [writing, setWriting] = useState(false);
  const pick = (s: Strategy) => {
    if (!game) return;
    if (!game.ready) return setPending(s); // entra assim que o mundo terminar de aquecer
    game.g.join(s);
    setStep('play');
  };
  useEffect(() => {
    if (game?.ready && pending && step === 'pick') { game.g.join(pending); setPending(null); setStep('play'); }
  }, [game?.ready, pending, step]);

  if (step === 'play' && game) {
    const me = { id: game.g.selfId, username: game.name, isAdmin: false, sid: 1, wealth: 10, rank: null, seedLocked: true, allianceId: null, createdAt: Date.now() };
    return <Game key={game.key} me={me} strategy={game.g.world.agents.get(game.g.selfId)!.strategy} token="local" onLogout={() => { setGame(null); setStep('name'); }} />;
  }
  if (step === 'pick' && game)
    return (
      <>
        <StrategyPick name={game.name} custom={saved?.strategy} ready={game.ready || !pending} onPick={pick} onCustom={() => setWriting(true)} paused={writing} />
        {writing && (
          <StrategyEditor
            initial={saved?.strategy ?? { ...presetById('tit-for-tat')!.strategy, name: `Estratégia de ${game.name}` }}
            apply={async (s) => s}
            onClose={() => setWriting(false)}
            onSaved={(s) => { setWriting(false); pick(s); }}
          />
        )}
      </>
    );
  return (
    <div className="scene">
      <div className="mark">Notyes</div>
      <div className="scene-inner">
        <Matrix />
        <p className="line wr" style={{ '--d': '2.1s' } as React.CSSProperties}>Você não joga. Você ensina alguém a jogar.</p>
        <form className="ask wr" style={{ '--d': '2.5s' } as React.CSSProperties} onSubmit={(e) => { e.preventDefault(); begin(); }}>
          <label htmlFor="nm">Como você se chama?</label>
          <input id="nm" value={name} onChange={(e) => setName(e.target.value)} maxLength={16} autoFocus autoComplete="off" spellCheck={false} />
          <button className={`go ${name.trim() ? 'on' : ''}`}>começar</button>
        </form>
      </div>
    </div>
  );
}
