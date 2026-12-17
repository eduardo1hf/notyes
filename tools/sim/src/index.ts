import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DEFAULT_CONFIG } from '@pacto/core';
import * as S from './scenarios';

const here = dirname(fileURLToPath(import.meta.url));
const which = process.argv.slice(2);
const quick = which.includes('--quick');
const names = which.filter((x) => !x.startsWith('--'));

const all: Record<string, () => S.Report> = {
  tournament: () => S.tournament(10, quick ? 60 : 180),
  inflation: () => S.inflation(quick ? 120 : 360),
  evolution: () => S.evolution(quick ? 120 : 480),
  evolutionNoHome: () => S.evolution(quick ? 120 : 480, 3, undefined, 12, 'todas, SEM territórios locais', (c) => { c.world.homeRadius = 0; }),
  evolutionNice: () => S.evolution(quick ? 120 : 480, 11, ['always-cooperate', 'always-defect', 'tit-for-tat', 'random', 'pavlov'], 30, 'clássicas, 30 de cada'),
  sybil: () => S.sybil(),
  collusion: () => S.collusion(),
  cartel: () => S.cartel(quick ? 60 : 240),
  revolution: () => S.revolution(quick ? 120 : 360),
  performance: () => S.performance(),
};

const selected = names.length ? names : Object.keys(all);
let md = `# Notyes — Resultados das simulações econômicas\n\nGerado por \`pnpm sim\` em ${new Date().toISOString()} usando o mesmo motor (\`@pacto/core\`) do servidor.\n\n`;
md += `Parâmetros padrão: matriz R=${DEFAULT_CONFIG.economy.payoffs.R}, S=${DEFAULT_CONFIG.economy.payoffs.S}, T=${DEFAULT_CONFIG.economy.payoffs.T}, P=${DEFAULT_CONFIG.economy.payoffs.P}; depreciação ${(DEFAULT_CONFIG.economy.decayPerMinute * 100).toFixed(2)}%/min acima de ${DEFAULT_CONFIG.economy.decayFloor}; cooldown de par ${DEFAULT_CONFIG.world.pairCooldownSec}s; ${DEFAULT_CONFIG.economy.pairFreeMints} cooperações integrais por par/hora; semente bloqueada por ${DEFAULT_CONFIG.antiAbuse.seedUnlockMinutes} min e ${DEFAULT_CONFIG.antiAbuse.seedUnlockPartners} parceiros.\n\n`;
const data: Record<string, unknown> = {};
for (const n of selected) {
  const t0 = Date.now();
  process.stderr.write(`→ ${n}... `);
  const r = all[n]();
  process.stderr.write(`${((Date.now() - t0) / 1000).toFixed(1)}s\n`);
  md += `## ${r.title}\n\n${r.md}\n`;
  data[n] = r.data;
}
const outDir = resolve(here, '../out');
mkdirSync(outDir, { recursive: true });
writeFileSync(resolve(outDir, 'report.md'), md);
writeFileSync(resolve(outDir, 'report.json'), JSON.stringify(data));
console.log(md);
