import { PRESETS, type Rng } from '@pacto/core';

const ANIMALS = ['Capivara', 'Tucano', 'Jaguar', 'Arara', 'Lontra', 'Quati', 'Tatu', 'Mico', 'Boto', 'Sabiá', 'Gavião', 'Coruja', 'Raposa', 'Lobo', 'Ema', 'Jabuti', 'Preguiça', 'Tamanduá', 'Sagui', 'Bem-te-vi'];
const ADJ = ['Leal', 'Astuto', 'Sereno', 'Veloz', 'Sábio', 'Ousado', 'Calmo', 'Esperto', 'Gentil', 'Sombrio', 'Feliz', 'Bravo'];

export function botName(rng: Rng, i: number): string {
  const a = ANIMALS[rng.int(ANIMALS.length)].replace(/[^\p{L}]/gu, '');
  const b = ADJ[rng.int(ADJ.length)];
  return `${a}${b}${i}`.slice(0, 16);
}

/** Distribuição inicial de estratégias dos bots (todas as predefinidas, exceto "Recluso" que é rara). */
const WEIGHTS: Record<string, number> = {
  'always-cooperate': 3, 'always-defect': 3, 'tit-for-tat': 3, 'grim-trigger': 2, random: 2, pavlov: 2,
  'generous-tft': 2, 'tit-for-two-tats': 1, 'suspicious-tft': 1, loyal: 2, opportunist: 2, reputation: 1, survivor: 1, refuser: 0.3,
};

export function pickBotPreset(rng: Rng): string {
  const total = Object.values(WEIGHTS).reduce((s, x) => s + x, 0);
  let r = rng.next() * total;
  for (const p of PRESETS) {
    r -= WEIGHTS[p.id] ?? 0;
    if (r <= 0) return p.id;
  }
  return 'tit-for-tat';
}

export const ALLIANCE_COLORS = [0xf2a541, 0x6c8cff, 0x4cc9a0, 0xe86a92, 0xa77bf3, 0x5bc0eb, 0xf25f5c, 0x9bc53d, 0xffd166, 0x06d6a0];
export const BOT_ALLIANCE_NAMES = ['Guardiões', 'Cartel do Sul', 'Mercadores', 'Lobos da Serra', 'Cooperativa', 'Liga Dourada'];
