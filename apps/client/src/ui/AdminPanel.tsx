import { useEffect, useState } from 'react';
import type { GameConfig } from '@pacto/core';
import { api } from '../api';

const LABELS: Record<string, string> = {
  'economy.payoffs.R': 'Ambos cooperam (R)', 'economy.payoffs.S': 'Otário (S)', 'economy.payoffs.T': 'Tentação (T)', 'economy.payoffs.P': 'Ambos traem (P)',
  'economy.startingWealth': 'Riqueza inicial', 'economy.decayPerMinute': 'Depreciação por minuto (fração)', 'economy.decayFloor': 'Piso da depreciação',
  'economy.encounterFee': 'Taxa por negociação', 'economy.pairWindowSec': 'Janela do par (s)', 'economy.pairFreeMints': 'Cooperações integrais por par/janela',
  'economy.pairMinMintFactor': 'Fator mínimo por par', 'antiAbuse.seedUnlockMinutes': 'Semente: minutos', 'antiAbuse.seedUnlockPartners': 'Semente: parceiros',
  'antiAbuse.anomalyAction': 'Ação em anomalia (flag/freeze)', 'antiAbuse.registrationsPerIpPerHour': 'Contas por IP/hora', 'antiAbuse.strategyUpdatesPerMinute': 'Mudanças de estratégia/min',
  'world.width': 'Largura do mundo', 'world.height': 'Altura do mundo', 'world.speed': 'Velocidade (un/s)', 'world.encounterRadius': 'Raio de encontro',
  'world.senseRadius': 'Raio de percepção', 'world.homeRadius': 'Raio do território', 'world.homeDrift': 'Deriva do território (un/s)',
  'world.agentCooldownSec': 'Pausa após negociar (s)', 'world.pairCooldownSec': 'Pausa entre o mesmo par (s)', 'world.refuseCooldownSec': 'Pausa após recusa (s)',
  'world.maxAllianceSize': 'Máx. membros por aliança', 'world.dormantAfterHours': 'Dormência após (h offline)',
};

function flatten(o: any, prefix = ''): [string, any][] {
  return Object.entries(o).flatMap(([k, v]) => (typeof v === 'object' && v !== null ? flatten(v, prefix + k + '.') : [[prefix + k, v] as [string, any]]));
}
function unflatten(entries: [string, any][]) {
  const out: any = {};
  for (const [k, v] of entries) {
    const parts = k.split('.');
    let o = out;
    for (const p of parts.slice(0, -1)) o = o[p] ??= {};
    o[parts[parts.length - 1]] = v;
  }
  return out;
}

export function AdminPanel({ onClose }: { onClose: () => void }) {
  const [cfg, setCfg] = useState<GameConfig | null>(null);
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [stats, setStats] = useState<any>(null);
  const [flags, setFlags] = useState<any[]>([]);
  const [msg, setMsg] = useState<string | null>(null);

  const load = () => {
    api.adminConfig().then((r) => {
      setCfg(r.config);
      setDraft(Object.fromEntries(flatten(r.config).map(([k, v]) => [k, String(v)])));
    });
    api.adminStats().then(setStats);
    api.adminFlags().then((r) => setFlags(r.flags));
  };
  useEffect(load, []);

  const save = async () => {
    setMsg(null);
    try {
      const entries = Object.entries(draft).map(([k, v]) => [k, k === 'antiAbuse.anomalyAction' ? v : Number(v)] as [string, any]);
      await api.adminSaveConfig(unflatten(entries));
      setMsg('✅ Configuração aplicada ao mundo em tempo real.');
      load();
    } catch (e: any) {
      setMsg('❌ ' + e.message);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal admin" onClick={(e) => e.stopPropagation()}>
        <header className="modal-head">
          <h2>⚙️ Administração</h2>
          <button className="icon-btn" onClick={onClose}>✕</button>
        </header>
        <div className="modal-body">
          {stats && (
            <div className="stat-row">
              <div><b>{stats.population}</b><span>personagens</span></div>
              <div><b>{stats.humans}</b><span>humanos</span></div>
              <div><b>{stats.online}</b><span>online</span></div>
              <div><b>{stats.totalWealth.toFixed(0)}</b><span>riqueza total</span></div>
              <div><b>{stats.gini.toFixed(2)}</b><span>Gini</span></div>
              <div><b>{stats.totals.negotiations}</b><span>negociações</span></div>
            </div>
          )}
          <h3>Economia e regras</h3>
          {cfg && (
            <div className="config-grid">
              {Object.keys(draft).map((k) => (
                <label key={k}>
                  <span>{LABELS[k] ?? k}</span>
                  <input value={draft[k]} onChange={(e) => setDraft({ ...draft, [k]: e.target.value })} />
                </label>
              ))}
            </div>
          )}
          <h3>🚩 Padrões suspeitos ({flags.length})</h3>
          {flags.length === 0 ? <p className="hint">Nenhum fluxo assimétrico suspeito detectado.</p> : (
            <table className="table">
              <thead><tr><th>Vítima</th><th>Beneficiário</th><th>Negociações</th><th>% otário</th><th>Valor</th></tr></thead>
              <tbody>{flags.map((f, i) => <tr key={i}><td>{f.victim.slice(0, 8)}</td><td>{f.beneficiary.slice(0, 8)}</td><td>{f.negotiations}</td><td>{(f.suckerRate * 100).toFixed(0)}%</td><td>{f.amount.toFixed(1)}</td></tr>)}</tbody>
            </table>
          )}
        </div>
        <footer className="modal-foot">
          {msg && <span className="hint">{msg}</span>}
          <button className="btn primary" onClick={save}>Aplicar</button>
        </footer>
      </div>
    </div>
  );
}
