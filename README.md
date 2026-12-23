# Planejamento Operacional — Capacidade e Produtividade

Solução de **Giliardi Freitas** para apoiar o planejamento de centros de distribuição: comparar demanda e capacidade, identificar gargalos e estimar o reforço de equipe até o corte operacional.

**[Abrir painel](https://planejamento-operacional-nu.vercel.app/)** · [Código no GitHub](https://github.com/giliardif/planejamento-operacional)

A demonstração usa dados simulados. A aplicação em uma operação real envolve conectar as fontes da empresa, ajustar produtividade, eficiência e regras de corte e validar as projeções com os resultados operacionais.

## Recursos atuais

- Visão geral com demanda, capacidade, atendimento previsto, pendência no corte e equipe alocada.
- Simulador com variação das novas entradas, eficiência e equipe por processo.
- Comparação entre cenário base e simulado, com aplicação do reforço sugerido.
- Detalhamento por hora e exportação CSV do cenário exibido.
- Histórico das 90 datas mais recentes disponíveis no Gold e seleção da data a simular.
- Guia do projeto no próprio painel e menu lateral que pode ser recolhido.

**Atualizar dados** consulta novamente a API e o banco. O painel permanece sem botão de executar pipeline. Simular, aplicar equipe ou exportar CSV não altera o histórico persistido.

## Arquitetura atual

| Componente | Responsabilidade |
| --- | --- |
| GitHub | Versionar código, documentação e configurações de publicação. |
| Neon Function `dailyetl` | Receber o agendamento e chamar o processamento SQL no banco. |
| Neon PostgreSQL | Processar e persistir Bronze, Silver, Gold e registros de execução. |
| Render / FastAPI | Consultar Gold e calcular cenários, sem gravar no histórico. |
| Vercel | Servir o painel HTML/CSS/JavaScript e encaminhar `/api/*` à API. |

```mermaid
flowchart TD
  S["Agendamento diário"] --> F["Neon Function: dailyetl"]
  F --> B["Neon: Bronze"]
  B --> V["Neon: Silver"]
  V --> G["Neon: Gold"]
  G --> A["Render: API FastAPI"]
  A --> P["Vercel: painel"]
```

As setas representam o fluxo dos dados; o painel consulta a API, que lê Gold. O GitHub fornece o código usado nas publicações e não participa das consultas ao banco.

O processamento diário atual usa `functions/dailyetl/index.mjs` e as funções SQL em `database/`. O pipeline Python `planning_pipeline.py` reproduz a geração local e o snapshot estático de contingência. Ele não é executado a cada consulta nem é o mecanismo do agendamento diário atual.

O proxy em [dist/vercel.json](dist/vercel.json) aponta para [o serviço Render](https://planejamento-operacional-neon-preview.onrender.com). O nome técnico do serviço ainda contém `preview`; esse é o destino configurado para a integração publicada.

## Como usar

1. Escolha uma data no seletor ou na aba Histórico.
2. Compare as capacidades de separação, conferência e expedição na Visão geral.
3. No Simulador, teste Pico +20%, eficiência ou equipe.
4. Aplique a equipe sugerida e acompanhe a expedição e o saldo por hora.
5. Exporte o CSV, se necessário. Restaurar cenário retorna aos parâmetros base da data selecionada.

O histórico mostra os indicadores base de cada dia. As alterações do simulador ficam apenas na consulta e na interface.

## Dados e atualização

O banco dedicado mantém `planning_bronze` (entrada), `planning_silver` (validação e deduplicação), `planning_gold` (snapshots e indicadores) e `planning_control` (auditoria).

A carga inicial abrange 90 datas. O agendamento documentado é diário às **06h de Recife**, com recuperação de até sete datas recentes ausentes. O limite de 90 datas da consulta não apaga dados antigos do banco. Configuração e execução do agendamento precisam ser verificadas no ambiente; detalhes em [database/README.md](database/README.md).

Sem API ou banco disponível, o painel informa a contingência e conserva o cenário já carregado ou o snapshot local. Os cálculos locais continuam disponíveis, sem indicar os dados como uma consulta atualizada ao banco.

## Regras e indicadores

- Janela operacional: 10h às 18h, em oito intervalos.
- Demanda até o corte: saldo inicial mais novas entradas; a variação percentual afeta somente as entradas.
- Capacidade por etapa: equipe × taxa nominal × eficiência, arredondada para baixo.
- Capacidade do fluxo: menor capacidade entre as três etapas.
- Expedição por hora: mínimo entre pedidos disponíveis e capacidade. Capacidade ociosa não passa para outra hora.
- Saldo final: saldo anterior + entradas − expedição.
- Atendimento previsto: expedição total ÷ demanda total; sem demanda, o resultado é indefinido.
- Equipe mínima: considera a demanda total e as ondas de chegada antes do corte. Aplicar a sugestão adiciona reforço onde falta, sem retirar excedentes.
- Pendência no corte é volume projetado; não representa probabilidade de atraso.

Referência reproduzível de **22/12/2026**, com eficiência de 85%:

| Cenário | Demanda | Equipe | Expedição prevista | Pendência |
| --- | ---: | ---: | ---: | ---: |
| Base | 3.240 | 22 | 2.448 | 792 |
| Base com reforço | 3.240 | 29 | 3.240 | 0 |
| Pico +20%, equipe base | 3.840 | 22 | 2.448 | 1.392 |
| Pico +20%, com reforço | 3.840 | 34 | 3.840 | 0 |

Esses resultados pertencem à data de referência; outras datas têm volumes próprios.

O modelo agrega as etapas por hora. Não contempla trânsito interno, pausas adicionais, mix de SKUs, prioridades, falhas de equipamentos ou cancelamentos. As projeções precisam ser calibradas e validadas para uso operacional.

## Executar localmente

Na raiz do repositório, para abrir somente o painel com o snapshot de contingência:

```bash
python -m http.server --directory dist 8000
```

Acesse http://localhost:8000/. Esse servidor estático não oferece API nem proxy Vercel; a interface informa o uso local.

Para servir painel e API juntos:

```bash
python -m pip install -r backend/requirements.txt
python -m uvicorn backend.main:app --host 127.0.0.1 --port 8000
```

Acesse http://127.0.0.1:8000/ e http://127.0.0.1:8000/docs. Para ler PostgreSQL, configure no ambiente privado do backend `PLANNING_DATABASE_URL` com perfil de leitura Gold. Sem essa variável, a API usa o snapshot estático. Veja [backend/README.md](backend/README.md).

## Reprodução do pipeline Python e validação

```bash
python -m pip install -r requirements.txt -r backend/requirements.txt
python -m pip install httpx
python planning_pipeline.py
python -m unittest backend.test_api backend.test_history -v
node --test tests/*.test.cjs tests/*.test.mjs
```

Python e Node.js devem estar disponíveis. Execute os testes sem `PLANNING_DATABASE_URL` para usar a base estática de referência. Gere primeiro os arquivos com `planning_pipeline.py`: os testes do modelo JavaScript leem `data/planning/gold/planning.json`.

O pipeline grava `data/logistics/`, as camadas locais em `data/planning/` e regenera `dist/planning-data.js`. Isso não carrega nem atualiza Neon. A execução local pode alterar a data de geração do snapshot versionado.

A suíte cobre conservação de pedidos, gargalos, ondas tardias, dimensionamento, validação da API, histórico, contingência e chamadas do agendamento. Inclui 1.364 comparações dos motores Python e JavaScript. Os testes locais usam dados estáticos e mocks; não comprovam disponibilidade dos serviços ou execução real do agendamento.

O ETL logístico de referência foi preservado em `etl_pipeline.py`: [repositório original](https://github.com/giliardif/etl-logistics-pipeline), commit `70164ec98dcde8795734124242c3e8a45a11c141`.

## Publicação e manutenção

O frontend integrado está publicado na Vercel, com API no Render e histórico no Neon. Mudanças de interface, código ou infraestrutura devem ser validadas em teste antes de publicação, conforme o fluxo do projeto.

Esta revisão documental de 23/12/2026 descreve o código versionado e as decisões atuais. Para diagnosticar o ambiente, confira o status da fonte no painel, `/healthz` da API e os registros de execução descritos na documentação do banco.
