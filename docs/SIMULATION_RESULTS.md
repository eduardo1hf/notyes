# Notyes — Simulações econômicas: conclusões e decisões

Todas as simulações usam o **mesmo motor** (`@pacto/core`) que roda no servidor. Para reproduzir: `pnpm sim` (≈ 4 min). O relatório completo gerado automaticamente está no fim deste documento.

## O que as simulações revelaram e o que foi corrigido

| # | Problema encontrado | Evidência | Correção |
|---|---|---|---|
| 1 | **"Sempre Trair" dominava a evolução.** Com movimento totalmente aleatório, cada par se reencontra raramente; a "sombra do futuro" era curta demais para a reciprocidade. | 1ª rodada: em 8 h de dinâmica evolutiva, "Sempre Trair" foi de 12 para 166 de 168 agentes. | **Territórios locais**: cada personagem circula perto de um "lar" que deriva devagar. Surgem vizinhanças que se reencontram, como no Dilema do Prisioneiro espacial. |
| 2 | Numa população cheia de ingênuos ("Sempre Cooperar", "Imprevisível"), os traidores ainda tomavam o mundo de forma irreversível. | Cenário "clássicas": "Sempre Trair" chegou a 138 de 150 e ficou. | **Escolha de parceiros pela memória individual**: o personagem prefere ir na direção de quem já cooperou com ele e se afasta de quem costuma traí-lo. Não há reputação global: cada um usa só o que viveu. |
| 3 | Inflação: riqueza crescia sem limite (só a cooperação cria riqueza, e ela é ótima para todos). | 120 cooperadores: crescimento linear infinito sem depreciação. | Depreciação uniforme de 0,5%/min acima de 10 pontos (antes 0,2%). A riqueza converge para "renda ÷ taxa" em poucas horas e reflete desempenho recente. |
| 4 | Anéis de conluio (contas que só cooperam entre si) lucravam mais que jogadores honestos. | Sem retornos decrescentes, cada conta do anel chegou a 1.336 em 24 h (o dobro da melhor estratégia honesta). | Retornos decrescentes por par: 8 cooperações integrais por par a cada hora, depois o ganho cai (mínimo 10%). O anel caiu para 433, abaixo da referência honesta (644). Cooperar com muita gente diferente não é afetado. |
| 5 | Ataque Sybil (contas falsas que se deixam trair) transferia 10 pontos por conta. | 20 contas falsas → +200 para a conta principal. | Semente bloqueada (perdas da semente são queimadas até 30 min de conta e 8 parceiros distintos) + limite de contas por IP + detector de fluxo assimétrico. Ganho da conta principal: **0**. |
| 6 | Novos jogadores nasciam colados na borda do mapa. | Teste no navegador. | Nascimento a pelo menos 200 unidades da borda. |

## Resultado final (parâmetros padrão)

* **Não existe estratégia universalmente vencedora.** No torneio aberto, as recíprocas (Rancoroso, Paciente, Olho por Olho, Generoso) ficam no topo, mas a ordem muda conforme a população. Na dinâmica evolutiva com todas as estratégias, o mundo termina como um **ecossistema misto** (Paciente 43, Generoso 28, Sobrevivente 27, Pavlov 19, Sempre Cooperar 18, Aliado Fiel 17…) e não converge para uma só.
* **Revoluções emergem.** Com as estratégias clássicas, os traidores primeiro crescem explorando os ingênuos (de 30 para 80 em 1h30), depois a reciprocidade os derruba (Olho por Olho termina com 132 de 150 e "Sempre Trair" sobrevive como minoria de 10). Isso acontece sem nenhuma regra forçando: emerge das memórias individuais.
* **Ricos podem cair, pobres podem subir.** Começando com 30 ricos (300 pontos) e 120 pobres (10), os pobres recíprocos chegam a ~800, enquanto os ricos traidores sobem e depois voltam a 300. Correlação de ranking início → fim: −0,49 (inversão quase completa). Desigualdade (Gini) de 0,68 para 0,17.
* **Cartéis não compensam contra quem tem memória.** Uma aliança de 20 que coopera dentro e trai fora termina em último numa população mista (377 contra ~850 das recíprocas). Contra uma população ingênua ela já não domina mais (582 contra 720–813), porque as vítimas aprendem a evitá-la.
* **Territórios importam.** Sem territórios locais (mesmo com escolha de parceiros), o mundo fica mais desigual (Gini 0,52) e traidores persistem (23 de 168). Com territórios, o Gini fica em ~0,07.
* **Desempenho:** 1.000 personagens custam 0,85 ms por tick (117× tempo real a 10 ticks/s em 1 núcleo); 3.000 custam 3 ms.

