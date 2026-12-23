# Banco e processamento diário — Planejamento Operacional

PostgreSQL dedicado no Neon para o histórico de cenários consumido pela API no Render e pelo painel na Vercel. Os dados são simulados, com rastreabilidade das camadas e das execuções.

## Camadas persistidas

| Schema | Objetos principais | Responsabilidade |
| --- | --- | --- |
| `planning_bronze` | `orders` | Preservar a entrada gerada por data. |
| `planning_silver` | `orders` | Validar identificadores, intervalos, unidades e corte, removendo duplicidades. |
| `planning_gold` | `snapshots`, `daily_history`, `hourly_demand` | Disponibilizar snapshots, indicadores diários e entradas por hora. |
| `planning_control` | `runs`, `scheduler_log`, `refresh_day`, `run_daily` | Processar datas e registrar contagens e invocações. |

O gerador insere três falhas intencionais por data para demonstrar qualidade: identificador ausente, intervalo inválido e duplicidade. A data de referência 22/12/2026 é preservada sem essas falhas. Registros rejeitados são contabilizados; a entrada original permanece em Bronze.

## Preparação e carga inicial

Aplique, em ordem, [001_medallion.sql](001_medallion.sql) e [002_scheduler.sql](002_scheduler.sql) usando a conta proprietária no banco dedicado. Os marcadores `-- migrate:next` separam comandos para executores que precisem processá-los individualmente.

Para carregar 90 datas até o dia atual de Recife:

```sql
SELECT planning_control.refresh_day(d::date)
FROM generate_series(
  (CURRENT_TIMESTAMP AT TIME ZONE 'America/Recife')::date - 89,
  (CURRENT_TIMESTAMP AT TIME ZONE 'America/Recife')::date,
  interval '1 day'
) d;
```

`refresh_day(date)` processa Bronze → Silver → Gold na transação, bloqueia concorrência por data e retorna falso se já existir snapshot. Uma nova chamada não duplica nem recalcula automaticamente um dia já consolidado. Datas futuras são rejeitadas.

## Agendamento diário

A configuração documentada usa:

| Item | Valor |
| --- | --- |
| Neon Function | `dailyetl` |
| Código | [functions/dailyetl/index.mjs](../functions/dailyetl/index.mjs) |
| Trigger | `planning-daily-etl` |
| Cron | `0 9 * * *` — 09h UTC / 06h de Recife |
| Rota da função | `POST /cron` |
| Conexão privada de processamento | `PLANNING_ETL_URL` |

O cron e o trigger são configurados no serviço; versionar esses arquivos não cria nem ativa o agendamento por si só. Confirme configuração e execuções no ambiente.

A função recebe a invocação agendada e chama `planning_control.run_daily(date, invocation_id)`. Essa rotina verifica as sete datas terminando na data agendada, insere apenas as ausentes e registra a ocorrência em `scheduler_log`. Invocações repetidas com o mesmo identificador retornam a contagem registrada. Falhas anteriores a essa janela exigem carga de recuperação específica.

A rota depende da autenticação e proteção do proxy Neon, além de validar identificador e conteúdo da invocação. Preserve essa proteção na implantação.

**O processamento agendado atual ocorre em Neon Functions e SQL no PostgreSQL.** A API Render consulta os dados. O pipeline Python da raiz gera arquivos locais e não é o executor desse agendamento. O painel não possui botão de executar pipeline; Atualizar dados apenas consulta o resultado persistido.

## Credenciais e acesso

- `PLANNING_ETL_URL`: segredo da Neon Function, com perfil dedicado e permissões para executar as rotinas e operar os objetos necessários ao processamento.
- `PLANNING_DATABASE_URL`: segredo do backend Render, com perfil SELECT nos objetos Gold usados pela API.
- Conta de leitura para BI: acesso somente aos objetos Gold necessários.

As funções SQL usam `SECURITY INVOKER` e revogam execução de `PUBLIC`. Criar as migrations não concede automaticamente os acessos aos perfis dedicados: configure e valide os privilégios com a conta proprietária. Não use a conexão de processamento no navegador nem versione credenciais.

## Verificação operacional

Confira a data mais recente e as últimas contagens com uma conta autorizada:

```sql
SELECT max(scenario_date) AS latest_scenario
FROM planning_gold.snapshots;

SELECT scenario_date, completed_at, bronze_rows, silver_rows, rejected_rows
FROM planning_control.runs
ORDER BY scenario_date DESC
LIMIT 7;

SELECT invocation_id, scheduled_date, completed_at, days_inserted
FROM planning_control.scheduler_log
ORDER BY completed_at DESC
LIMIT 7;
```

Uma execução válida pode registrar zero dias inseridos se todos já existirem. Compare a data agendada, a conclusão e o snapshot mais recente; um health check da API não comprova que o cron executou.

Para conferir conservação dos dados:

```sql
SELECT scenario_date
FROM planning_gold.snapshots
WHERE demand <> shipped + backlog;

SELECT scenario_date
FROM planning_control.runs
WHERE bronze_rows <> silver_rows + rejected_rows;
```

Ambas as consultas devem retornar zero linhas; essas igualdades também são protegidas por constraints.

## Histórico e Power BI

A API retorna as 90 datas mais recentes disponíveis, sem apagar as anteriores. O histórico mostra o cenário base de cada dia; simulações não escrevem no banco.

O Power BI pode consultar `planning_gold.daily_history` e `planning_gold.hourly_demand` com conta de leitura. A capacidade diária no histórico é a capacidade por hora multiplicada pelos oito intervalos; demanda e expedição são volumes em pedidos. O PBIP citado em versões anteriores não faz parte deste repositório, e sua migração para Neon não está concluída nesta documentação.

Monitore armazenamento, processamento e logs no Neon. O limite de consulta de 90 datas não limita o crescimento das tabelas Bronze e Silver.
