# Pipeline diário de homologação
Todo conteúdo é sintético. Não há dados de uma empresa, nem alterações ao ETL logístico original.
O PostgreSQL dedicado possui schemas planning_bronze (entrada), planning_silver (validação/deduplicação),
planning_gold (snapshots, histórico diário e demanda horária) e planning_control (auditoria).
Execute as migrations 001 e 002 com a conta proprietária. A função refresh_day(date) é transacional,
idempotente e bloqueia concorrência por dia. Carregamento inicial com 90 datas:
```sql
SELECT planning_control.refresh_day(d::date)
FROM generate_series((CURRENT_TIMESTAMP AT TIME ZONE 'America/Recife')::date-89,
                     (CURRENT_TIMESTAMP AT TIME ZONE 'America/Recife')::date,interval '1 day') d;
```
A função run_daily recupera até sete datas recentes e registra a ocorrência em scheduler_log.
Neon Function `dailyetl`, trigger `planning-daily-etl`, cron `0 9 * * *` (06h Recife).
O scheduler aceita somente chamadas autenticadas pelo proxy Neon. A credencial PLANNING_ETL_URL
é segredo daquele serviço. O backend recebe apenas PLANNING_DATABASE_URL com perfil SELECT em Gold.
Não versionar credenciais. Agendamento e execução real devem ser verificados no ambiente.
As consultas de Power BI podem consumir planning_gold.daily_history e planning_gold.hourly_demand
com uma conta de leitura Gold, sem acessar Bronze/Silver. O PBIP existente ainda não foi migrado.
A janela de navegação do painel é de 90 datas; dados históricos continuam persistidos no banco.
Monitorar storage, compute e logs para evitar alcançar as cotas gratuitas.
