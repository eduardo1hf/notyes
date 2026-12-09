import { useEffect, useState } from 'react';
import type { EventMove } from '@pacto/core';
import { api, type AllianceFull } from '../api';
import { store, useGame } from '../store';

const MOVE_ICON: Record<EventMove, string> = { C: '🤝', D: '🗡️', R: '✋', '-': '·' };

export const fmt = (n: number) => (n >= 10000 ? (n / 1000).toFixed(1) + 'k' : n >= 100 ? n.toFixed(0) : n.toFixed(1));

function ago(t: number, now: number) {
  const s = Math.max(0, Math.round(now - t));
  if (s < 60) return `${s}s`;
  if (s < 3600) return `${Math.floor(s / 60)}min`;
  return `${Math.floor(s / 3600)}h`;
}

export function NegotiationsPanel({ onSelect }: { onSelect: (id: string) => void }) {
  const mine = useGame((s) => s.mine);
  const [now, setNow] = useState(Date.now() / 1000);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now() / 1000), 1000);
    return () => clearInterval(t);
  }, []);
  if (!mine.length) return <p className="hint pad">Seu personagem ainda não negociou. Ele está procurando alguém…</p>;
  return (
    <ul className="neg-list">
      {mine.map((n, i) => {
        const cls = n.mine === 'R' || n.theirs === 'R' ? 'r' : n.mine === 'C' && n.theirs === 'C' ? 'cc' : n.mine === 'D' && n.theirs === 'D' ? 'dd' : n.mine === 'C' ? 'cd' : 'dc';
        return (
          <li key={i} className={`negrow ${cls}`} onClick={() => onSelect(n.otherId)}>
            <span className="moves">{MOVE_ICON[n.mine]}<small>vs</small>{MOVE_ICON[n.theirs]}</span>
            <span className="who">{n.otherName}</span>
            <span className={`delta ${n.delta > 0 ? 'pos' : n.delta < 0 ? 'neg' : ''}`}>{n.delta > 0 ? '+' : ''}{n.delta.toFixed(1)}</span>
            <span className="ago">{ago(n.t, now)}</span>
          </li>
        );
      })}
    </ul>
  );
}

