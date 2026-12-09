/**
 * Configuração do jogo. Tudo aqui é ajustável pelo administrador em tempo real
 * (persistido em `economy_config`), sem alteração de código.
 */
export interface Payoffs {
  /** Recompensa: ambos cooperam. */
  R: number;
  /** Otário: eu coopero, ele trai. */
  S: number;
  /** Tentação: eu traio, ele coopera. */
  T: number;
  /** Punição: ambos traem. */
  P: number;
}

export interface EconomyConfig {
  payoffs: Payoffs;
  startingWealth: number;
  /** Fração da riqueza acima de `decayFloor` que se deprecia por minuto (0.001 = 0,1%/min). */
  decayPerMinute: number;
  decayFloor: number;
  /** Taxa queimada de cada participante por negociação (0 = desligada). */
  encounterFee: number;
  /** Janela (s) para contar cooperações mútuas repetidas entre o mesmo par. */
  pairWindowSec: number;
  /** Quantas cooperações mútuas por par/janela geram riqueza integral. */
  pairFreeMints: number;
  /** Fator mínimo de criação de riqueza para pares muito repetidos (nunca zero). */
  pairMinMintFactor: number;
}

export interface AntiAbuseConfig {
  /** Semente inicial não transferível até a conta ter esta idade (min)... */
  seedUnlockMinutes: number;
  /** ...e ter negociado com este número de parceiros distintos. */
  seedUnlockPartners: number;
  /** "flag" apenas registra; "freeze" queima transferências saindo da conta suspeita. */
  anomalyAction: 'flag' | 'freeze';
  registrationsPerIpPerHour: number;
  strategyUpdatesPerMinute: number;
}

export interface WorldConfig {
  width: number;
  height: number;
  /** Velocidade (unidades/s). Igual para todos: riqueza não dá vantagem de movimento. */
  speed: number;
  /** Distância máxima entre as BORDAS de dois círculos para haver encontro (eles não se sobrepõem). */
  encounterRadius: number;
  senseRadius: number;
  /** Raio do território: cada personagem circula perto de um "lar" que deriva lentamente (0 = sem território). */
  homeRadius: number;
  /** Velocidade de deriva do lar (unidades/s). */
  homeDrift: number;
  agentCooldownSec: number;
  pairCooldownSec: number;
  refuseCooldownSec: number;
  maxAllianceSize: number;
  dormantAfterHours: number;
}

export interface GameConfig {
  economy: EconomyConfig;
  antiAbuse: AntiAbuseConfig;
  world: WorldConfig;
}

export const DEFAULT_CONFIG: GameConfig = {
  economy: {
    payoffs: { R: 1, S: -2, T: 2, P: 0 },
    startingWealth: 10,
    decayPerMinute: 0.005,
    decayFloor: 10,
    encounterFee: 0,
    pairWindowSec: 3600,
    pairFreeMints: 8,
    pairMinMintFactor: 0.1,
  },
  antiAbuse: {
    seedUnlockMinutes: 30,
    seedUnlockPartners: 8,
    anomalyAction: 'flag',
    registrationsPerIpPerHour: 5,
    strategyUpdatesPerMinute: 10,
  },
  world: {
    width: 2000,
    height: 2000,
    speed: 60,
    encounterRadius: 3,
    senseRadius: 160,
    homeRadius: 260,
    homeDrift: 3,
    agentCooldownSec: 4,
    pairCooldownSec: 45,
    refuseCooldownSec: 6,
    maxAllianceSize: 12,
    dormantAfterHours: 72,
  },
};

export function cloneConfig(c: GameConfig): GameConfig {
  return JSON.parse(JSON.stringify(c));
}

type Range = [number, number];
const NUM_LIMITS: Record<string, Range> = {
  'economy.payoffs.R': [-100, 100],
  'economy.payoffs.S': [-100, 100],
  'economy.payoffs.T': [-100, 100],
  'economy.payoffs.P': [-100, 100],
  'economy.startingWealth': [0, 1000],
  'economy.decayPerMinute': [0, 0.5],
  'economy.decayFloor': [0, 10000],
  'economy.encounterFee': [0, 100],
  'economy.pairWindowSec': [0, 7 * 86400],
  'economy.pairFreeMints': [0, 10000],
  'economy.pairMinMintFactor': [0, 1],
  'antiAbuse.seedUnlockMinutes': [0, 100000],
  'antiAbuse.seedUnlockPartners': [0, 1000],
  'antiAbuse.registrationsPerIpPerHour': [1, 10000],
  'antiAbuse.strategyUpdatesPerMinute': [1, 1000],
  'world.width': [200, 50000],
  'world.height': [200, 50000],
  'world.speed': [1, 1000],
  'world.encounterRadius': [1, 500],
  'world.senseRadius': [0, 5000],
  'world.homeRadius': [0, 50000],
  'world.homeDrift': [0, 1000],
  'world.agentCooldownSec': [0, 3600],
  'world.pairCooldownSec': [0, 86400],
  'world.refuseCooldownSec': [0, 3600],
  'world.maxAllianceSize': [2, 1000],
  'world.dormantAfterHours': [1, 100000],
};

/**
 * Mescla e valida uma configuração parcial enviada pelo administrador.
 * Lança erro com mensagem legível se algum campo for inválido.
 */
export function mergeConfig(base: GameConfig, patch: unknown): GameConfig {
  const out = cloneConfig(base);
  if (typeof patch !== 'object' || patch === null) throw new Error('config deve ser um objeto');
  const walk = (src: any, dst: any, path: string) => {
    for (const [k, v] of Object.entries(src)) {
      const p = path ? `${path}.${k}` : k;
      if (!(k in dst)) throw new Error(`campo desconhecido: ${p}`);
      if (typeof dst[k] === 'object' && dst[k] !== null) {
        if (typeof v !== 'object' || v === null) throw new Error(`${p} deve ser objeto`);
        walk(v, dst[k], p);
      } else if (p === 'antiAbuse.anomalyAction') {
        if (v !== 'flag' && v !== 'freeze') throw new Error(`${p} deve ser "flag" ou "freeze"`);
        dst[k] = v;
      } else {
        const lim = NUM_LIMITS[p];
        if (typeof v !== 'number' || !Number.isFinite(v)) throw new Error(`${p} deve ser número`);
        if (lim && (v < lim[0] || v > lim[1])) throw new Error(`${p} fora do intervalo [${lim[0]}, ${lim[1]}]`);
        dst[k] = v;
      }
    }
  };
  walk(patch, out, '');
  return out;
}
