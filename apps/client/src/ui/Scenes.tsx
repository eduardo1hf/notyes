import { useEffect, useState } from 'react';
import { BOT_COLORS, DEFAULT_PLAYER_SKIN, PLAYER_FILL, darken, unpackSkin } from '@pacto/core';
import { api, type Me } from '../api';
import { store, useGame } from '../store';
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

/** Pizza das suas decisões: quantas vezes você cooperou, traiu e recusou. */
export function StatsPie() {
  const stats = useGame((s) => s.self?.stats);
  const parts = [
    { k: 'cooperou', v: stats?.coop ?? 0, c: 'var(--coop)' },
    { k: 'traiu', v: stats?.defect ?? 0, c: 'var(--defect)' },
    { k: 'recusou', v: stats?.refuse ?? 0, c: 'var(--refuse)' },
  ];
  const total = parts.reduce((s, p) => s + p.v, 0);
  let acc = 0;
  const R = 40;
  const arcs = parts.filter((p) => p.v > 0).map((p) => {
    const a0 = (acc / total) * Math.PI * 2 - Math.PI / 2;
    acc += p.v;
    const a1 = (acc / total) * Math.PI * 2 - Math.PI / 2;
    const d = p.v === total
      ? `M0,${-R} A${R},${R} 0 1 1 -0.01,${-R} Z`
      : `M0,0 L${(Math.cos(a0) * R).toFixed(2)},${(Math.sin(a0) * R).toFixed(2)} A${R},${R} 0 ${a1 - a0 > Math.PI ? 1 : 0} 1 ${(Math.cos(a1) * R).toFixed(2)},${(Math.sin(a1) * R).toFixed(2)} Z`;
    return <path key={p.k} d={d} fill={p.c} />;
  });
  return (
    <div className="pie" title="Suas decisões nas negociações">
      <svg viewBox="-44 -44 88 88" role="img" aria-label={`Você cooperou ${parts[0].v} vezes, traiu ${parts[1].v} e recusou ${parts[2].v}`}>
        {total === 0 ? <circle r={R} fill="none" stroke="var(--line-2)" strokeWidth="1.5" /> : arcs}
      </svg>
      <ul>
        {parts.map((p) => (
          <li key={p.k}><i style={{ background: p.c }} />{p.k}<b>{p.v}</b></li>
        ))}
      </ul>
    </div>
  );
}

const hex6 = (n: number) => '#' + n.toString(16).padStart(6, '0');
const SWATCHES = [PLAYER_FILL, ...BOT_COLORS, 0xece6e2, 0x0c0c0c];

/** Personalizar o personagem: cor do círculo e cor da borda. Só visual. */
export function AppearanceScene({ onClose }: { onClose: () => void }) {
  const sid = useGame((s) => s.self?.sid);
  const cur = unpackSkin((sid !== undefined ? store.entities.get(sid)?.skin : undefined) ?? DEFAULT_PLAYER_SKIN);
  const [fill, setFill] = useState(cur.fill);
  const [stroke, setStroke] = useState(cur.stroke);
  const [err, setErr] = useState<string | null>(null);
  const apply = async () => {
    try { await api.setCosmetics(fill, stroke); onClose(); } catch (e: any) { setErr(e.message); }
  };
  const row = (label: string, value: number, set: (n: number) => void) => (
    <div className="sw-row">
      <span className="lbl">{label}</span>
      <div className="sws">
        {SWATCHES.map((c) => (
          <button key={c} className={c === value ? 'on' : ''} style={{ background: hex6(c) }} onClick={() => set(c)} aria-label={hex6(c)} />
        ))}
        <label className="other">outra<input type="color" value={hex6(value)} onChange={(e) => set(parseInt(e.target.value.slice(1), 16))} /></label>
      </div>
    </div>
  );
  return (
    <div className="stage" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <button className="stage-close" onClick={onClose} aria-label="Fechar">×</button>
      <div className="stage-inner look">
        <svg viewBox="-70 -70 140 140" className="look-preview"><circle r="58" fill={hex6(fill)} stroke={hex6(stroke)} strokeWidth="11" /></svg>
        {row('círculo', fill, (c) => { setFill(c); setStroke(darken(c)); })}
        {row('borda', stroke, setStroke)}
        <footer className="ed-foot">
          <span className="err">{err}</span>
          <button className="go alt" onClick={onClose}>cancelar</button>
          <button className="go on" onClick={apply}>aplicar</button>
        </footer>
      </div>
    </div>
  );
}

