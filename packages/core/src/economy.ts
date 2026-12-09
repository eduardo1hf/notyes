import type { EconomyConfig } from './config';
import type { SimpleMove } from './reputation';

export interface Party {
  wealth: number;
  /** Parte do saldo que não pode ser transferida (semente bloqueada). */
  protectedAmount: number;
  /** Conta congelada pelo anti-abuso: nada que ela perde é transferido. */
  frozen: boolean;
}

export interface Resolution {
  deltaA: number;
  deltaB: number;
  /** Riqueza criada (cooperação mútua). */
  minted: number;
  /** Riqueza que passou de um jogador para outro. */
  transferred: number;
  /** Riqueza destruída (taxas, perdas da semente, perdas sem contraparte). */
  burned: number;
}

export function rawPayoff(cfg: EconomyConfig, a: SimpleMove, b: SimpleMove): [number, number] {
  const { R, S, T, P } = cfg.payoffs;
  if (a === 'C' && b === 'C') return [R, R];
  if (a === 'C' && b === 'D') return [S, T];
  if (a === 'D' && b === 'C') return [T, S];
  return [P, P];
}

/**
 * Fator de criação de riqueza para um par que já cooperou `ccInWindow` vezes
 * na janela atual. Integral até `pairFreeMints`, depois decai harmonicamente,
 * nunca abaixo de `pairMinMintFactor`.
 */
export function pairMintFactor(cfg: EconomyConfig, ccInWindow: number): number {
  const free = cfg.pairFreeMints;
  if (ccInWindow < free) return 1;
  const over = ccInWindow - free + 1;
  const f = free > 0 ? free / (free + over) : 0;
  return Math.max(cfg.pairMinMintFactor, f);
}

/**
 * Resolve uma negociação de forma conservativa:
 *  1. Aplica a matriz de pagamentos.
 *  2. Ganhos positivos de ambos (criação de riqueza) são multiplicados pelo fator do par.
 *  3. Ninguém perde mais do que tem; o oponente só recebe o que foi realmente pago.
 *  4. Perdas que saem da parte protegida (semente bloqueada) ou de conta congelada
 *     são queimadas, não transferidas.
 *  5. Taxa de encontro (opcional) é queimada.
 */
export function resolveNegotiation(
  cfg: EconomyConfig,
  moveA: SimpleMove,
  moveB: SimpleMove,
  A: Party,
  B: Party,
  mintFactor = 1,
): Resolution {
  let [a, b] = rawPayoff(cfg, moveA, moveB);
  let minted = 0;
  let transferred = 0;
  let burned = 0;

  if (a > 0 && b > 0) {
    a *= mintFactor;
    b *= mintFactor;
    minted = a + b;
  } else if (a < 0 && b < 0) {
    // configuração exótica: ambos perdem; tudo é queimado
    a = -Math.min(-a, Math.max(0, A.wealth));
    b = -Math.min(-b, Math.max(0, B.wealth));
    burned += -a - b;
  } else if (a < 0 || b < 0) {
    // Um lado paga; o outro só recebe o que foi efetivamente transferível.
    const aPays = a < 0;
    const payer = aPays ? A : B;
    const lossRaw = aPays ? -a : -b;
    const gainRaw = Math.max(0, aPays ? b : a);
    const loss = Math.min(lossRaw, Math.max(0, payer.wealth));
    const transferable = payer.frozen ? 0 : Math.max(0, Math.min(loss, payer.wealth - payer.protectedAmount));
    const fromLoss = Math.min(gainRaw, transferable);
    const extra = Math.max(0, gainRaw - lossRaw); // matriz de soma positiva
    const gain = fromLoss + extra;
    transferred += fromLoss;
    minted += extra;
    burned += loss - fromLoss;
    if (aPays) {
      a = -loss;
      if (b >= 0) b = gain;
    } else {
      b = -loss;
      if (a >= 0) a = gain;
    }
  } else {
    if (a > 0) minted += a;
    if (b > 0) minted += b;
  }

  if (cfg.encounterFee > 0) {
    const feeA = Math.min(cfg.encounterFee, Math.max(0, A.wealth + a));
    const feeB = Math.min(cfg.encounterFee, Math.max(0, B.wealth + b));
    a -= feeA;
    b -= feeB;
    burned += feeA + feeB;
  }

  return { deltaA: a, deltaB: b, minted, transferred, burned };
}

/** Depreciação proporcional uniforme acima do piso, para um intervalo de `dtSec` segundos. */
export function applyDecay(cfg: EconomyConfig, wealth: number, dtSec: number): number {
  if (cfg.decayPerMinute <= 0 || wealth <= cfg.decayFloor) return wealth;
  const factor = Math.pow(1 - cfg.decayPerMinute, dtSec / 60);
  return cfg.decayFloor + (wealth - cfg.decayFloor) * factor;
}
