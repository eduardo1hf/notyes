import { useEffect, useRef, useState } from 'react';
import type { Strategy } from '@pacto/core';
import { api, type Me } from '../api';
import { Connection } from '../net';
import { store, useGame } from '../store';
import { WorldRenderer } from '../world/renderer';
import { AdminPanel } from './AdminPanel';
import { HowToPlay } from './HowToPlay';
import { InspectCard, fmt, selectAgent } from './Panels';
import { AccountScene, LinkScene, AlliancesScene, AppearanceScene, Leaderboard, StatsPie } from './Scenes';
import { IS_LOCAL, setToken } from '../api';
import { StrategyEditor } from './StrategyEditor';
import { isMuted, setMuted } from '../world/sound';

const TOUCH = typeof matchMedia !== 'undefined' && matchMedia('(hover: none)').matches;

/** O jogo: o mundo em tela cheia, um número (sua riqueza) e quatro palavras. Nada mais fixo na tela. */
export function Game({ me, strategy: initialStrategy, token, onLogout, onMe }: { me: Me; strategy: Strategy; token: string; onLogout: () => void; onMe?: (me: Me) => void }) {
  const host = useRef<HTMLDivElement>(null);
  const renderer = useRef<WorldRenderer | null>(null);
  const conn = useRef<Connection | null>(null);
  const [strategy, setStrategy] = useState(initialStrategy);
  const [editing, setEditing] = useState(false);
  const [help, setHelp] = useState(false);
  const [alliances, setAlliances] = useState(false);
  const [mute, setMute] = useState(isMuted());
  const [look, setLook] = useState(false);
  const [account, setAccount] = useState(false);
  const [leaving, setLeaving] = useState(false);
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

  // Controle manual opcional: WASD/setas ou botão direito do mouse. Sem entrada, o personagem anda sozinho.
  useEffect(() => {
    const keys = new Set<string>();
    const map: Record<string, [number, number]> = { w: [0, -1], a: [-1, 0], s: [0, 1], d: [1, 0], arrowup: [0, -1], arrowleft: [-1, 0], arrowdown: [0, 1], arrowright: [1, 0] };
    const down = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.closest('input, select, textarea') || e.ctrlKey || e.metaKey) return;
      const k = e.key.toLowerCase();
      if (map[k]) { keys.add(k); e.preventDefault(); renderer.current?.followSelf(); }
    };
    const up = (e: KeyboardEvent) => keys.delete(e.key.toLowerCase());
    const blur = () => keys.clear();
    let manual = false;
    const t = setInterval(() => {
      let dx = 0, dy = 0;
      for (const k of keys) { dx += map[k][0]; dy += map[k][1]; }
      const m = keys.size ? null : renderer.current?.steerVector();
      if (m) { dx = m.dx; dy = m.dy; }
      if (keys.size || m) {
        conn.current?.send({ type: 'move', dx, dy });
        manual = true;
      } else if (manual) {
        conn.current?.send({ type: 'release' });
        manual = false;
      }
    }, 100);
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', blur);
    return () => { clearInterval(t); window.removeEventListener('keydown', down); window.removeEventListener('keyup', up); window.removeEventListener('blur', blur); };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.closest('input, select, textarea')) return;
      if (e.key === 'Escape') { selectAgent(null); setAlliances(false); }
      if (editing || help || admin) return;
      if (e.key === 'e') setEditing(true);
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
        <button onClick={() => setLook(true)}>aparência</button>
        <button onClick={() => setAlliances(true)}>alianças</button>
        <button onClick={() => setHelp(true)}>regras</button>
        <button onClick={() => { setMuted(!mute); setMute(!mute); }}>{mute ? 'sem som' : 'som'}</button>
        {me.isAdmin && <button onClick={() => setAdmin(true)}>admin</button>}
        {!IS_LOCAL && <button className={me.guest ? 'hot' : undefined} onClick={() => setAccount(true)}>{me.guest ? 'criar conta' : 'conta'}</button>}
        <button onClick={() => (me.guest ? setLeaving(true) : onLogout())}>sair</button>
      </nav>

      <Leaderboard onSelect={select} />
      <Wealth value={self?.wealth} />
      <StatsPie />

      {!connected && <div className="note">conectando…</div>}
      {connected && hint && <div className="note">Você é o círculo azul. Ele anda e decide sozinho.{TOUCH ? ' Para guiar, segure o dedo na direção desejada.' : ' Para guiar, use WASD ou segure o botão direito do mouse.'}</div>}
      {connected && !hint && !following && <button className="note recenter" onClick={() => renderer.current?.followSelf()}>voltar para mim</button>}

      {selectedId && <InspectCard onClose={() => selectAgent(null)} />}
      {toast && <div className="toast" onAnimationEnd={() => setToast(null)}>{toast}</div>}

      {alliances && <AlliancesScene onClose={() => setAlliances(false)} />}
      {look && <AppearanceScene onClose={() => setLook(false)} />}
      {(account || leaving) && me.guest && <LinkScene name={me.username} leaving={leaving} onClose={() => { setAccount(false); setLeaving(false); }} onLinked={(m) => { setAccount(false); setLeaving(false); onMe?.(m); }} onLogout={onLogout} />}
      {account && !me.guest && <AccountScene name={me.username} onClose={() => setAccount(false)} onToken={(t) => setToken(t)} onLogout={onLogout} />}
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