/** Visitante: cria nome e senha para guardar o mesmo personagem; ou sai sabendo que vai perdê-lo. */
export function LinkScene({ name, leaving, onClose, onLinked, onLogout }: { name: string; leaving: boolean; onClose: () => void; onLinked: (me: Me) => void; onLogout: () => void }) {
  const [user, setUser] = useState('');
  const [pw, setPw] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const link = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    try {
      const r = await api.link(user, pw);
      onLinked(r.player);
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="stage" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <button className="stage-close" onClick={onClose} aria-label="Fechar">×</button>
      <form className="stage-inner acct" onSubmit={link}>
        <p className="line">{leaving ? 'Se sair agora, este personagem se perde.' : 'Guarde este personagem.'}</p>
        <p className="fine">Você está jogando como {name}, sem cadastro. Crie um nome e uma senha: a riqueza, a reputação e as alianças continuam as mesmas.</p>
        <label htmlFor="lk-nm">Nome</label>
        <input id="lk-nm" value={user} onChange={(e) => setUser(e.target.value)} autoComplete="username" minLength={3} maxLength={16} required autoFocus spellCheck={false} />
        <label htmlFor="lk-pw">Senha (8 ou mais caracteres)</label>
        <input id="lk-pw" type="password" autoComplete="new-password" minLength={8} maxLength={128} value={pw} onChange={(e) => setPw(e.target.value)} required />
        {err && <p className="err">{err}</p>}
        <div className="row">
          <button className="go on" disabled={busy}>{busy ? '…' : 'criar conta'}</button>
          {leaving && <button type="button" className="go alt" onClick={onLogout}>sair mesmo assim</button>}
        </div>
      </form>
    </div>
  );
}

/** Conta: trocar a senha e encerrar as sessões em outros aparelhos. */
export function AccountScene({ name, onClose, onToken, onLogout }: { name: string; onClose: () => void; onToken: (t: string) => void; onLogout: () => void }) {
  const [cur, setCur] = useState('');
  const [next, setNext] = useState('');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const change = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      const r = await api.changePassword(cur, next);
      onToken(r.token);
      setCur(''); setNext('');
      setMsg({ ok: true, text: 'Senha trocada. Os outros aparelhos foram desconectados.' });
    } catch (err: any) {
      setMsg({ ok: false, text: err.message });
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="stage" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <button className="stage-close" onClick={onClose} aria-label="Fechar">×</button>
      <form className="stage-inner acct" onSubmit={change}>
        <p className="line">{name}</p>
        <label htmlFor="pw-cur">Senha atual</label>
        <input id="pw-cur" type="password" autoComplete="current-password" value={cur} onChange={(e) => setCur(e.target.value)} required />
        <label htmlFor="pw-new">Nova senha (8 ou mais caracteres)</label>
        <input id="pw-new" type="password" autoComplete="new-password" minLength={8} maxLength={128} value={next} onChange={(e) => setNext(e.target.value)} required />
        {msg && <p className={msg.ok ? 'okmsg' : 'err'}>{msg.text}</p>}
        <div className="row">
          <button className="go on" disabled={busy}>trocar senha</button>
          <button type="button" className="go alt" onClick={async () => { try { await api.logoutAll(); } catch {} onLogout(); }}>sair de todos os aparelhos</button>
        </div>
      </form>
    </div>
  );
}
