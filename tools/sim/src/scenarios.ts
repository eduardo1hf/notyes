import { PRESETS, presetById, type Strategy } from '@pacto/core';
import { buildWorld, config, run, sample, type Group, type Sample } from './harness';
import { f1, f2, gini, mean, median, pct, sparkline, spearman, topShare } from './metrics';

export interface Report {
  title: string;
  md: string;
  data: unknown;
}

const ALL_TOURNAMENT = PRESETS.map((p) => p.id);

function strategyTable(s: Sample, ref?: Sample): string {
  const rows = Object.entries(s.byTag).sort((a, b) => b[1].mean - a[1].mean);
  let md = '| Estratégia | Agentes | Riqueza média | ' + (ref ? 'Início | ' : '') + '\n|---|---|---|' + (ref ? '---|' : '') + '\n';
  for (const [tag, v] of rows) {
    const name = presetById(tag)?.name ?? tag;
    md += `| ${name} | ${v.n} | ${f1(v.mean)} | ${ref ? f1(ref.byTag[tag]?.mean ?? 0) + ' |' : ''}\n`;
  }
  return md;
}

function inequalityLine(samples: Sample[]): string {
  const g = samples.map((s) => gini(s.wealths));
  const tot = samples.map((s) => s.total);
  return `Riqueza total ${sparkline(tot)} (${f1(tot[0])} → ${f1(tot[tot.length - 1])}) · Gini ${sparkline(g)} (${f2(g[0])} → ${f2(g[g.length - 1])})`;
}

function mobility(a: Sample, b: Sample) {
  const idx = new Map(b.ids.map((id, i) => [id, i]));
  const wa: number[] = [], wb: number[] = [];
  a.ids.forEach((id, i) => {
    const j = idx.get(id);
    if (j !== undefined) {
      wa.push(a.wealths[i]);
      wb.push(b.wealths[j]);
    }
  });
  const rho = spearman(wa, wb);
  // fração do quintil inferior em `a` que chegou à metade superior em `b`
  const n = wa.length;
  const orderA = wa.map((v, i) => [v, i] as const).sort((x, y) => x[0] - y[0]);
  const orderB = wb.map((v, i) => [v, i] as const).sort((x, y) => x[0] - y[0]);
  const rankB = new Array(n);
  orderB.forEach(([, i], k) => (rankB[i] = k));
  const bottom = orderA.slice(0, Math.floor(n / 5)).map(([, i]) => i);
  const top = orderA.slice(n - Math.floor(n / 10)).map(([, i]) => i);
  const rose = bottom.filter((i) => rankB[i] >= n / 2).length / Math.max(1, bottom.length);
  const fell = top.filter((i) => rankB[i] < n / 2).length / Math.max(1, top.length);
  return { rho, rose, fell };
}

/** 1. Torneio: todas as estratégias predefinidas convivendo. */
export function tournament(perPreset = 12, minutes = 180, seed = 1): Report {
  const cfg = config();
  const groups: Group[] = ALL_TOURNAMENT.map((id) => ({ preset: id, count: perPreset }));
  const w = buildWorld(cfg, groups, seed);
  const samples = run(w, minutes, 10);
  const last = samples[samples.length - 1];
  const mid = samples.find((s) => s.min === 60) ?? samples[1];
  const mob = mobility(mid, last);
  const negPerAgentMin = last.negotiations / w.agents.size / minutes;
  let md = `População: ${w.agents.size} agentes (${perPreset} por estratégia), ${minutes} min simulados, mundo ${cfg.world.width}×${cfg.world.height}.\n\n`;
  md += strategyTable(last) + '\n';
  md += `* ${inequalityLine(samples)}\n`;
  md += `* Top 10% detém ${pct(topShare(last.wealths, 0.1))} da riqueza; mediana ${f1(median(last.wealths))}, média ${f1(mean(last.wealths))}.\n`;
  md += `* Mobilidade (60 min → fim): Spearman ${f2(mob.rho)}; ${pct(mob.rose)} do quintil mais pobre subiu para a metade superior; ${pct(mob.fell)} do decil mais rico caiu para a metade inferior.\n`;
  md += `* Negociações: ${last.negotiations} (${f2(negPerAgentMin)} por agente por minuto); recusas: ${w.totals.refusals}.\n`;
  md += `* Fluxos: criada ${f1(w.totals.minted)}, transferida ${f1(w.totals.transferred)}, queimada ${f1(w.totals.burned)}, depreciada ${f1(w.totals.decayed)}.\n`;
  return { title: 'Torneio com todas as estratégias', md, data: { samples: samples.map((s) => ({ min: s.min, total: s.total, gini: gini(s.wealths), byTag: s.byTag })), mob } };
}

