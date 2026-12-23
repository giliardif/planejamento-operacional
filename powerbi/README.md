> Versão nativa em [README_native.md](README_native.md) nesta branch. Abaixo, documentação da base tabular original.

# Base para Power BI — Planejamento Operacional

Etapa preparatória, não é um arquivo PBIX/PBIP. Os dados são exclusivamente simulados.
A exportação usa o mesmo modelo JavaScript validado do relatório web; não altera o ETL.

## Atualização
Depois de gerar o snapshot com `python planning_pipeline.py`, execute:
```bash
node powerbi/export.cjs
node --test powerbi/export.test.cjs
```
Também é possível reproduzir usando diretamente o snapshot já versionado, sem instalar as dependências Python.

## Modelo tabular

Importar os quatro CSVs de `powerbi/data/` (UTF-8, separador vírgula).
Manter IDs e horários como texto, exceto etapa_id e hora_indice, que são inteiros.
Data do cenário como data; demais métricas e percentuais como inteiros. Os percentuais
estão em pontos percentuais (85 significa 85%, não 0,85).

| Tabela | Granularidade | Chave |
|---|---|---|
| dim_cenario | um cenário | cenario_id |
| dim_etapa | uma etapa | etapa_id |
| fato_hora | cenário e hora | cenario_id + hora_indice |
| fato_equipe | cenário e etapa | cenario_id + etapa_id |

Relacionamentos 1:N, filtro unidirecional da dimensão para o fato:
- dim_cenario[cenario_id] → fato_hora[cenario_id]
- dim_cenario[cenario_id] → fato_equipe[cenario_id]
- dim_etapa[etapa_id] → fato_equipe[etapa_id]

Seleção única de cenário para KPIs. Ordenar hora_inicio por hora_indice.
Não somar saldo de abertura ou fechamento entre horas; capacidade diária é a soma
da capacidade por hora e não a soma da capacidade das etapas.
Equipe é uma medida de dimensionamento, não presença real; produtividade nominal
por pessoa não é produtividade realizada. Risco é saldo projetado no corte, não uma probabilidade.

## Medidas propostas (DAX; validar no Power BI Desktop)

As fórmulas abaixo são um ponto de partida: usar separadores da configuração regional
do Desktop. Os resultados esperados foram verificados por testes no modelo de origem.

```dax
Demanda Total =
IF(HASONEVALUE(dim_cenario[cenario_id]),
   SUM(dim_cenario[saldo_inicial]) + CALCULATE(SUM(fato_hora[entradas]), REMOVEFILTERS(fato_hora[hora_inicio], fato_hora[hora_indice], fato_hora[hora_fim])))

Expedição Projetada =
IF(HASONEVALUE(dim_cenario[cenario_id]),
   CALCULATE(SUM(fato_hora[expedidos_projetados]), REMOVEFILTERS(fato_hora[hora_inicio], fato_hora[hora_indice], fato_hora[hora_fim])))

Atendimento % = DIVIDE([Expedição Projetada], [Demanda Total])

Pendência no Corte = [Demanda Total] - [Expedição Projetada]

Capacidade Diária =
IF(HASONEVALUE(dim_cenario[cenario_id]),
   CALCULATE(SUM(fato_hora[capacidade_pedidos]), REMOVEFILTERS(fato_hora[hora_inicio], fato_hora[hora_indice], fato_hora[hora_fim])))

Equipe = IF(HASONEVALUE(dim_cenario[cenario_id]), SUM(fato_equipe[equipe]))

Reforço Necessário =
IF(HASONEVALUE(dim_cenario[cenario_id]), SUM(fato_equipe[reforco_necessario]))
```

Formatar Atendimento % como percentagem com uma casa decimal.
Para séries horárias, usar a medida/soma do campo por hora para um cenário único;
não usar os totais de turno nessas séries. Desabilitar totais na matriz horária de saldos.

## Aceite do modelo

| Cenário | Demanda | Expedição | Pendência | Equipe |
|---|---:|---:|---:|---:|
| Base, atual | 3240 | 2448 | 792 | 22 |
| Base, dimensionado | 3240 | 3240 | 0 | 29 |
| Pico +20%, atual | 3840 | 2448 | 1392 | 22 |
| Pico +20%, dimensionado | 3840 | 3840 | 0 | 34 |

Os quatro cenários não são períodos acumuláveis. A simulação livre (parâmetros
What-if e cálculo do saldo acumulado por hora) e os visuais serão implementados e
validados no Power BI Desktop na etapa de construção do relatório PBIP/PBIX.
