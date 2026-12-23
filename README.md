# Planejamento Operacional — Capacidade e Produtividade

Projeto de portfólio de **Giliardi Freitas**. Dados sintéticos; não representa uma empresa real.

## Demonstração
Abra `dist/index.html` no navegador (ou sirva `dist/` com `python -m http.server --directory dist 8000`). Não há dependências externas para o dashboard. Os controles recalculam demanda, capacidade, risco de pendência e dimensionamento, com exportação CSV.

## Layout
A versão revisada adota um relatório corporativo de BI, com navegação lateral, seletor de cenário, régua de indicadores, saldo por hora e matriz de dimensionamento. Não replica a interface de um software proprietário.

## Modelagem
- Data do cenário: 22/12/2026, janela operacional das 10:00 às 18:00.
- 240 pedidos em aberto no início + 3.000 entradas previstas ao longo de oito horas.
- A variação de demanda incide apenas sobre novas entradas, preservando o saldo inicial.
- Capacidade/h = menor das capacidades efetivas de separação, conferência e expedição, arredondadas para baixo.
- Expedição projetada = mínimo entre pedidos disponíveis e capacidade. Saldo final = disponíveis − expedição. Capacidade não utilizada numa hora não é transferida.
- Dimensionamento: calcula a taxa inteira mínima necessária para atender a demanda total no intervalo e cada sufixo de chegadas antes do corte; dimensiona cada etapa por taxa nominal e eficiência. O botão adiciona reforço onde falta, sem retirar excedentes.
- Simplificações: etapas agregadas como um único fluxo dentro de cada intervalo; não modela tempo de trânsito interno, pausas adicionais, mix de SKUs, prioridades, indisponibilidade de equipamentos nem cancelamentos. Não é SLA real nem previsão calibrada.

## Reprodução do ETL
```bash
python -m pip install -r requirements.txt
python planning_pipeline.py
node --test tests/model.test.cjs
```
A extensão executa uma cópia preservada do ETL anterior e grava o resultado em `data/logistics/`. Gera dados operacionais independentes em `data/planning/` (Bronze, Silver e Gold), compactando o relatório Gold para `dist/planning-data.js`. O projeto original não é alterado. Referência: https://github.com/giliardif/etl-logistics-pipeline (commit 70164ec98dcde8795734124242c3e8a45a11c141).

## Validação
- 9 testes automatizados incluindo 341 combinações de variação/eficiência, conservação de pedidos, limite da capacidade, equipe mínima e ondas tardias.
- Cenário base: 22 colaboradores, 3.240 pedidos, 2.448 expedidos (75,6%), 792 pendentes.
- Reforço recomendado: 29 colaboradores, 3.240 pedidos expedidos, zero pendência.
- Pico +20% sobre as entradas: 3.840 pedidos. Com equipe base, 1.392 pendentes; dimensionamento sugerido de 34 colaboradores elimina a pendência no modelo.
- Validação de interação no navegador desktop: cenário pico, aplicar equipe sugerida e restaurar cenário.

## Publicação
Versão de prévia. Não publicada em produção; aguarda aprovação visual.