## Limitações conhecidas

* Na dinâmica evolutiva, os agentes copiam estratégias predefinidas; jogadores humanos criam estratégias novas, então o espaço real de estratégias é muito maior.
* Num torneio com estratégias fixas, a mobilidade de ranking é baixa (Spearman ~0,8 entre 1 h e 3 h): a mobilidade vem de **mudar de estratégia** e da população mudar. Isso é intencional (o jogo recompensa adaptação), mas vale acompanhar com jogadores reais.
* A escala absoluta da riqueza (centenas a milhares de pontos) depende da densidade do mundo e da taxa de depreciação; ambas são configuráveis no painel ⚙️.

---

Gerado por `pnpm sim` em 2026-12-09T15:41:38.020Z usando o mesmo motor (`@pacto/core`) do servidor.

Parâmetros padrão: matriz R=1, S=-2, T=2, P=0; depreciação 0.50%/min acima de 10; cooldown de par 45s; 8 cooperações integrais por par/hora; semente bloqueada por 30 min e 8 parceiros.

### Torneio com todas as estratégias

População: 140 agentes (10 por estratégia), 180 min simulados, mundo 2000×2000.

| Estratégia | Agentes | Riqueza média | 
|---|---|---|
| Paciente | 10 | 582.2 | 
| Rancoroso | 10 | 578.2 | 
| Olho por Olho Generoso | 10 | 563.9 | 
| Sempre Cooperar | 10 | 556.5 | 
| Pavlov | 10 | 554.8 | 
| Olho por Olho | 10 | 545.9 | 
| Aliado Fiel | 10 | 545.9 | 
| Oportunista | 10 | 506.1 | 
| Juiz | 10 | 505.7 | 
| Sobrevivente | 10 | 486.2 | 
| Desconfiado | 10 | 280.9 | 
| Imprevisível | 10 | 255.7 | 
| Sempre Trair | 10 | 180.0 | 
| Recluso | 10 | 10.0 | 

* Riqueza total ▁▂▂▃▃▄▄▄▅▅▆▆▆▇▇▇▇██ (1400.0 → 61521.2) · Gini ▁▇▆▆▆▆▆▇▇▇▇▇▇▇█████ (0.00 → 0.21)
* Top 10% detém 13.9% da riqueza; mediana 525.1, média 439.4.
* Mobilidade (60 min → fim): Spearman 0.78; 0.0% do quintil mais pobre subiu para a metade superior; 14.3% do decil mais rico caiu para a metade inferior.
* Negociações: 58372 (2.32 por agente por minuto); recusas: 14203.
* Fluxos: criada 91130.2, transferida 14262.6, queimada 247.4, depreciada 30761.7.

### Inflação

120 agentes "Sempre Cooperar" (o pior caso de inflação), 360 min.

| Configuração | Riqueza total ao longo do tempo | Final | Média por agente |
|---|---|---|---|
| sem depreciação | ▁▁▂▂▃▃▃▄▄▅▅▅▆▆▆▇▇██ | 278249.5 | 2318.7 |
| depreciação padrão | ▁▂▃▃▄▄▅▅▆▆▆▇▇▇▇▇███ | 129428.4 | 1078.6 |

Com depreciação, crescimento na última hora: 7.9% (convergindo para o equilíbrio renda = depreciação). Sem depreciação, o crescimento é linear e ilimitado.

### Evolução de estratégias (todas)

Começo: 12 agentes de cada (todas). A cada 10 min os 10% de menor renda no período imitam um dos 20% de maior renda (2% de mutação aleatória). 480 min.

