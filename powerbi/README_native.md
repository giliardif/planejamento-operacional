# Projeto nativo do Power BI — Planejamento Operacional

**Prévia técnica para abrir e validar no Power BI Desktop.** Não é um arquivo
PBIX final e sua abertura/renderização ainda não foi testada no Desktop.
Dados simulados, sem conexão a uma empresa, banco ou serviço de terceiros.

## Como abrir
1. Baixe a branch `feat/power-bi-nativo` inteira (Code > Download ZIP) e extraia
   todas as pastas, mantendo os arquivos juntos.
2. No Windows, abra `powerbi/native/PlanejamentoOperacional.pbip` no Power BI Desktop
   atualizado. Habilite o formato de projeto PBIP/PBIR nas opções se sua versão o exigir.
3. Atualize o modelo (Página Inicial > Atualizar); as tabelas importadas estão incorporadas
   às consultas M do modelo, sem dependências externas.
4. Compare os quatro cenários com os valores de aceite abaixo. Confira o seletor,
   cartões e gráficos, revise a formatação no Desktop e salve como PBIX quando aprovado.

## Conteúdo
- Modelo TMSL em `model.bim`; quatro tabelas, três relacionamentos 1:N, 13 medidas DAX.
- Arquivos PBIR de relatório; 12 visuais nativos, incluindo seletor de cenário,
  cartões, demanda × capacidade por hora, dimensionamento por etapa e saldo no corte.
- Sem cenário selecionado, as medidas adotam BASE e o cartão Cenário exibido
  identifica essa escolha. Seleção única no slicer.
- Quatro cenários pré-calculados. A simulação interativa com variação livre,
  eficiência e equipe ainda está no frontend web.

| Cenário | Demanda | Expedição | Pendência | Equipe |
|---|---:|---:|---:|---:|
| Base — atual | 3240 | 2448 | 792 | 22 |
| Base — dimensionada | 3240 | 3240 | 0 | 29 |
| Pico +20% — atual | 3840 | 2448 | 1392 | 22 |
| Pico +20% — dimensionada | 3840 | 3840 | 0 | 34 |

## Reprodução
```bash
node powerbi/export.cjs
node --test powerbi/export.test.cjs
python powerbi/build_native.py
python powerbi/validate_native.py
```
Para conferir esquemas Microsoft online, instale `jsonschema` e rode
`python powerbi/validate_native.py --schema`.
A validação estática não executa DAX, Power Query ou a interface do Desktop.
