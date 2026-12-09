import { useState } from 'react';
import { presetById } from '@pacto/core';
import { LocalGame, startLocal } from '../local/localGame';
import { Game } from './Game';
import { Matrix } from './Glyph';

/** Tela inicial do modo demonstração: uma cena só. A matriz se escreve, depois uma pergunta. */
export function LocalStart() {
  const saved = LocalGame.saved();
  const [name, setName] = useState(saved?.name ?? '');
  const [session, setSession] = useState<{ key: number; name: string; game: LocalGame } | null>(null);

  if (session) {
    const g = session.game;
    const me = { id: g.selfId, username: session.name, isAdmin: false, sid: 1, wealth: 10, rank: null, seedLocked: true, allianceId: null, createdAt: Date.now() };
    return <Game key={session.key} me={me} strategy={g.world.agents.get(g.selfId)!.strategy} token="local" onLogout={() => setSession(null)} />;
  }
  const start = () => {
    const n = name.trim() || 'Você';
    setSession({ key: Date.now(), name: n, game: startLocal(n, LocalGame.saved()?.strategy ?? presetById('tit-for-tat')!.strategy) });
  };
  return (
    <div className="scene">
      <div className="mark">Pacto</div>
      <div className="scene-inner">
        <Matrix />
        <p className="line wr" style={{ '--d': '2.1s' } as React.CSSProperties}>Você não joga. Você ensina alguém a jogar.</p>
        <form className="ask wr" style={{ '--d': '2.5s' } as React.CSSProperties} onSubmit={(e) => { e.preventDefault(); start(); }}>
          <label htmlFor="nm">Como você se chama?</label>
          <input id="nm" value={name} onChange={(e) => setName(e.target.value)} maxLength={16} autoFocus autoComplete="off" spellCheck={false} />
          <button className={`go ${name.trim() ? 'on' : ''}`}>começar</button>
        </form>
      </div>
    </div>
  );
}