| Estratégia | População ao longo do tempo | Início | Fim |
|---|---|---|---|
| Paciente | ▁▂▃▂▃▄▅▄▄▄▃▅▆▆▇▆█ | 12 | 43 |
| Olho por Olho Generoso | ▁▄▆▇▇████▇▆▅▄▇▆▆█ | 12 | 28 |
| Sobrevivente | ▁▁▁▂▁▂▃▂▄▆█▇▇▆█▇▆ | 12 | 27 |
| Pavlov | ▂▆▆▆▅▅▄▄▅▃▂▁▄▆▆█▅ | 12 | 19 |
| Sempre Cooperar | ▂▁▂▃▄▃▅▆▆▆▅▇█▇▆▄▅ | 12 | 18 |
| Aliado Fiel | ▁▂▃▅▆▃▂▅▄▆█▇█▃▂▅▄ | 12 | 17 |
| Olho por Olho | ▅▆▇██▇▅▄▄▄▆▄▁▁▂▂▁ | 12 | 5 |
| Juiz | █▇▅███▇██▇▆▅▅▆▅▃▁ | 12 | 4 |
| Rancoroso | ▅▅██▆▆▆▆▅▃▂▃▁▁▁▁▁ | 12 | 3 |
| Desconfiado | ▆█▅▁▁▁▁▁▁▁▁▁▁▁▁▂▂ | 12 | 3 |
| Oportunista | █▆▆▆▆▅▇▅▅▅▅▅▅▄▂▂▁ | 12 | 1 |
| Sempre Trair | █▇▂▂▁▁▁▁▁▁▁▁▁▂▁▁▁ | 12 | 0 |
| Imprevisível | █▄▂▁▁▁▁▁▁▁▁▁▁▁▁▁▁ | 12 | 0 |
| Recluso | █▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁ | 12 | 0 |

Gini final 0.07; riqueza total 189602.4.

### Evolução de estratégias (todas, SEM territórios locais)

Começo: 12 agentes de cada (todas, SEM territórios locais). A cada 10 min os 10% de menor renda no período imitam um dos 20% de maior renda (2% de mutação aleatória). 480 min.

| Estratégia | População ao longo do tempo | Início | Fim |
|---|---|---|---|
| Rancoroso | ▁▁▁▂▃▄▅▅▆▆▆▇▆▆▇▇█ | 12 | 61 |
| Sobrevivente | ▂▁▂▃▅▆▇▇▆▆▅▆▅▇█▆█ | 12 | 28 |
| Sempre Trair | ▁▄██▆▅▄▄▃▃▃▃▃▃▂▂▂ | 12 | 23 |
| Olho por Olho | ▂▂▁▁▄▄▄▆▅▆▅▇▇▆▇█▇ | 12 | 22 |
| Pavlov | ▅▅▅▆▄▃▃▅▇▆▆▄█▅▁▂▃ | 12 | 9 |
| Oportunista | ▅▅▄▅▄▇█▆▆█▇▇██▃▄▁ | 12 | 8 |
| Olho por Olho Generoso | █▅▃▁▁▃▂▂▁▂▅▂▁▁▄▂▃ | 12 | 6 |
| Desconfiado | ▄█▃▁▂▁▂▂▂▂▁▁▁▁▂▃▁ | 12 | 6 |
| Juiz | █▅▃▂▂▂▃▂▂▁▂▂▂▁▂▂▁ | 12 | 3 |
| Recluso | █▁▂▂▂▂▂▂▂▂▂▂▂▂▂▂▂ | 12 | 2 |
| Sempre Cooperar | █▅▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁ | 12 | 0 |
| Imprevisível | ▅█▄▁▁▁▁▁▁▁▁▁▁▁▁▁▁ | 12 | 0 |
| Paciente | █▄▁▁▁▁▁▁▁▁▁▁▁▁▂▁▁ | 12 | 0 |
| Aliado Fiel | █▃▁▁▁▁▁▁▂▁▂▁▂▁▁▁▁ | 12 | 0 |

Gini final 0.52; riqueza total 63208.0.

### Evolução de estratégias (clássicas, 30 de cada)

Começo: 30 agentes de cada (clássicas, 30 de cada). A cada 10 min os 10% de menor renda no período imitam um dos 20% de maior renda (2% de mutação aleatória). 480 min.

| Estratégia | População ao longo do tempo | Início | Fim |
|---|---|---|---|
| Olho por Olho | ▁▁▂▃▄▅▆▇▇████████ | 30 | 132 |
| Sempre Trair | ▃▆██▇▅▄▂▂▂▁▁▁▁▁▁▁ | 30 | 10 |
| Pavlov | ██▅▂▁▁▁▁▁▁▁▁▁▁▂▂▁ | 30 | 3 |
| Sobrevivente | ▁▁▁▁▁▁▁▃▃▃▃▃▃▆▆█▆ | 0 | 2 |
| Imprevisível | █▆▂▁▁▁▁▁▁▁▁▁▁▁▁▁▁ | 30 | 1 |
| Olho por Olho Generoso | ▁▁▁▁▁▁▁▁▁▁▁██████ | 0 | 1 |
| Aliado Fiel | ▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁█ | 0 | 1 |
| Sempre Cooperar | █▂▂▁▁▁▁▁▁▁▁▁▁▁▁▁▁ | 30 | 0 |
| Paciente | ▁▁▁▁▁▁▁▁▁▁█▁▁▁▁▁▁ | 0 | 0 |

