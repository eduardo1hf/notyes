import { useEffect, useState } from 'react';
import { useGame } from '../store';
import { AlliancesPanel, fmt } from './Panels';

/** Ranking como uma cena inteira: barras que crescem a partir do eixo, como num gráfico do 3b1b. */
export function RankingScene({ onClose, onSelect }: { onClose: () => void; onSelect: (id: string) => void }) {
  const top = useGame((s) => s.leaderboard).slice(0, 10);
  const self = useGame((s) => s.self);
  const [grown, setGrown] = useState(false);
  const [view, setView] = useState<'players' | 'alliances'>('players');
  useEffect(() => {
    const r = requestAnimationFrame(() => requestAnimationFrame(() => setGrown(true)));
    return () => cancelAnimationFrame(r);
  }, [view]);
  const rows = [...top];
  const meIn = rows.some((p) => p.id === self?.id);
  const max = Math.max(1, ...rows.map((p) => p.wealth), self?.wealth ?? 0);
  return (
    <div className="stage" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <button className="stage-close" onClick={onClose} aria-label="Fechar">×</button>
      <div className="stage-inner">
        <nav className="switch">
          <button className={view === 'players' ? 'on' : ''} onClick={() => { setGrown(false); setView('players'); }}>jogadores</button>
          <button className={view === 'alliances' ? 'on' : ''} onClick={() => setView('alliances')}>alianças</button>
        </nav>
        {view === 'players' ? (
          <div className="bars">
            {rows.map((p, i) => (
              <Bar key={p.id} n={i + 1} name={p.name} w={p.wealth} max={max} me={p.id === self?.id} grown={grown} delay={i * 0.05} onClick={() => onSelect(p.id)} />
            ))}
            {!meIn && self && (
              <>
                <div className="gap">⋮</div>
                <Bar n={self.rank} name="você" w={self.wealth} max={max} me grown={grown} delay={rows.length * 0.05} />
              </>
            )}
          </div>
        ) : (
          <AlliancesPanel />
        )}
      </div>
    </div>
  );
}

function Bar({ n, name, w, max, me, grown, delay, onClick }: { n: number; name: string; w: number; max: number; me: boolean; grown: boolean; delay: number; onClick?: () => void }) {
  return (
    <div className={`bar-row ${me ? 'me' : ''}`} onClick={onClick}>
      <span className="n">{n}</span>
      <span className="name">{name}</span>
      <span className="track"><i style={{ width: grown ? `${(w / max) * 100}%` : 0, transitionDelay: `${delay}s` }} /></span>
      <span className="v">{fmt(w)}</span>
    </div>
  );
}

/** Ranking sempre visível no canto, como nos jogos .io: os 10 primeiros e você. */
export function Leaderboard({ onSelect }: { onSelect: (id: string) => void }) {
  const top = useGame((s) => s.leaderboard).slice(0, 10);
  const self = useGame((s) => s.self);
  const meIn = top.some((p) => p.id === self?.id);
  return (
    <ol className="lb">
      {top.map((p, i) => (
        <li key={p.id} className={p.id === self?.id ? 'me' : ''} onClick={() => onSelect(p.id)}>
          <span className="n">{i + 1}</span><span className="name">{p.id === self?.id ? 'você' : p.name}</span><span className="v">{fmt(p.wealth)}</span>
        </li>
      ))}
      {!meIn && self && (
        <li className="me">
          <span className="n">{self.rank}</span><span className="name">você</span><span className="v">{fmt(self.wealth)}</span>
        </li>
      )}
    </ol>
  );
}

/** Alianças numa cena própria. */
export function AlliancesScene({ onClose }: { onClose: () => void }) {
  return (
    <div className="stage" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <button className="stage-close" onClick={onClose} aria-label="Fechar">×</button>
      <div className="stage-inner"><AlliancesPanel /></div>
    </div>
  );
}
