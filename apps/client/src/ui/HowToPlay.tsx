import { useEffect, useState } from 'react';
import { api } from '../api';

/** As regras numa cena só: a matriz e quatro frases. */
export function HowToPlay({ onClose }: { onClose: () => void }) {
  const [rules, setRules] = useState<any>(null);
  useEffect(() => {
    api.rules().then(setRules).catch(() => {});
  }, []);
  const p = rules?.payoffs ?? { R: 1, S: -2, T: 2, P: 0 };
  const s = (n: number) => (n > 0 ? `+${n}` : `${n}`).replace('-', '−');
  return (
    <div className="stage" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <button className="stage-close" onClick={onClose} aria-label="Fechar">×</button>
      <div className="stage-inner rules-scene">
        <table className="pay">
          <thead><tr><th /><th className="c-coop">ele coopera</th><th className="c-def">ele trai</th></tr></thead>
          <tbody>
            <tr><th className="c-coop">você coopera</th><td>({s(p.R)}, {s(p.R)})</td><td>({s(p.S)}, {s(p.T)})</td></tr>
            <tr><th className="c-def">você trai</th><td>({s(p.T)}, {s(p.S)})</td><td>({s(p.P)}, {s(p.P)})</td></tr>
          </tbody>
        </table>
        <p className="ed-hint">Cada par é (seu ganho, ganho dele). Recusar não muda nada para ninguém.</p>
        <ol className="rules-list">
          <li>Seu personagem encontra os outros e os dois escolhem ao mesmo tempo. Quem decide por ele é a sua <i>estratégia</i>.</li>
          <li>Cada um lembra só do que viveu: não existe reputação pública. Clique em alguém para ver o que você sabe dele.</li>
          <li>A riqueza acima de {rules?.decayFloor ?? 10} se desgasta {((rules?.decayPerMinute ?? 0.005) * 100).toFixed(1)}% por minuto. Fortuna parada encolhe.</li>
          <li>Seus primeiros {rules?.startingWealth ?? 10} pontos ficam protegidos até você ter {rules?.seedUnlockMinutes ?? 30} minutos de jogo e {rules?.seedUnlockPartners ?? 8} parceiros diferentes.</li>
          <li>Para guiar o personagem: WASD, setas, botão direito do mouse ou, no celular, segure o dedo na direção desejada.</li>
        </ol>
      </div>
    </div>
  );
}