/** 2. Inflação: população 100% cooperativa, com e sem depreciação. */
export function inflation(minutes = 360): Report {
  const res: Record<string, Sample[]> = {};
  for (const [label, decay] of [['sem depreciação', 0], ['depreciação padrão', config().economy.decayPerMinute]] as const) {
    const cfg = config((c) => (c.economy.decayPerMinute = decay));
    const w = buildWorld(cfg, [{ preset: 'always-cooperate', count: 120 }], 2);
    res[label] = run(w, minutes, 20);
  }
  let md = `120 agentes "Sempre Cooperar" (o pior caso de inflação), ${minutes} min.\n\n| Configuração | Riqueza total ao longo do tempo | Final | Média por agente |\n|---|---|---|---|\n`;
  for (const [label, s] of Object.entries(res)) {
    const tot = s.map((x) => x.total);
    md += `| ${label} | ${sparkline(tot)} | ${f1(tot[tot.length - 1])} | ${f1(tot[tot.length - 1] / 120)} |\n`;
  }
  const d = res['depreciação padrão'].map((x) => x.total);
  const growthLastHour = (d[d.length - 1] - d[d.length - 4]) / d[d.length - 4];
  md += `\nCom depreciação, crescimento na última hora: ${pct(growthLastHour)} (convergindo para o equilíbrio renda = depreciação). Sem depreciação, o crescimento é linear e ilimitado.\n`;
  return { title: 'Inflação', md, data: Object.fromEntries(Object.entries(res).map(([k, v]) => [k, v.map((x) => x.total)])) };
}

