/**
 * Sons curtos sintetizados (WebAudio), sem arquivos. Só para as SUAS negociações.
 * Cooperação mútua: acorde maior limpo. Ser traído: segunda menor grave e dissonante.
 * Trair quem cooperou: nota aguda e seca. Traição mútua: baque surdo. Recusa: um tique.
 */
let ctx: AudioContext | null = null;
let muted = (() => { try { return localStorage.getItem('pacto.mute') === '1'; } catch { return false; } })();

export function isMuted() { return muted; }
export function setMuted(m: boolean) {
  muted = m;
  try { localStorage.setItem('pacto.mute', m ? '1' : '0'); } catch {}
}

/** Precisa de um gesto do usuário (clique/tecla): chamado no primeiro input. */
export function unlockAudio() {
  try {
    ctx ??= new AudioContext();
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  } catch {}
}

function tone(freq: number, start: number, dur: number, gain: number, type: OscillatorType = 'sine') {
  if (!ctx) return;
  const t0 = ctx.currentTime + start;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t0);
  g.gain.setValueAtTime(0, t0);
  g.gain.linearRampToValueAtTime(gain, t0 + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g).connect(ctx.destination);
  o.start(t0);
  o.stop(t0 + dur + 0.05);
}

export type Outcome = 'cc' | 'betrayed' | 'betrayer' | 'dd' | 'refuse' | 'rankup' | 'break';

export function play(o: Outcome) {
  if (muted || !ctx || ctx.state !== 'running') return;
  const v = 0.07;
  switch (o) {
    case 'cc': // dó maior arpejado
      tone(523.25, 0, 0.5, v); tone(659.25, 0.04, 0.5, v * 0.8); tone(783.99, 0.08, 0.6, v * 0.7);
      break;
    case 'betrayer':
      tone(987.77, 0, 0.18, v * 0.9, 'triangle'); tone(1318.5, 0.05, 0.14, v * 0.5, 'triangle');
      break;
    case 'betrayed': // segunda menor grave
      tone(196, 0, 0.55, v * 1.1, 'triangle'); tone(207.65, 0, 0.55, v * 1.1, 'triangle');
      break;
    case 'dd':
      tone(110, 0, 0.25, v * 1.2); tone(82.4, 0.02, 0.3, v);
      break;
    case 'refuse':
      tone(1500, 0, 0.04, v * 0.4, 'square');
      break;
    case 'rankup':
      tone(783.99, 0, 0.2, v * 0.7); tone(1046.5, 0.07, 0.3, v * 0.7);
      break;
    case 'break':
      tone(146.83, 0, 0.4, v, 'sawtooth'); tone(155.56, 0.03, 0.4, v * 0.8, 'sawtooth');
      break;
  }
}
