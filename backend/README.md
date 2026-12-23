# Backend de homologação — Planejamento Operacional

API FastAPI sem persistência de dados pessoais, exclusivamente sobre o snapshot
Gold sintético versionado pelo ETL. Não executa o pipeline a cada requisição.
Não requer credencial, banco, nem acesso a outro repositório.

## Executar localmente

```bash
python -m pip install -r backend/requirements.txt
python -m uvicorn backend.main:app --host 127.0.0.1 --port 8000
```

O dashboard servido pela mesma origem em http://127.0.0.1:8000/ comunica-se com a API.
Documentação OpenAPI em /docs. Sem API, a interface calcula localmente e indica
essa condição. A versão publicada do frontend (branch main) não muda nesta etapa.

| Método | Caminho | Finalidade |
|---|---|---|
| GET | /healthz | Health check, versão e origem |
| GET | /api/v1/snapshot | Dados Gold, qualidade e rastreabilidade |
| GET | /api/v1/base | Indicadores do cenário base |
| POST | /api/v1/simulate | Dimensionamento e expedição por hora |

Exemplo de corpo JSON:
```json
{"growth":20,"efficiency":85,"people":[12,6,4]}
```
A API aceita crescimento inteiro de -50 a 100, eficiência de 50 a 100 e equipe
de três etapas, de 0 a 200 pessoas por etapa. Rejeita valores fora do intervalo
com HTTP 422. Não grava ou altera a base. Após confirmar o snapshot e os parâmetros,
o frontend utiliza a resposta da API; chamadas expiradas ou incompatíveis
retornam ao cálculo local com indicação visível. O intervalo de validação da API
corresponde aos controles do dashboard.

## Testes e correção

```bash
python -m pip install httpx
python -m unittest backend.test_api -v
```

1.364 pares de resultados do motor Python × JavaScript (341 cenários de
demanda/eficiência e quatro perfis de equipe). Correção de arredondamento inteiro:
390 × 115% = 448,5 arredonda para 449, em vez de 448 por imprecisão binária.
Cenários base e pico +20% permanecem iguais aos validados anteriormente.

## Homologação

Render Web Service, Python, branch de integração, plano gratuito, health check
em /healthz, build `pip install -r backend/requirements.txt`, start
`uvicorn backend.main:app --host 0.0.0.0 --port $PORT`.
O frontend HTML permanece estático e pode ser servido via Vercel com proxy
de /api/v1/* para o backend aprovado. A produção não é alterada nesta etapa.
O plano gratuito pode suspender o serviço após inatividade; a primeira requisição
pode demorar. O snapshot não é atualizado automaticamente por esta API.

## Execução manual de dados sintéticos

`POST /api/v1/pipeline` executa a função transacional `planning_control.run_daily`
para a data atual de Recife, recuperando até sete datas pendentes. Não aceita datas,
SQL nem parâmetros operacionais do visitante. O bloqueio transacional compartilhado
com o scheduler impede concorrência (HTTP 409); a chave `manual:AAAA-MM-DD` limita
a execução manual efetiva a uma por dia e impede repetição/duplicação. Uma falha
reverte a transação e permite nova tentativa. O agendamento existente é preservado.

A ação pública é intencional e restrita aos dados sintéticos deste portfólio.
Só é habilitada com `PLANNING_MANUAL_PIPELINE=public-synthetic` e a credencial
privada `PLANNING_ETL_URL` do perfil `planning_etl`. A conexão de leitura permanece
em `PLANNING_DATABASE_URL` com `planning_reader`. Nunca habilitar esse modo público
para dados reais; nesse caso, exigir autenticação e autorização de operador.
Sem configuração explícita, retorna HTTP 503 e não grava nada.

O painel indica execução em andamento e atualiza o cenário mais recente apenas
após conclusão confirmada. Em falha na consulta posterior, distingue a execução
concluída da atualização ainda não confirmada. Timeout não é tratado como cancelamento
nem como sucesso. A data de geração do snapshot permanece visível; a verificação
manual informa seu próprio horário, inclusive quando nenhuma nova data foi criada.

Homologação desta mudança: branch Git `feat/manual-pipeline`, banco Neon isolado
`teste-botao-pipeline`. Não apontar a prévia ao banco usado pelo painel publicado.

Validação: `python -m unittest backend.test_api backend.test_history backend.test_pipeline`
e `node --test tests/*.test.cjs tests/*.test.mjs`. Para o teste legado do modelo,
gere antes `data/planning/gold/planning.json` a partir do snapshot versionado ou execute
`planning_pipeline.py` localmente (sem substituir o snapshot publicado).
