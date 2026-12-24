# Planejamento Operacional

Capacidade e produtividade em centros de distribuição.

Uma operação pode ter equipe suficiente no total e ainda acumular pedidos na expedição. O horário de chegada da demanda e a distribuição das pessoas entre os processos fazem diferença no resultado.

Este projeto permite analisar esse cenário: compara a demanda com a capacidade de separação, conferência e expedição, acompanha a fila por hora e calcula o reforço de equipe necessário para atender o corte das 18h.

[Acessar o painel](https://planejamento-operacional-nu.vercel.app/)

## O que dá para analisar

No painel, é possível escolher uma data, identificar o processo que limita a operação e testar mudanças de demanda, eficiência e equipe. O cenário base pode ser comparado com a simulação antes de aplicar o reforço sugerido.

A visão por hora mostra quando a fila se forma e quanto permanece no fim do turno. O histórico reúne as 90 datas mais recentes disponíveis, e o cenário selecionado pode ser exportado em CSV. O guia dentro do painel explica os indicadores e o uso dos controles.

Os dados da demonstração são simulados. Para aplicar a solução em uma operação real, é necessário conectar as fontes da empresa e calibrar produtividade, eficiência e regras de corte com os resultados observados.

## Arquitetura

| Serviço | Uso no projeto |
| --- | --- |
| GitHub | Código, documentação e histórico de alterações. |
| Vercel | Painel em HTML, CSS e JavaScript e encaminhamento das chamadas à API. |
| Render | API em FastAPI para consultar os dados e calcular os cenários. |
| Neon PostgreSQL | Armazenamento das camadas Bronze, Silver e Gold e processamento das cargas. |
| Neon Functions | Acionamento da carga diária por agendamento. |

A carga diária chama uma função SQL no Neon. Os pedidos passam pela validação e deduplicação antes de compor os indicadores Gold. A API no Render lê essa camada, e o painel consulta a API.

O Python também faz parte do projeto: `planning_pipeline.py` gera as bases locais e o snapshot usado quando a consulta online está indisponível. O agendamento diário usa `functions/dailyetl/index.mjs` e as rotinas SQL de `database/`.

O botão **Atualizar dados** refaz a consulta pela API. As simulações e a aplicação da equipe sugerida recalculam os resultados sem alterar o histórico. A execução do pipeline fica fora dos controles do painel.

## Como o cálculo funciona

A janela operacional vai das 10h às 18h. Em cada intervalo, o modelo soma as novas entradas ao saldo anterior e calcula quantos pedidos podem ser expedidos.

A capacidade de cada processo é dada por:

`equipe × produtividade por pessoa/hora × eficiência`

O resultado é arredondado para baixo. A menor capacidade entre os três processos limita o fluxo. A capacidade ociosa de uma hora não é transferida para a seguinte.

A variação de demanda afeta somente as novas entradas; o saldo inicial é mantido. O dimensionamento considera também as ondas de chegada, porque uma equipe suficiente para a média do dia pode não atender um pico próximo ao corte.

Ao aplicar a sugestão, o painel adiciona pessoas aos processos que precisam de reforço e mantém as equipes que já estão acima do mínimo calculado.

### Exemplo: cenário de 22/12/2026

Com eficiência de 85%, a equipe base de 22 pessoas consegue expedir 2.448 dos 3.240 pedidos. A projeção indica 792 pedidos pendentes no corte.

| Cenário | Pedidos | Pessoas | Expedição prevista | Saldo no corte |
| --- | ---: | ---: | ---: | ---: |
| Base | 3.240 | 22 | 2.448 | 792 |
| Base com reforço | 3.240 | 29 | 3.240 | 0 |
| Pico de 20%, equipe base | 3.840 | 22 | 2.448 | 1.392 |
| Pico de 20%, com reforço | 3.840 | 34 | 3.840 | 0 |

Os valores são projeções dessa data, dentro das premissas do modelo. O cálculo agrega as etapas por hora e não inclui trânsito interno, pausas adicionais, mix de SKUs, prioridades, falhas de equipamentos ou cancelamentos. A pendência representa um volume de pedidos, não uma probabilidade de atraso.

## Dados e atualização

| Schema | Conteúdo |
| --- | --- |
| `planning_bronze` | Pedidos gerados, preservados para conferência. |
| `planning_silver` | Pedidos validados e sem duplicidades. |
| `planning_gold` | Cenários, demanda por hora e indicadores diários. |
| `planning_control` | Registros de execução e contagens da carga. |

O agendamento previsto é às **06h, no horário de Recife**, com recuperação de até sete datas recentes que estejam faltando. O limite de 90 datas na consulta do painel não apaga os registros anteriores do banco.

Quando a consulta falha, o painel mantém o cenário carregado ou usa o snapshot local e informa essa condição na tela. Os cálculos continuam disponíveis.

A configuração das cargas e as consultas para acompanhar sua execução estão em [database/README.md](database/README.md).

## Rodar localmente

Execute os comandos na raiz do repositório, com Python e Node.js instalados.

Para abrir o painel com a API:

```bash
python -m pip install -r backend/requirements.txt
python -m uvicorn backend.main:app --host 127.0.0.1 --port 8000
```

O painel fica em http://127.0.0.1:8000/ e a documentação dos endpoints em http://127.0.0.1:8000/docs.

Sem configuração de banco, a API usa o snapshot que acompanha o projeto. Para consultar o Neon, configure `PLANNING_DATABASE_URL` no ambiente do backend com uma conta de leitura Gold. Os endpoints e parâmetros estão em [backend/README.md](backend/README.md).

Para abrir apenas os arquivos estáticos:

```bash
python -m http.server --directory dist 8000
```

Acesse http://localhost:8000/. Nesse modo, o cálculo é local e as consultas à API ficam indisponíveis.

## Gerar a base local e executar os testes

```bash
python -m pip install -r requirements.txt -r backend/requirements.txt
python -m pip install httpx
python planning_pipeline.py
python -m unittest backend.test_api backend.test_history -v
node --test tests/*.test.cjs tests/*.test.mjs
```

Execute os testes sem `PLANNING_DATABASE_URL`, usando a base estática de referência. A geração local precisa vir antes dos testes JavaScript, que leem `data/planning/gold/planning.json`.

O pipeline grava as bases em `data/logistics/` e `data/planning/` e atualiza `dist/planning-data.js`, incluindo seu horário de geração. Essa execução não grava no Neon.

Os testes cobrem conservação de pedidos, capacidade por processo, ondas tardias, dimensionamento, parâmetros da API, seleção de data e comportamento em falhas. Há 1.364 comparações entre os resultados dos motores Python e JavaScript. Os testes de histórico usam consultas simuladas; a conexão com os serviços e a execução do agendamento precisam ser verificadas no ambiente integrado.

## Referências técnicas

O proxy da Vercel está em [dist/vercel.json](dist/vercel.json). Seu destino é o serviço [planejamento-operacional-neon-preview](https://planejamento-operacional-neon-preview.onrender.com), usado pela integração publicada.

O ETL de referência está preservado em `etl_pipeline.py`, a partir do [projeto de logística](https://github.com/giliardif/etl-logistics-pipeline), commit `70164ec98dcde8795734124242c3e8a45a11c141`.

As alterações de interface, código e infraestrutura passam pelo ambiente de teste antes da publicação.

**Giliardi Freitas**
