# Banco e processamento diário — Planejamento Operacional

O banco no Neon guarda os pedidos simulados e os cenários diários consultados pela API. A separação em camadas permite conferir a entrada original, o tratamento dos registros e os indicadores que chegam ao painel.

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

Parâmetros do agendamento:

| Item | Valor |
| --- | --- |
| Neon Function | `dailyetl` |
| Código | [functions/dailyetl/index.mjs](../functions/dailyetl/index.mjs) |
| Trigger | `planning-daily-etl` |
| Cron | `0 9 * * *` — 09h UTC / 06h de Recife |
| Rota da função | `POST /cron` |
| Conexão privada de processamento | `PLANNING_ETL_URL` |

O cron e o trigger são configurados no serviço Neon. Depois da implantação, confira o horário e os registros de execução para confirmar que a carga está sendo acionada.

A função recebe a invocação agendada e chama `planning_control.run_daily(date, invocation_id)`. Essa rotina verifica as sete datas terminando na data agendada, insere apenas as ausentes e registra a ocorrência em `scheduler_log`. Invocações repetidas com o mesmo identificador retornam a contagem registrada. Falhas anteriores a essa janela exigem carga de recuperação específica.

A rota usa a autenticação do proxy Neon e valida o identificador e o conteúdo da invocação. Essa proteção precisa estar ativa na implantação.

A Neon Function aciona o processamento SQL, e a API no Render consulta os resultados Gold. O pipeline Python da raiz gera a base local. No painel, Atualizar dados refaz a consulta aos resultados já gravados.

## Credenciais e acesso

- `PLANNING_ETL_URL`: segredo da Neon Function, com perfil dedicado e permissões para executar as rotinas e operar os objetos necessários ao processamento.
- `PLANNING_DATABASE_URL`: segredo do backend Render, com perfil SELECT nos objetos Gold usados pela API.
- Conta de leitura para BI: acesso somente aos objetos Gold necessários.

As funções SQL usam `SECURITY INVOKER` e revogam execução de `PUBLIC`. Depois de aplicar as migrations, configure e valide os privilégios dos perfis dedicados com a conta proprietária. As conexões ficam nas variáveis privadas de cada serviço.

## Verificação operacional

Para conferir a última data carregada e as contagens das execuções:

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

O resultado esperado é zero linhas nas duas consultas. As tabelas também têm constraints para garantir essas igualdades.

## Histórico e Power BI

A API retorna as 90 datas mais recentes disponíveis, sem apagar as anteriores. O histórico mostra o cenário base de cada dia; simulações não escrevem no banco.

O Power BI pode consultar `planning_gold.daily_history` e `planning_gold.hourly_demand` com conta de leitura. A capacidade diária no histórico é a capacidade por hora multiplicada pelos oito intervalos; demanda e expedição são volumes em pedidos. A conexão de um relatório Power BI deve ser configurada separadamente; este repositório não inclui um arquivo PBIP.

Monitore armazenamento, processamento e logs no Neon. O limite de consulta de 90 datas não limita o crescimento das tabelas Bronze e Silver.
