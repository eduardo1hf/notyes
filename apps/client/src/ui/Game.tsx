import { useEffect, useRef, useState } from 'react';
import type { Strategy } from '@pacto/core';
import { api, type Me } from '../api';
import { Connection } from '../net';
import { store, useGame } from '../store';
import { WorldRenderer } from '../world/renderer';
import { AdminPanel } from './AdminPanel';
import { HowToPlay } from './HowToPlay';
import { AlliancesPanel, InspectCard, NegotiationsPanel, RankingPanel, WealthChart, fmt, selectAgent } from './Panels';
import { StrategyEditor } from './StrategyEditor';
import { M } from './Glyph';

type Tab = 'neg' | 'rank' | 'al' | 'chart';

export function Game({ me, strategy: initialStrategy, token, onLogout }: { me: Me; strategy: Strategy; token: string; onLogout: () => void }) {
  const host = useRef<HTMLDivElement>(null);
  const renderer = useRef<WorldRenderer | null>(null);
  const conn = useRef<Connection | null>(null);
  const [strategy, setStrategy] = useState(initialStrategy);
  const [editing, setEditing] = useState(false);
  const [help, setHelp] = useState(() => !localStorage.getItem('pacto.helpSeen'));
  const [admin, setAdmin] = useState(false);
  const [tab, setTab] = useState<Tab>('neg');
  const [panelOpen, setPanelOpen] = useState(() => window.innerWidth > 800);
  const [following, setFollowing] = useState(true);
  const [toast, setToast] = useState<string | null>(null);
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

  // atualiza a ficha do personagem selecionado periodicamente
  useEffect(() => {
    if (!selectedId) return;
    conn.current?.send({ type: 'inspect', id: selectedId });
    const t = setInterval(() => conn.current?.send({ type: 'inspect', id: selectedId }), 2000);
    return () => clearInterval(t);
  }, [selectedId]);

  const select = (id: string) => {
    selectAgent(id);
    conn.current?.send({ type: 'inspect', id });
  };

  const stats = self?.stats;
  const coopPct = stats && stats.coop + stats.defect > 0 ? (stats.coop / (stats.coop + stats.defect)) * 100 : 50;

  return (
    <div className="game">
      <div className="world" ref={host} />

      <header className="hud">
        <div className="brand">Pacto</div>
        <div className="hud-stat wealth" title="Sua riqueza">
          <span className="label">Riqueza</span>
          <b>{self ? fmt(self.wealth) : '—'}</b>
          {self?.seedLocked && <span className="seed" title="Seus primeiros pontos estão protegidos contra exploração">semente protegida</span>}
        </div>
        <div className="hud-stat" title="Posição no ranking mundial">
          <span className="label">Ranking</span>
          <b>#{self?.rank ?? '—'}<small>/{self?.population ?? '—'}</small></b>
        </div>
        <div className="hud-stat coopbar" title="Suas decisões: cooperação × traição">
          <span className="label"><M m="C" /> {stats?.coop ?? 0}&ensp;<M m="D" /> {stats?.defect ?? 0}&ensp;<M m="R" /> {stats?.refuse ?? 0}</span>
          <div className="bar"><i style={{ width: `${coopPct}%` }} /></div>
        </div>
        <div className="hud-actions">
          <button className="btn primary" onClick={() => setEditing(true)}>Estratégia</button>
          <button className="btn ghost" onClick={() => setHelp(true)} title="Como jogar">Regras</button>
          {me.isAdmin && <button className="btn ghost" onClick={() => setAdmin(true)} title="Administração">Admin</button>}
          <button className="btn ghost" onClick={onLogout} title="Sair">Sair</button>
        </div>
      </header>

      {!connected && <div className="conn">Conectando ao mundo…</div>}

      <div className="strategy-chip" onClick={() => setEditing(true)} title="Editar estratégia">
        <span className="hint">estratégia</span> {strategy.name}
      </div>

      <aside className={`panel ${panelOpen ? 'open' : ''}`}>
        <button className="panel-toggle" onClick={() => setPanelOpen(!panelOpen)}>{panelOpen ? 'Fechar painel' : 'Abrir painel'}</button>
        <nav className="tabs">
          <button className={tab === 'neg' ? 'on' : ''} onClick={() => setTab('neg')}>Negociações</button>
          <button className={tab === 'rank' ? 'on' : ''} onClick={() => setTab('rank')}>Ranking</button>
          <button className={tab === 'al' ? 'on' : ''} onClick={() => setTab('al')}>Alianças</button>
          <button className={`only-mobile ${tab === 'chart' ? 'on' : ''}`} onClick={() => setTab('chart')}>Gráfico</button>
        </nav>
        <div className="panel-body">
          {tab === 'neg' && <NegotiationsPanel onSelect={select} />}
          {tab === 'rank' && <RankingPanel onSelect={select} />}
          {tab === 'al' && <AlliancesPanel />}
          {tab === 'chart' && <div className="pad"><WealthChart height={140} /></div>}
        </div>
      </aside>

      <div className="chart-card card only-desktop">
        <div className="card-title">riqueza <i>w</i>(<i>t</i>)</div>
        <WealthChart />
      </div>

      {selectedId && <InspectCard onClose={() => selectAgent(null)} />}

      <div className="zoom">
        <button onClick={() => renderer.current?.zoomBy(1.25)} aria-label="Aproximar">+</button>
        <button onClick={() => renderer.current?.zoomBy(0.8)} aria-label="Afastar">−</button>
        <button className={following ? 'on' : ''} onClick={() => renderer.current?.followSelf()} aria-label="Seguir meu personagem" title="Seguir meu personagem">◎</button>
      </div>

      {toast && <div className="toast" onAnimationEnd={() => setToast(null)}>{toast}</div>}

      {editing && (
        <StrategyEditor
          initial={strategy}
          onClose={() => setEditing(false)}
          onSaved={(s) => {
            setStrategy(s);
            setEditing(false);
            setToast('Estratégia aplicada. Seu personagem já está usando as novas regras.');
          }}
        />
      )}
      {help && <HowToPlay onClose={() => { setHelp(false); localStorage.setItem('pacto.helpSeen', '1'); }} />}
      {admin && <AdminPanel onClose={() => setAdmin(false)} />}
    </div>
  );
}
