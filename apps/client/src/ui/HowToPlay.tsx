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
          <h2>Como jogar</h2>
          <button className="icon-btn" onClick={onClose}>×</button>
        </header>
        <div className="modal-body">
          <ol className="steps">
            <li><b>Seu personagem anda sozinho</b> e encontra outros personagens.</li>
            <li>Em cada encontro, os dois escolhem <b>ao mesmo tempo</b>: <b className="c-coop">cooperar</b>, <b className="c-def">trair</b> ou <b className="c-ref">recusar</b>.</li>
            <li>Você decide <b>as regras</b> que ele segue, no botão <b>Estratégia</b>.</li>
            <li>Objetivo: ter a <b>maior riqueza</b>. Todo mundo começa com {rules?.startingWealth ?? 10}.</li>
          </ol>
          <div className="matrix-wrap">
            <table className="matrix">
              <thead><tr><th></th><th className="c-coop">ele coopera</th><th className="c-def">ele trai</th></tr></thead>
              <tbody>
                <tr><th className="c-coop">você coopera</th><td>({s(p.R)}, {s(p.R)})</td><td>({s(p.S)}, {s(p.T)})</td></tr>
                <tr><th className="c-def">você trai</th><td>({s(p.T)}, {s(p.S)})</td><td>({s(p.P)}, {s(p.P)})</td></tr>
              </tbody>
            </table>
            <p className="hint">Cada par é (seu ganho, ganho dele). Só a cooperação mútua cria riqueza nova.</p>
          </div>
          <ul className="facts">
            <li><b>Memória individual:</b> cada personagem lembra do que <i>você</i> fez com <i>ele</i>. Clique em alguém para ver o que você sabe dele.</li>
            <li>A riqueza de todos é pública. O tamanho de cada círculo cresce com a riqueza (em escala logarítmica).</li>
            <li>Alianças não obrigam ninguém a cooperar: elas são uma condição que as estratégias podem usar.</li>
            <li>A riqueza acima de {rules?.decayFloor ?? 10} se desgasta {((rules?.decayPerMinute ?? 0.005) * 100).toFixed(1)}% por minuto, igual para todos. Fortunas precisam ser mantidas.</li>
            <li>Seus primeiros {rules?.startingWealth ?? 10} pontos ficam protegidos até você ter {rules?.seedUnlockMinutes ?? 30} min de conta e {rules?.seedUnlockPartners ?? 8} parceiros diferentes: quem te trair nesse período não lucra com isso.</li>
          </ul>
          <p className="legend">
            <span><i className="sw coop" /> os dois cooperaram</span>
            <span><i className="sw mixed" /> um traiu</span>
            <span><i className="sw def" /> os dois traíram</span>
            <span><i className="sw ref" /> recusa</span>
          </p>
        </div>
      </div>
    </div>
  );
}
