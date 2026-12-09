import type { Strategy } from './types';

export interface Preset {
  id: string;
  name: string;
  emoji: string;
  /** Explicação curta, para iniciantes. */
  summary: string;
  strategy: Strategy;
}

const C = { do: 'cooperate' } as const;
const D = { do: 'defect' } as const;
const R = { do: 'refuse' } as const;

export const PRESETS: Preset[] = [
  {
    id: 'always-cooperate', name: 'Sempre Cooperar', emoji: '😇',
    summary: 'Confia em todo mundo, sempre.',
    strategy: { name: 'Sempre Cooperar', rules: [], otherwise: C },
  },
  {
    id: 'always-defect', name: 'Sempre Trair', emoji: '😈',
    summary: 'Nunca confia. Trai todo mundo.',
    strategy: { name: 'Sempre Trair', rules: [], otherwise: D },
  },
  {
    id: 'tit-for-tat', name: 'Olho por Olho', emoji: '🪞',
    summary: 'Começa cooperando e depois repete o que o outro fez da última vez.',
    strategy: {
      name: 'Olho por Olho (Tit for Tat)',
      rules: [{ if: { type: 'theirLastMove', move: 'defect' }, then: D }],
      otherwise: C,
    },
  },
  {
    id: 'grim-trigger', name: 'Rancoroso', emoji: '🧊',
    summary: 'Coopera até ser traído uma vez. Depois, trai aquele jogador para sempre.',
    strategy: {
      name: 'Rancoroso (Grim Trigger)',
      rules: [{ if: { type: 'everBetrayedMe' }, then: D }],
      otherwise: C,
    },
  },
  {
    id: 'random', name: 'Imprevisível', emoji: '🎲',
    summary: 'Joga uma moeda: 50% coopera, 50% trai.',
    strategy: { name: 'Imprevisível (Random)', rules: [], otherwise: { do: 'cooperate', chance: 0.5, else: 'defect' } },
  },
  {
    id: 'pavlov', name: 'Pavlov', emoji: '🔔',
    summary: 'Se a última rodada foi boa, repete. Se foi ruim, muda.',
    strategy: {
      name: 'Pavlov (ganhou fica, perdeu muda)',
      rules: [
        { if: { type: 'neverMet' }, then: C, label: 'Primeiro encontro' },
        { if: { type: 'and', all: [{ type: 'myLastMove', move: 'cooperate' }, { type: 'theirLastMove', move: 'cooperate' }] }, then: C },
        { if: { type: 'and', all: [{ type: 'myLastMove', move: 'defect' }, { type: 'theirLastMove', move: 'cooperate' }] }, then: D },
        { if: { type: 'and', all: [{ type: 'myLastMove', move: 'cooperate' }, { type: 'theirLastMove', move: 'defect' }] }, then: D },
      ],
      otherwise: C,
    },
  },
  {
    id: 'generous-tft', name: 'Olho por Olho Generoso', emoji: '🤝',
    summary: 'Como Olho por Olho, mas perdoa uma traição 30% das vezes.',
    strategy: {
      name: 'Olho por Olho Generoso',
      rules: [{ if: { type: 'theirLastMove', move: 'defect' }, then: { do: 'cooperate', chance: 0.3, else: 'defect' } }],
      otherwise: C,
    },
  },
  {
    id: 'tit-for-two-tats', name: 'Paciente', emoji: '🐢',
    summary: 'Só revida depois de ser traído duas vezes seguidas.',
    strategy: {
      name: 'Paciente (Tit for Two Tats)',
      rules: [{ if: { type: 'betrayedRecently', last: 2, atLeast: 2 }, then: D }],
      otherwise: C,
    },
  },
  {
    id: 'suspicious-tft', name: 'Desconfiado', emoji: '🤨',
    summary: 'Trai no primeiro encontro e depois copia o outro.',
    strategy: {
      name: 'Desconfiado',
      rules: [
        { if: { type: 'neverMet' }, then: D },
        { if: { type: 'theirLastMove', move: 'defect' }, then: D },
      ],
      otherwise: C,
    },
  },
  {
    id: 'loyal', name: 'Aliado Fiel', emoji: '🛡️',
    summary: 'Sempre coopera com a aliança. Com os outros, joga Olho por Olho.',
    strategy: {
      name: 'Aliado Fiel',
      rules: [
        { if: { type: 'allied' }, then: C },
        { if: { type: 'neverMet' }, then: { do: 'cooperate', chance: 0.8, else: 'defect' } },
        { if: { type: 'betrayedRecently', last: 2, atLeast: 2 }, then: D },
      ],
      otherwise: C,
    },
  },
  {
    id: 'opportunist', name: 'Oportunista', emoji: '🦊',
    summary: 'Recusa os muito pobres, trai desconhecidos às vezes e retalia quem trai.',
    strategy: {
      name: 'Oportunista',
      rules: [
        { if: { type: 'wealthRatio', op: 'lt', value: 0.25 }, then: R, label: 'Muito mais pobre' },
        { if: { type: 'neverMet' }, then: { do: 'defect', chance: 0.2, else: 'cooperate' } },
        { if: { type: 'theirLastMove', move: 'defect' }, then: D },
      ],
      otherwise: C,
    },
  },
  {
    id: 'reputation', name: 'Juiz', emoji: '⚖️',
    summary: 'Coopera com quem coopera mais de 80% das vezes; desconfia dos outros.',
    strategy: {
      name: 'Juiz',
      rules: [
        { if: { type: 'neverMet' }, then: C },
        { if: { type: 'coopRate', op: 'gt', value: 80 }, then: C },
        { if: { type: 'coopRate', op: 'lt', value: 40 }, then: R },
      ],
      otherwise: { do: 'cooperate', chance: 0.5, else: 'defect' },
    },
  },
  {
    id: 'survivor', name: 'Sobrevivente', emoji: '🪫',
    summary: 'Quando está pobre (menos de 5), só negocia com quem confia.',
    strategy: {
      name: 'Sobrevivente',
      rules: [
        {
          if: { type: 'myWealth', op: 'lt', value: 5 },
          then: {
            rules: [{ if: { type: 'coopRate', op: 'gte', value: 75 }, then: C }],
            otherwise: R,
          },
          label: 'Modo econômico',
        },
        { if: { type: 'theirLastMove', move: 'defect' }, then: D },
      ],
      otherwise: C,
    },
  },
  {
    id: 'refuser', name: 'Recluso', emoji: '🐚',
    summary: 'Recusa toda negociação. Nunca perde, nunca ganha.',
    strategy: { name: 'Recluso', rules: [], otherwise: R },
  },
];

export function presetById(id: string): Preset | undefined {
  return PRESETS.find((p) => p.id === id);
}
