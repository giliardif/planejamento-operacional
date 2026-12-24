# API — Planejamento Operacional

A API consulta os cenários Gold no Neon e calcula os resultados usados pelo painel. As simulações são feitas em memória; o histórico permanece com os dados do cenário base.

## Executar localmente

A partir da raiz do repositório:

```bash
python -m pip install -r backend/requirements.txt
python -m uvicorn backend.main:app --host 127.0.0.1 --port 8000
```

Painel em http://127.0.0.1:8000/ e documentação OpenAPI em http://127.0.0.1:8000/docs.

| Configuração | Comportamento |
| --- | --- |
| Sem `PLANNING_DATABASE_URL` | Usa o snapshot versionado em `dist/planning-data.js`; histórico com uma data e armazenamento identificado como `static`. |
| Com `PLANNING_DATABASE_URL` | Lê Gold no PostgreSQL; histórico identificado como `postgresql`. |
| Banco configurado e indisponível | Retorna HTTP 503, sem substituir silenciosamente a consulta por dados estáticos. |

Configure a conexão em variável privada do backend, com uma conta que tenha SELECT nos objetos Gold necessários. As consultas usam transações somente leitura e limites de tempo para conexão e execução.

## Endpoints

| Método | Caminho | Finalidade |
| --- | --- | --- |
| GET | `/healthz` | Status, versão, origem, armazenamento e data do cenário mais recente. |
| GET | `/api/v1/history` | Até 90 datas disponíveis, da mais recente para a mais antiga, com indicadores base. |
| GET | `/api/v1/snapshot` | Snapshot Gold completo da data solicitada ou do mais recente. |
| GET | `/api/v1/base` | Indicadores base da data solicitada ou da mais recente. |
| POST | `/api/v1/simulate` | Calcula capacidade, expedição, saldo e equipe sugerida para uma data. |

Snapshot, base e simulação aceitam `?date=AAAA-MM-DD`, por exemplo `/api/v1/snapshot?date=2026-12-22`. Data válida sem cenário retorna HTTP 404; formato inválido retorna HTTP 422.

Corpo JSON de simulação:

```json
{"growth":20,"efficiency":85,"people":[12,6,4]}
```

`growth` aceita inteiros de -50 a 100; `efficiency`, de 50 a 100. `people` exige três inteiros de 0 a 200, na ordem separação, conferência e expedição. Campos extras e valores incompatíveis retornam HTTP 422. O crescimento afeta as novas entradas e preserva o saldo inicial.

Os endpoints de dados e simulação enviam `Cache-Control: no-store`. O health check também consulta o snapshot: uma resposta HTTP 200 indica que essa leitura funcionou. Para acompanhar a carga diária, consulte os registros de execução no banco.

## Integração com o painel

A Vercel encaminha `/api/*` e `/healthz` ao Render conforme [dist/vercel.json](../dist/vercel.json). O serviço configurado é [planejamento-operacional-neon-preview](https://planejamento-operacional-neon-preview.onrender.com), usado pela integração publicada.

O navegador calcula localmente e consulta a API para confirmar o resultado. Valida origem, snapshot e configuração e descarta respostas antigas ou incompatíveis. Em caso de falha, mantém o cálculo local com indicação visível. A atualização de dados preserva o último cenário carregado quando não consegue consultar o histórico ou o snapshot.

Selecionar uma data redefine o simulador para a configuração base daquela data. O histórico permanece com os indicadores base. O botão Atualizar dados refaz a consulta e não dispara ETL.

## Render

Os comandos do serviço são executados na raiz do repositório:

- Build: `pip install -r backend/requirements.txt`
- Start: `uvicorn backend.main:app --host 0.0.0.0 --port $PORT`
- Health check: `/healthz`
- Variável privada: `PLANNING_DATABASE_URL` com conta de leitura Gold.

O agendamento do ETL é separado, em Neon Functions; veja [database/README.md](../database/README.md). Mudanças devem passar pelo ambiente de teste antes da publicação.

## Validação

```bash
python -m pip install -r backend/requirements.txt
python -m pip install httpx
python -m unittest backend.test_api backend.test_history -v
```

Execute na raiz, com Node.js disponível e sem `PLANNING_DATABASE_URL`, usando o snapshot versionado de referência. Os testes comparam 1.364 resultados dos motores Python e JavaScript e verificam parâmetros inválidos, endpoints, seleção de data e retorno HTTP 503 em falhas do banco. Os testes de histórico usam consultas simuladas. A conexão e as permissões do PostgreSQL devem ser conferidas no ambiente integrado.