Gini final 0.43; riqueza total 51326.3.

### Ataque Sybil (fazenda de otários)

1 conta principal "Sempre Trair" + 20 contas falsas novas "Sempre Cooperar", encontros forçados no limite dos cooldowns por 2 h.

| Caso | Ganho da principal | Perdido pelas falsas | Queimado | Ganho por conta falsa |
|---|---|---|---|---|
| sem defesas | 200.0 | 200.0 | 0.0 | 10.00 |
| com defesas (padrão) | 0.0 | 200.0 | 200.0 | 0.00 |

### Anel de conluio

Anel de 6 contas que cooperam entre si a cada cooldown, por 24 h, com depreciação.

| Caso | Riqueza média por conta do anel |
|---|---|
| sem retornos decrescentes | 1336.5 |
| com retornos decrescentes (padrão) | 433.4 |
| referência: melhor estratégia média no torneio aberto (3 h) | 644.3 |

### Alianças e cartéis

**cartel de 20 vs população mista** (240 min)

| Estratégia | Agentes | Riqueza média | 
|---|---|---|
| Rancoroso | 20 | 865.3 | 
| Olho por Olho | 20 | 851.9 | 
| Olho por Olho Generoso | 20 | 832.3 | 
| Pavlov | 20 | 827.4 | 
| Sempre Cooperar | 20 | 816.3 | 
| Juiz | 20 | 816.0 | 
| Oportunista | 20 | 773.2 | 
| cartel | 20 | 377.0 | 

**cartel de 20 vs população ingênua** (240 min)

| Estratégia | Agentes | Riqueza média | 
|---|---|---|
| Olho por Olho | 20 | 813.4 | 
| Sempre Cooperar | 100 | 720.5 | 
| cartel | 20 | 582.3 | 

**aliança fiel de 20 vs população mista** (240 min)

| Estratégia | Agentes | Riqueza média | 
|---|---|---|
| Sempre Cooperar | 20 | 1029.1 | 
| Olho por Olho Generoso | 20 | 1003.0 | 
| Olho por Olho | 20 | 991.6 | 
| Rancoroso | 20 | 988.4 | 
| Pavlov | 20 | 988.2 | 
| Juiz | 20 | 960.9 | 
| aliança fiel | 20 | 949.4 | 
| Oportunista | 20 | 870.6 | 


### Mobilidade: ricos podem cair, pobres podem subir

Começo desigual: 30 agentes com 300 pontos e 120 com 10. 360 min.

| Grupo | Riqueza média ao longo do tempo | Início | Fim |
|---|---|---|---|
| ricos traidores | ▁▇████▇▆▅▄▃▂▁ | 300.0 | 299.9 |
| ricos ingênuos | ▁▂▃▄▄▅▅▆▇▇▇██ | 300.0 | 674.3 |
| pobres recíprocos | ▁▂▃▄▄▅▆▆▇▇▇██ | 10.0 | 802.6 |
| pobres aleatórios | ▁▃▅▅▆▇▇▇█████ | 10.0 | 355.5 |
| pobres pavlov | ▁▂▃▄▅▅▆▆▇▇▇██ | 10.0 | 796.7 |

* Riqueza total ▁▂▃▄▅▅▆▇▇▇███ (10200.0 → 97335.8) · Gini █▃▂▁▁▁▁▁▁▂▂▂▂ (0.68 → 0.17)
* Spearman início→fim -0.49; 100.0% do decil mais rico inicial caiu para a metade inferior.

### Desempenho do motor (1 núcleo)

| Agentes | Mundo | Tempo médio por tick | Folga |
|---|---|---|---|
| 210 | 2771×2771 | 0.18 ms | 563× tempo real a 10 ticks/s |
| 1008 | 6197×6197 | 0.92 ms | 109× tempo real a 10 ticks/s |
| 3010 | 10733×10733 | 3.37 ms | 30× tempo real a 10 ticks/s |

