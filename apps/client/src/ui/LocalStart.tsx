import { useState } from 'react';
import { presetById } from '@pacto/core';
import { LocalGame, startLocal } from '../local/localGame';
import { Game } from './Game';
import { Hero } from './Glyph';

/** Tela inicial do modo demonstração (tudo roda no navegador, contra bots). */
export function LocalStart() {
  const saved = LocalGame.saved();
  const [name, setName] = useState(saved?.name ?? '');
  const [session, setSession] = useState<{ key: number; name: string; game: LocalGame } | null>(null);

  if (session) {
    const g = session.game;
    const me = { id: g.selfId, username: session.name, isAdmin: false, sid: 1, wealth: 10, rank: null, seedLocked: true, allianceId: null, createdAt: Date.now() };
    return <Game key={session.key} me={me} strategy={g.world.agents.get(g.selfId)!.strategy} token="local" onLogout={() => setSession(null)} />;
  }
  return (
    <div className="auth">
      <div className="auth-hero">
        <div className="logo">Pacto</div>
        <p className="tagline">um dilema do prisioneiro iterado, com memória</p>
        <Hero />
        <ul className="pitch">
          <li>Você não controla o personagem: você <em>ensina</em> como ele decide.</li>
          <li>Cooperar rende para os dois. Trair rende só para você, até lembrarem.</li>
          <li>Cada um lembra do que você fez com <em>ele</em>. Não existe reputação global.</li>
        </ul>
      </div>
      <form className="auth-card" onSubmit={(e) => { e.preventDefault(); const n = name.trim() || 'Você'; setSession({ key: Date.now(), name: n, game: startLocal(n, LocalGame.saved()?.strategy ?? presetById('tit-for-tat')!.strategy) }); }}>
        <label>
          Seu nome
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="ex.: Capivara_Sábia" maxLength={16} autoFocus />
        </label>
        <button className="btn primary big">Jogar agora</button>
        <p className="fine">Demonstração: você joga contra 90 bots, tudo roda aqui no navegador. O modo multiplayer usa o servidor do jogo.</p>
      </form>
    </div>
  );
}
