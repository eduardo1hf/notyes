import { useEffect, useRef, useState } from 'react';
import type { Strategy } from '@pacto/core';
import { api, type Me } from '../api';
import { Connection } from '../net';
import { store, useGame } from '../store';
import { WorldRenderer } from '../world/renderer';
import { AdminPanel } from './AdminPanel';
import { HowToPlay } from './HowToPlay';
import { InspectCard, fmt, selectAgent } from './Panels';
import { RankingScene } from './Scenes';
import { StrategyEditor } from './StrategyEditor';

/** O jogo: o mundo em tela cheia, um número (sua riqueza) e quatro palavras. Nada mais fixo na tela. */
export function Game({ me, strategy: initialStrategy, token, onLogout }: { me: Me; strategy: Strategy; token: string; onLogout: () => void }) {
  const host = useRef<HTMLDivElement>(null);
  const renderer = useRef<WorldRenderer | null>(null);
  const conn = useRef<Connection | null>(null);
  const [strategy, setStrategy] = useState(initialStrategy);
  const [editing, setEditing] = useState(false);
  const [help, setHelp] = useState(false);
  const [ranking, setRanking] = useState(false);
  const [admin, setAdmin] = useState(false);
  const [following, setFollowing] = useState(true);
  const [toast, setToast] = useState<string | null>(null);
  const [hint, setHint] = useState(() => !localStorage.getItem('pacto.hintSeen'));
  const self = useGame((s) => s.self);
  const connected = useGame((s) => s.connected);
  const selectedId = useGame((s) => s.selectedId);

  useEffect(() => {
    const c = new Connection(token, onLogout);
    conn.current = c;
    c.connect();
    const r = new WorldRenderer();
    renderer.current = r;
    r.onViewChange = (v) => c.send({ type: 'view', ...v });
    r.onSelect = (id) => {
      selectAgent(id);
      if (id) c.send({ type: 'inspect', id });
    };
    r.onCameraChange = (cam) => setFollowing(cam.follow);
    r.init(host.current!);
    api.history().then((h) => store.set({ history: h.history })).catch(() => {});
    return () => {
      c.close();
      r.destroy();
      store.reset();
    };
  }, [token]);

  useEffect(() => {
    if (!hint) return;
    const t = setTimeout(() => { setHint(false); localStorage.setItem('pacto.hintSeen', '1'); }, 9000);
    return () => clearTimeout(t);
  }, [hint]);

  useEffect(() => {
    if (!selectedId) return;
    conn.current?.send({ type: 'inspect', id: selectedId });
    const t = setInterval(() => conn.current?.send({ type: 'inspect', id: selectedId }), 2000);
    return () => clearInterval(t);
  }, [selectedId]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.closest('input, select, textarea')) return;
      if (e.key === 'Escape') { selectAgent(null); setRanking(false); }
      if (editing || help || admin) return;
      if (e.key === 'e') setEditing(true);
      if (e.key === 'r') setRanking((v) => !v);
      if (e.key === ' ') { e.preventDefault(); renderer.current?.followSelf(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [editing, help, admin]);

  const select = (id: string) => {
    selectAgent(id);
    conn.current?.send({ type: 'inspect', id });
  };

  return (
    <div className="game">
      <div className="world" ref={host} />

      <nav className="menu">
        <button onClick={() => setEditing(true)}>estratégia</button>
        <button onClick={() => setRanking(true)}>ranking</button>
        <button onClick={() => setHelp(true)}>regras</button>
        {me.isAdmin && <button onClick={() => setAdmin(true)}>admin</button>}
        <button onClick={onLogout}>sair</button>
      </nav>

      <Wealth value={self?.wealth} />

      {!connected && <div className="note">conectando…</div>}
      {connected && hint && <div className="note">Seu personagem é o círculo azul. Ele decide sozinho; você muda como ele pensa em <button onClick={() => setEditing(true)}>estratégia</button>.</div>}
      {connected && !hint && !following && <button className="note recenter" onClick={() => renderer.current?.followSelf()}>voltar para mim</button>}

      {selectedId && <InspectCard onClose={() => selectAgent(null)} />}
      {toast && <div className="toast" onAnimationEnd={() => setToast(null)}>{toast}</div>}

      {ranking && <RankingScene onClose={() => setRanking(false)} onSelect={(id) => { setRanking(false); select(id); }} />}
      {editing && (
        <StrategyEditor
          initial={strategy}
          onClose={() => setEditing(false)}
          onSaved={(s) => {
            setStrategy(s);
            setEditing(false);
            setToast('Estratégia aplicada.');
          }}
        />
      )}
      {help && <HowToPlay onClose={() => setHelp(false)} />}
      {admin && <AdminPanel onClose={() => setAdmin(false)} />}
    </div>
  );
}

/** A riqueza como um único número que conta até o valor novo. */
function Wealth({ value }: { value?: number }) {
  const [shown, setShown] = useState(value ?? 0);
  const [dir, setDir] = useState<0 | 1 | -1>(0);
  const cur = useRef(shown);
  useEffect(() => {
    if (value === undefined) return;
    const from = cur.current, to = value;
    if (Math.abs(to - from) < 0.005) return;
    setDir(to > from ? 1 : -1);
    const t0 = performance.now();
    let raf = 0;
    const step = (t: number) => {
      const k = Math.min(1, (t - t0) / 600);
      const e = 1 - (1 - k) ** 3;
      cur.current = from + (to - from) * e;
      setShown(cur.current);
      if (k < 1) raf = requestAnimationFrame(step);
      else setDir(0);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [value]);
  if (value === undefined) return null;
  return <div className={`wealth ${dir > 0 ? 'up' : dir < 0 ? 'down' : ''}`} title="sua riqueza">{fmt(shown)}</div>;
}
