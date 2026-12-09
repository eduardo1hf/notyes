import { useEffect, useState } from 'react';
import { api } from '../api';

export function HowToPlay({ onClose }: { onClose: () => void }) {
  const [rules, setRules] = useState<any>(null);
  useEffect(() => {
    api.rules().then(setRules).catch(() => {});
  }, []);
  const p = rules?.payoffs ?? { R: 1, S: -2, T: 2, P: 0 };
  const s = (n: number) => (n > 0 ? `+${n}` : `${n}`);
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal help" onClick={(e) => e.stopPropagation()}>
        <header className="modal-head">
          <h2>❓ Como jogar</h2>
          <button className="icon-btn" onClick={onClose}>✕</button>
        </header>
        <div className="modal-body">
          <ol className="steps">
            <li><b>Seu personagem anda sozinho</b> e encontra outros personagens.</li>
            <li>Em cada encontro, os dois escolhem <b>ao mesmo tempo</b>: 🤝 cooperar, 🗡️ trair ou ✋ recusar.</li>
            <li>Você decide <b>as regras</b> que ele segue, no botão <b>🧠 Estratégia</b>.</li>
            <li>Objetivo: ter a <b>maior riqueza</b>. Todo mundo começa com {rules?.startingWealth ?? 10}.</li>
          </ol>
          <table className="table matrix">
            <thead><tr><th></th><th>Ele 🤝</th><th>Ele 🗡️</th></tr></thead>
            <tbody>
              <tr><th>Você 🤝</th><td className="pos">Você {s(p.R)} · Ele {s(p.R)}</td><td className="neg">Você {s(p.S)} · Ele {s(p.T)}</td></tr>
              <tr><th>Você 🗡️</th><td className="pos">Você {s(p.T)} · Ele {s(p.S)}</td><td>Você {s(p.P)} · Ele {s(p.P)}</td></tr>
            </tbody>
          </table>
          <ul className="facts">
            <li>👁️ <b>Memória individual:</b> cada personagem lembra do que <i>você</i> fez com <i>ele</i>. Clique em alguém para ver o que você sabe dele.</li>
            <li>💰 A riqueza de todos é pública. O tamanho de cada bolinha cresce com a riqueza (em escala logarítmica).</li>
            <li>🛡️ Alianças não obrigam ninguém a cooperar: elas são uma condição que as estratégias podem usar.</li>
            <li>⏳ A riqueza acima de {rules?.decayFloor ?? 10} se desgasta {((rules?.decayPerMinute ?? 0.005) * 100).toFixed(1)}% por minuto, igual para todos. Fortunas precisam ser mantidas.</li>
            <li>🔒 Seus primeiros {rules?.startingWealth ?? 10} pontos ficam protegidos até você ter {rules?.seedUnlockMinutes ?? 30} min de conta e {rules?.seedUnlockPartners ?? 8} parceiros diferentes: quem te trair nesse período não lucra com isso.</li>
          </ul>
          <p className="legend">
            <span><i className="dot cc" /> os dois cooperaram</span>
            <span><i className="dot cd" /> um traiu</span>
            <span><i className="dot dd" /> os dois traíram</span>
            <span><i className="dot r" /> recusa</span>
          </p>
        </div>
      </div>
    </div>
  );
}