export function RankingPanel({ onSelect }: { onSelect: (id: string) => void }) {
  const top = useGame((s) => s.leaderboard);
  const self = useGame((s) => s.self);
  const alliances = useGame((s) => s.alliances);
  return (
    <div>
      <ol className="rank-list">
        {top.map((p, i) => {
          const al = alliances.find((a) => a.id === p.allianceId);
          return (
            <li key={p.id} className={p.id === self?.id ? 'me' : ''} onClick={() => onSelect(p.id)}>
              <span className="pos">{i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : i + 1}</span>
              <span className="who">
                {p.name}
                {al && <i className="al-dot" style={{ background: hex(al.color) }} title={al.name} />}
              </span>
              <span className="w">{fmt(p.wealth)}</span>
            </li>
          );
        })}
      </ol>
      {self && self.rank > 20 && <p className="hint pad">Você: #{self.rank} com {fmt(self.wealth)}</p>}
    </div>
  );
}

export const hex = (c: number) => '#' + c.toString(16).padStart(6, '0');

export function AlliancesPanel() {
  const self = useGame((s) => s.self);
  const version = useGame((s) => s.alliances);
  const [list, setList] = useState<AllianceFull[]>([]);
  const [name, setName] = useState('');
  const [open, setOpen] = useState(true);
  const [msg, setMsg] = useState<string | null>(null);
  const reload = () => api.alliances().then((r) => setList(r.alliances)).catch(() => {});
  useEffect(() => {
    reload();
  }, [version]);
  const act = async (fn: () => Promise<unknown>, ok?: string) => {
    setMsg(null);
    try {
      await fn();
      if (ok) setMsg(ok);
      reload();
    } catch (e: any) {
      setMsg(e.message);
    }
  };
  const mine = list.find((a) => a.members.some((m) => m.id === self?.id));
  const pending = list.filter((a) => a.requests.some((r) => r.id === self?.id));
  return (
    <div className="pad alliances">
      {msg && <div className="hint">{msg}</div>}
      {mine ? (
        <div className="my-alliance" style={{ borderColor: hex(mine.color) }}>
          <h4><i className="al-dot" style={{ background: hex(mine.color) }} /> {mine.name} {mine.open ? '' : '🔒'}</h4>
          <p className="hint">Aliança não obriga ninguém a cooperar: use “Ele é da minha aliança” nas suas regras.</p>
          <ul className="members">
            {mine.members.sort((a, b) => b.wealth - a.wealth).map((m) => (
              <li key={m.id}>
                {m.id === mine.founderId ? '👑 ' : ''}{m.name} <span>{fmt(m.wealth)}</span>
                {self?.id === mine.founderId && m.id !== self.id && <button className="mini" onClick={() => act(() => api.allianceAction(mine.id, 'kick', m.id))}>expulsar</button>}
              </li>
            ))}
          </ul>
          {self?.id === mine.founderId && mine.requests.length > 0 && (
            <>
              <h5>Pedidos</h5>
              <ul className="members">
                {mine.requests.map((r) => (
                  <li key={r.id}>{r.name}
                    <button className="mini ok" onClick={() => act(() => api.allianceAction(mine.id, 'approve', r.id))}>aceitar</button>
                    <button className="mini" onClick={() => act(() => api.allianceAction(mine.id, 'reject', r.id))}>recusar</button>
                  </li>
                ))}
              </ul>
            </>
          )}
          <button className="btn ghost small" onClick={() => act(() => api.leaveAlliance(), 'Você saiu da aliança.')}>Sair da aliança</button>
        </div>
      ) : (
        <form className="create-alliance" onSubmit={(e) => { e.preventDefault(); act(() => api.createAlliance(name, open), 'Aliança criada!'); setName(''); }}>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Nome da nova aliança" maxLength={24} minLength={3} required />
          <label className="check"><input type="checkbox" checked={open} onChange={(e) => setOpen(e.target.checked)} /> aberta</label>
          <button className="btn primary small">Criar</button>
        </form>
      )}
      {pending.length > 0 && <p className="hint">⏳ Pedido enviado para: {pending.map((p) => p.name).join(', ')}</p>}
      <h5>Todas as alianças</h5>
      <ul className="alliance-list">
        {list.sort((a, b) => b.members.reduce((s, m) => s + m.wealth, 0) - a.members.reduce((s, m) => s + m.wealth, 0)).map((a) => (
          <li key={a.id}>
            <i className="al-dot" style={{ background: hex(a.color) }} />
            <b>{a.name}</b> {a.open ? '' : '🔒'}
            <span className="hint">{a.members.length} · {fmt(a.members.reduce((s, m) => s + m.wealth, 0))}</span>
            {!mine && !pending.includes(a) && <button className="mini" onClick={() => act(() => api.joinAlliance(a.id).then((r) => setMsg(r.result === 'joined' ? 'Você entrou!' : 'Pedido enviado ao fundador.')))}>{a.open ? 'entrar' : 'pedir'}</button>}
          </li>
        ))}
      </ul>
    </div>
  );
}

export function WealthChart({ height = 90 }: { height?: number }) {
  const history = useGame((s) => s.history);
  const self = useGame((s) => s.self);
  const pts = [...history];
  if (self) pts.push({ t: Date.now() / 1000, wealth: self.wealth });
  if (pts.length < 2) return <div className="chart-empty hint">O gráfico aparece com o tempo…</div>;
  const w = 260;
  const t0 = pts[0].t, t1 = pts[pts.length - 1].t;
  const max = Math.max(...pts.map((p) => p.wealth), 1);
  const min = Math.min(...pts.map((p) => p.wealth), 0);
  const x = (t: number) => ((t - t0) / Math.max(1, t1 - t0)) * w;
  const y = (v: number) => height - 6 - ((v - min) / Math.max(1e-6, max - min)) * (height - 14);
  const d = pts.map((p, i) => `${i ? 'L' : 'M'}${x(p.t).toFixed(1)},${y(p.wealth).toFixed(1)}`).join(' ');
  const up = pts[pts.length - 1].wealth >= pts[0].wealth;
  return (
    <svg viewBox={`0 0 ${w} ${height}`} className="chart" preserveAspectRatio="none" role="img" aria-label="Evolução da riqueza">
      <defs>
        <linearGradient id="g" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor={up ? '#3ddc97' : '#ff5d73'} stopOpacity="0.35" />
          <stop offset="1" stopColor={up ? '#3ddc97' : '#ff5d73'} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={`${d} L${w},${height} L0,${height} Z`} fill="url(#g)" />
      <path d={d} fill="none" stroke={up ? '#3ddc97' : '#ff5d73'} strokeWidth="2" vectorEffect="non-scaling-stroke" />
      <text x="4" y="12" className="chart-label">{fmt(max)}</text>
      <text x="4" y={height - 4} className="chart-label">{fmt(min)}</text>
    </svg>
  );
}

export function InspectCard({ onClose }: { onClose: () => void }) {
  const info = useGame((s) => s.inspect);
  const selfId = useGame((s) => s.selfId);
  const alliances = useGame((s) => s.alliances);
  if (!info) return <div className="inspect card"><p className="hint">Carregando…</p></div>;
  const m = info.memory;
  const al = alliances.find((a) => a.id === info.allianceId);
  const isMe = info.id === selfId;
  return (
    <div className="inspect card">
      <header>
        <b>{info.name}</b> {info.bot && <span className="badge">bot</span>} {isMe && <span className="badge me">você</span>}
        <button className="icon-btn" onClick={onClose}>✕</button>
      </header>
      <div className="inspect-wealth">💰 {fmt(info.wealth)} <span className="hint">riqueza pública</span></div>
      {al && <div className="hint"><i className="al-dot" style={{ background: hex(al.color) }} /> {al.name}</div>}
      {isMe ? <p className="hint">Este é o seu personagem.</p> : !m || m.n + m.refusals === 0 ? (
        <p className="hint">❓ Vocês nunca negociaram. Você não sabe nada sobre a reputação dele.</p>
      ) : (
        <div className="memory">
          <div className="mem-title">👁️ O que <b>você</b> sabe dele</div>
          <div className="mem-grid">
            <div><b>{m.n}</b><span>negociações</span></div>
            <div className="pos"><b>{m.coop}</b><span>cooperou</span></div>
            <div className="neg"><b>{m.defect}</b><span>traiu</span></div>
            <div><b>{m.n ? Math.round((m.coop / m.n) * 100) : 0}%</b><span>confiança</span></div>
            <div className={m.balance >= 0 ? 'pos' : 'neg'}><b>{m.balance >= 0 ? '+' : ''}{m.balance.toFixed(1)}</b><span>saldo da relação</span></div>
            <div><b>{m.refusals}</b><span>recusou</span></div>
          </div>
          <div className="recent">
            Últimas decisões dele: {m.recent.split('').map((c, i) => <i key={i} className={`dot ${c === 'C' ? 'cc' : 'dd'}`} title={c === 'C' ? 'cooperou' : 'traiu'} />)}
          </div>
          {m.lastTheirs && <div className="hint">Da última vez ele {m.lastTheirs === 'C' ? 'cooperou 🤝' : 'traiu 🗡️'} e você {m.lastMine === 'C' ? 'cooperou' : 'traiu'}.</div>}
        </div>
      )}
      <p className="fine">A estratégia dele é secreta. Você só vê o comportamento.</p>
    </div>
  );
}

export function selectAgent(id: string | null) {
  store.set({ selectedId: id, inspect: null });
}
