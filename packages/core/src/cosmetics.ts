/**
 * Aparência dos círculos: cor do preenchimento e da borda. Puramente visual, sem efeito econômico.
 * As duas cores viajam num único número (campo "skin" do snapshot): fill * 2^24 + stroke.
 */
export const BOT_COLORS = [
  0xe4572e, 0xf2a541, 0xf4d35e, 0x76b041, 0x17bebb, 0x9b5de5, 0xf15bb5, 0xc44536,
  0x8ac926, 0xff924c, 0xb08968, 0x6a4c93, 0x2a9d8f, 0xe9c46a, 0xd62828, 0x80b918,
];
export const PLAYER_FILL = 0x1e88e5;

export function darken(color: number, k = 0.62): number {
  const r = Math.round(((color >> 16) & 255) * k), g = Math.round(((color >> 8) & 255) * k), b = Math.round((color & 255) * k);
  return (r << 16) | (g << 8) | b;
}

export function packSkin(fill: number, stroke: number): number {
  return (fill & 0xffffff) * 0x1000000 + (stroke & 0xffffff);
}

export function unpackSkin(skin: number): { fill: number; stroke: number } {
  // Valores antigos (0 a 15) eram índices de paleta.
  if (!Number.isFinite(skin) || skin < 16) {
    const fill = BOT_COLORS[Math.max(0, Math.floor(skin || 0)) % BOT_COLORS.length];
    return { fill, stroke: darken(fill) };
  }
  return { fill: Math.floor(skin / 0x1000000) & 0xffffff, stroke: skin % 0x1000000 };
}

export const botSkin = (i: number) => {
  const fill = BOT_COLORS[i % BOT_COLORS.length];
  return packSkin(fill, darken(fill));
};
export const DEFAULT_PLAYER_SKIN = packSkin(PLAYER_FILL, darken(PLAYER_FILL));

export function validColor(x: unknown): x is number {
  return typeof x === 'number' && Number.isInteger(x) && x >= 0 && x <= 0xffffff;
}