/** 3. Dinâmica evolutiva (replicador por imitação): quem sobrevive? */
export function evolution(minutes = 480, seed = 3, start: string[] = ALL_TOURNAMENT, perPreset = 12, label = 'todas', patch?: (c: ReturnType<typeof config>) => void): Report {
  const cfg = config(patch);
  const w = buildWorld(cfg, start.map((id) => ({ preset: id, count: perPreset })), seed);
  const history: Record<string, number>[] = [];
  const count = () => {
    const c: Record<string, number> = {};
    for (const a of w.agents.values()) c[a.tag] = (c[a.tag] ?? 0) + 1;
    return c;
  };
  history.push(count());
  let rngState = seed * 7919;
  const rnd = () => ((rngState = (rngState * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  const prev = new Map<string, number>();
  for (const a of w.agents.values()) prev.set(a.id, a.wealth);
  run(w, minutes, 1000, 0.2, (m) => {
    if (m % 10 === 0) {
      // Imitação: os 10% com menor renda nos últimos 10 min copiam a estratégia de alguém entre os 20% de maior renda.
      const r = [...w.agents.values()].sort((x, y) => (y.wealth - prev.get(y.id)!) - (x.wealth - prev.get(x.id)!));
      for (const a of w.agents.values()) prev.set(a.id, a.wealth);
      const n = r.length;
      const top = r.slice(0, Math.ceil(n * 0.2));
      for (const a of r.slice(n - Math.ceil(n * 0.1))) {
        const model = rnd() < 0.02 ? null : top[Math.floor(rnd() * top.length)];
        const tag = model ? model.tag : ALL_TOURNAMENT[Math.floor(rnd() * ALL_TOURNAMENT.length)];
        a.tag = tag;
        a.strategy = presetById(tag)!.strategy as Strategy;
      }
      if (m % 30 === 0) history.push(count());
    }
  });
  const tags = [...new Set(history.flatMap((h) => Object.keys(h)))];
  const final = history[history.length - 1];
  const rows = tags.map((t) => ({ t, series: history.map((h) => h[t] ?? 0) })).sort((a, b) => (final[b.t] ?? 0) - (final[a.t] ?? 0));
  let md = `Começo: ${perPreset} agentes de cada (${label}). A cada 10 min os 10% de menor renda no período imitam um dos 20% de maior renda (2% de mutação aleatória). ${minutes} min.\n\n| Estratégia | População ao longo do tempo | Início | Fim |\n|---|---|---|---|\n`;
  for (const r of rows) md += `| ${presetById(r.t)?.name ?? r.t} | ${sparkline(r.series)} | ${r.series[0]} | ${r.series[r.series.length - 1]} |\n`;
  const last = sample(w, minutes);
  md += `\nGini final ${f2(gini(last.wealths))}; riqueza total ${f1(last.total)}.\n`;
  return { title: `Evolução de estratégias (${label})`, md, data: { history } };
}

/** 4. Ataque Sybil: conta principal trai N contas falsas "sempre cooperar" o máximo possível. */
export function sybil(nSybils = 20, hours = 2): Report {
  const results: { label: string; mainGain: number; sybilLoss: number; burned: number; perSybil: number }[] = [];
  const cases: [string, (c: ReturnType<typeof config>) => void, boolean][] = [
    ['sem defesas', (c) => { c.antiAbuse.seedUnlockPartners = 0; c.antiAbuse.seedUnlockMinutes = 0; c.world.pairCooldownSec = 0; c.economy.pairFreeMints = 1e9; }, false],
    ['com defesas (padrão)', () => {}, true],
  ];
  for (const [label, patch, locked] of cases) {
    const cfg = config(patch);
    const w = buildWorld(cfg, [], 4);
    const main = w.addAgent({ id: 'main', name: 'main', wealth: 10, strategy: presetById('always-defect')!.strategy, seedLocked: false });
    const sy = Array.from({ length: nSybils }, (_, i) =>
      w.addAgent({ id: 's' + i, name: 's' + i, wealth: 10, strategy: presetById('always-cooperate')!.strategy, seedLocked: locked }),
    );
    // Pior caso: encontros forçados sempre que os cooldowns permitem (ignora o mundo espacial).
    const pairCd = Math.max(cfg.world.pairCooldownSec, cfg.world.agentCooldownSec * nSybils, 1);
    const rounds = Math.floor((hours * 3600) / pairCd);
    for (let r = 0; r < rounds; r++) {
      for (const s of sy) w.negotiate(main, s);
      w.time += pairCd;
    }
    const mainGain = main.wealth - 10;
    const sybilLoss = sy.reduce((acc, s) => acc + (10 - s.wealth), 0);
    results.push({ label, mainGain, sybilLoss, burned: w.totals.burned, perSybil: mainGain / nSybils });
  }
  let md = `1 conta principal "Sempre Trair" + ${nSybils} contas falsas novas "Sempre Cooperar", encontros forçados no limite dos cooldowns por ${hours} h.\n\n| Caso | Ganho da principal | Perdido pelas falsas | Queimado | Ganho por conta falsa |\n|---|---|---|---|---|\n`;
  for (const r of results) md += `| ${r.label} | ${f1(r.mainGain)} | ${f1(r.sybilLoss)} | ${f1(r.burned)} | ${f2(r.perSybil)} |\n`;
  return { title: 'Ataque Sybil (fazenda de otários)', md, data: results };
}

/** 5. Anel de conluio: K contas cooperam entre si o máximo possível por 24 h. */
export function collusion(k = 6, hours = 24): Report {
  const out: { label: string; perAccount: number }[] = [];
  for (const [label, patch] of [
    ['sem retornos decrescentes', (c: ReturnType<typeof config>) => { c.economy.pairFreeMints = 1e9; }],
    ['com retornos decrescentes (padrão)', () => {}],
  ] as const) {
    const cfg = config(patch as any);
    const w = buildWorld(cfg, [{ preset: 'always-cooperate', count: k, tag: 'ring' }], 5);
    const ag = [...w.agents.values()];
    const step = Math.max(cfg.world.pairCooldownSec, cfg.world.agentCooldownSec * (k - 1));
    const rounds = Math.floor((hours * 3600) / step);
    let lastDecay = 0;
    for (let r = 0; r < rounds; r++) {
      for (let i = 0; i < k; i++) for (let j = i + 1; j < k; j++) w.negotiate(ag[i], ag[j]);
      w.time += step;
      if (w.time - lastDecay >= 10) {
        for (const a of ag) a.wealth = cfg.economy.decayFloor + Math.max(0, a.wealth - cfg.economy.decayFloor) * Math.pow(1 - cfg.economy.decayPerMinute, (w.time - lastDecay) / 60);
        lastDecay = w.time;
      }
    }
    out.push({ label, perAccount: mean(ag.map((a) => a.wealth)) });
  }
  // referência: cooperador honesto (Olho por Olho Generoso) numa população mista realista
  const ref = buildWorld(config(), ALL_TOURNAMENT.map((id) => ({ preset: id, count: 12 })), 6);
  run(ref, 180, 1000);
  const refTop = Math.max(...Object.values(sample(ref, 0).byTag).map((v) => v.mean));
  let md = `Anel de ${k} contas que cooperam entre si a cada cooldown, por ${hours} h, com depreciação.\n\n| Caso | Riqueza média por conta do anel |\n|---|---|\n`;
  for (const r of out) md += `| ${r.label} | ${f1(r.perAccount)} |\n`;
  md += `| referência: melhor estratégia média no torneio aberto (3 h) | ${f1(refTop)} |\n`;
  return { title: 'Anel de conluio', md, data: out };
}

/** 6. Cartel: aliança fechada que coopera dentro e trai fora. */
export function cartel(minutes = 240): Report {
  const cartelStrategy: Strategy = {
    name: 'Cartel',
    rules: [{ if: { type: 'allied' }, then: { do: 'cooperate' } }],
    otherwise: { do: 'defect' },
  };
  const results: string[] = [];
  const variants: [string, Group[]][] = [
    ['cartel de 20 vs população mista', [
      { preset: 'x', strategy: cartelStrategy, tag: 'cartel', count: 20, alliance: 'Cartel' },
      ...['tit-for-tat', 'generous-tft', 'grim-trigger', 'pavlov', 'always-cooperate', 'reputation', 'opportunist'].map((p) => ({ preset: p, count: 20 })),
    ]],
    ['cartel de 20 vs população ingênua', [
      { preset: 'x', strategy: cartelStrategy, tag: 'cartel', count: 20, alliance: 'Cartel' },
      { preset: 'always-cooperate', count: 100 },
      { preset: 'tit-for-tat', count: 20 },
    ]],
    ['aliança fiel de 20 vs população mista', [
      { preset: 'loyal', count: 20, alliance: 'Fiéis', tag: 'aliança fiel' },
      ...['tit-for-tat', 'generous-tft', 'grim-trigger', 'pavlov', 'always-cooperate', 'reputation', 'opportunist'].map((p) => ({ preset: p, count: 20 })),
    ]],
  ];
  let md = '';
  const data: any = {};
  for (const [label, groups] of variants) {
    const w = buildWorld(config(), groups, 8);
    const s = run(w, minutes, 20);
    const last = s[s.length - 1];
    md += `**${label}** (${minutes} min)\n\n` + strategyTable(last) + '\n';
    data[label] = last.byTag;
  }
  results.push(md);
  return { title: 'Alianças e cartéis', md, data };
}

/** 7. Revolução: ricos iniciais com estratégia ruim vs pobres com boa estratégia. */
export function revolution(minutes = 360): Report {
  const w = buildWorld(config(), [
    { preset: 'always-defect', count: 15, wealth: 300, tag: 'ricos traidores' },
    { preset: 'always-cooperate', count: 15, wealth: 300, tag: 'ricos ingênuos' },
    { preset: 'generous-tft', count: 60, wealth: 10, tag: 'pobres recíprocos' },
    { preset: 'random', count: 30, wealth: 10, tag: 'pobres aleatórios' },
    { preset: 'pavlov', count: 30, wealth: 10, tag: 'pobres pavlov' },
  ], 9);
  const s = run(w, minutes, 30);
  const tags = Object.keys(s[0].byTag);
  let md = `Começo desigual: 30 agentes com 300 pontos e 120 com 10. ${minutes} min.\n\n| Grupo | Riqueza média ao longo do tempo | Início | Fim |\n|---|---|---|---|\n`;
  for (const t of tags) {
    const series = s.map((x) => x.byTag[t].mean);
    md += `| ${t} | ${sparkline(series)} | ${f1(series[0])} | ${f1(series[series.length - 1])} |\n`;
  }
  const mob = mobility(s[0], s[s.length - 1]);
  md += `\n* ${inequalityLine(s)}\n* Spearman início→fim ${f2(mob.rho)}; ${pct(mob.fell)} do decil mais rico inicial caiu para a metade inferior.\n`;
  return { title: 'Mobilidade: ricos podem cair, pobres podem subir', md, data: s.map((x) => x.byTag) };
}

/** 8. Desempenho do motor. */
export function performance(): Report {
  const rows: string[] = [];
  for (const n of [200, 1000, 3000]) {
    const side = Math.round(Math.sqrt(n / 150) * 2400);
    const w = buildWorld(config((c) => { c.world.width = side; c.world.height = side; }), ALL_TOURNAMENT.map((id) => ({ preset: id, count: Math.ceil(n / ALL_TOURNAMENT.length) })), 10);
    for (let i = 0; i < 50; i++) w.step(0.1);
    const t0 = performance_now();
    const ticks = 300;
    for (let i = 0; i < ticks; i++) w.step(0.1);
    const ms = (performance_now() - t0) / ticks;
    rows.push(`| ${w.agents.size} | ${side}×${side} | ${ms.toFixed(2)} ms | ${(100 / ms).toFixed(0)}× tempo real a 10 ticks/s |`);
  }
  const md = '| Agentes | Mundo | Tempo médio por tick | Folga |\n|---|---|---|---|\n' + rows.join('\n') + '\n';
  return { title: 'Desempenho do motor (1 núcleo)', md, data: rows };
}

function performance_now() {
  return Number(process.hrtime.bigint()) / 1e6;
}
