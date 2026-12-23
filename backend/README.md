# API — Planejamento Operacional

API FastAPI usada pelo painel publicado na Vercel para consultar o histórico Gold no Neon e calcular cenários de capacidade. A API não executa o pipeline nem grava alterações da simulação no banco.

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

Guarde a conexão em variável privada, com perfil SELECT nos objetos Gold necessários. Não coloque credenciais no frontend, no GitHub ou na documentação. As transações de consulta são somente leitura, com limites de conexão e execução.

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

Os endpoints de dados e simulação enviam `Cache-Control: no-store`. `/healthz` consulta o snapshot; HTTP 200 confirma a leitura usada naquela requisição, sem comprovar a execução do agendamento diário. O identificador de versão no código ainda é `2.0.0-preview`.

## Integração com o painel

A Vercel encaminha `/api/*` e `/healthz` ao Render conforme [dist/vercel.json](../dist/vercel.json). O serviço configurado é [planejamento-operacional-neon-preview](https://planejamento-operacional-neon-preview.onrender.com); o nome contém `preview`, mas é o destino da integração publicada.

O navegador calcula localmente e consulta a API para confirmar o resultado. Valida origem, snapshot e configuração e descarta respostas antigas ou incompatíveis. Em caso de falha, mantém o cálculo local com indicação visível. A atualização de dados preserva o último cenário carregado quando não consegue consultar o histórico ou o snapshot.

Selecionar uma data redefine o simulador para a configuração base daquela data. O histórico permanece com os indicadores base. O botão Atualizar dados refaz a consulta e não dispara ETL.

## Render

Configuração de referência, com comandos executados na raiz:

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

Execute na raiz, com Node.js disponível e sem `PLANNING_DATABASE_URL`, usando o snapshot versionado de referência. A suíte verifica 1.364 pares de resultados Python × JavaScript, parâmetros inválidos, endpoints, propagação da data e HTTP 503 em falhas simuladas do banco. As consultas PostgreSQL são simuladas nos testes de histórico; verificar conexão, permissões e disponibilidade requer o ambiente integrado.
