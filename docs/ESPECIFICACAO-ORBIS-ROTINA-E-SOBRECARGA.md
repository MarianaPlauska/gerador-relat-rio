# Especificação Funcional e Técnica: OrbisOS (Foco em Rotina e Sobrecarga)

**Autora:** Mariana Coutinho  
**Escopo:** Documento de referência para portabilidade e integração dos módulos de Rotina Pessoal, Capacidade e Prevenção de Sobrecarga do OrbisOS em aplicativo mobile.  
**Base de código:** `apps/relatorio` (`@supervisao/relatorio`) e `@supervisao/core`.

---

## 1. Mapa completo de funcionalidades do OrbisOS

O OrbisOS organiza a operação técnica em cinco frentes integradas. Todas compartilham o mesmo vocabulário de capacidade, prazos úteis e rastreabilidade de mudanças, sem depender de modelos de linguagem para cálculos matemáticos.

| Frente | Rotas web de referência | Papel na operação | Saídas principais |
| :--- | :--- | :--- | :--- |
| **Home e Meu dia** | `/` | Ponto de entrada enxuto com alternância entre tela limpa de atalhos e checklist pessoal da semana (`MeuChecklist`). | Lista de tarefas da pessoa logada, barra de ocupação com intercorrências e registro rápido de imprevistos. |
| **Semana e Ritos** | `/semana` (`?aba=visao`, `planejar`, `radar`, `fechar`, `checklist`) | Cadência semanal operacional: visão executiva, planejamento de segunda, radar 48h de quarta, fechamento de sexta e checklist pessoal. | Extrato congelado da semana, renegociações 48h, análise de estabilidade da fila, memória histórica semanal e link vivo. |
| **Dossiê Executivo** | `/dossie` e `/dossie/[id]` | Mesa de simulação tática por janelas de entrega (ondas), capacidade individual, raias por pessoa, cronograma Gantt e quadro Kanban. | Simulação determinística de cenários, redistribuição de carga, edição inline no Kanban, revisões congeladas (`v1.0`, `v1.1`) e trilha de auditoria. |
| **Relatórios PDF vetoriais** | Gerados em `/dossie/[id]` e `/semana` | Geração 100% vetorial no cliente (`jsPDF` + primitivas próprias de desenho) com gráficos de capacidade, raias, Gantt, Kanban e síntese executiva. | Arquivo PDF auditável sem captura rasterizada de tela, com autoria de Mariana Coutinho e paginação sem viúvas. |
| **Sincronização local e nuvem** | `nuvem.svelte.ts`, `armazenamento.ts`, `storeDossie.svelte.ts` | Persistência local imediata (`localStorage` isolado por espaço) combinada com sincronização debounced (1000 ms) no Firestore e proteção contra sobrescrita de campos em foco. | Funcionamento offline-first, salvamento automático com confirmação visual (toast) e reconciliação segura entre desktop, tablet e telefone. |

### 1.1 Ergonomia e padrões de interação recomendados para mobile e tablet

- **Alvos clicáveis:** mínimo de `36px` de altura (ideal `44px` em telas de telefone) para uso confortável com dedo e caneta (S Pen).
- **Edição direta no card:** horas nominais, prioridade, complexidade, situação e responsável alteráveis no próprio item, recalculando carga e disparando confirmação imediata de salvamento.
- **Números tabulares:** métricas, percentuais e horas renderizados com `font-variant-numeric: tabular-nums` em largura proporcional previsível.
- **Ações de fechamento genéricas:** nunca fixar meses estáticos no seletor; usar janelas relativas à data escolhida (`Fechar janela atual`, `Fechar período escolhido`, `Fechar mais de um mês`, `Fechar trimestre`, `Equilibrar a carga`, `Datas úteis`, `Isolar bloqueios`).

---

## 2. Módulo de Rotina e Execução Pessoal

Este módulo traduz o planejamento macro em execução diária sustentável para cada pessoa, registrando desvios reais à medida que acontecem.

### 2.1 Checklist diário e semanal (`MeuChecklist`)

1. **Seleção automática de itens:** filtra as demandas da última leitura/foto da semana atribuídas à pessoa (`responsavelEtapaAtual` ou `responsaveis`), excluindo itens cancelados.
2. **Conclusão em um toque:** marcar ou desmarcar grava o timestamp ISO local em `checklistFeito[codigo]`. Itens marcados deixam imediatamente de somar nas horas planejadas restantes.
3. **Leitura de carga em tempo real:** exibe a barra de uso combinando horas das tarefas ainda abertas com o total de intercorrências registradas na semana:

```text
horasPlanejadasAbertas = soma(horasDaDemanda(card)) para cada card não concluído e não marcado no checklist
horasIntercorrencias   = soma(intercorrencia.horas) para a pessoa na semana
cargaConsumida         = arredondar1Casa(horasPlanejadasAbertas + horasIntercorrencias)
razaoUso               = cargaConsumida / capacidadeSemanalPessoa
```

4. **Faixas visuais da barra pessoal (`MetricBar`):**
   - `razaoUso < 0.70`: estado normal (`ok`), dentro do corte planejável de 70%.
   - `0.70 <= razaoUso <= 1.00`: estado de reserva (`buffer`), consumindo a faixa reservada para suporte e imprevistos.
   - `razaoUso > 1.00`: estado de sobrecarga (`over`), exibindo alerta explícito `Sobrecarga X%`.

### 2.2 Registro de intercorrências com abatimento de horas

Intercorrências são eventos não planejados (suporte urgente, alinhamento crítico, queda de ambiente, reunião fora da agenda) que drenam a capacidade útil da pessoa.

- **Campos obrigatórios:** descrição curta (`descricao`), duração em horas com passo `0.5` (`horas > 0`), timestamp (`em`) e responsável (`pessoa`).
- **Efeito imediato na capacidade:**
  - Soma em `cargaConsumida` na barra do checklist.
  - Abate o saldo disponível da jornada útil semanal:

```text
saldoPlanejavelRestante = max(0, capacidadeSaudavelHoras - horasProjetadasAtivas - horasIntercorrencias)
```

- **Remoção reversível:** qualquer registro errado pode ser removido em 1 toque, restaurando instantaneamente a capacidade disponível.

### 2.3 Cadência de ritos semanais

| Rito | Momento | Objetivo | Ações concretas e dados gravados |
| :--- | :--- | :--- | :--- |
| **Planejar (Segunda)** | Início da semana | Definir escopo realista dentro do corte saudável e congelar o extrato da semana. | Importar CSV ou carregar fila; validar capacidade por pessoa (70/30); definir `prazoAssumido[codigo]`; sinalizar itens para fatiamento (`fatiar[codigo]`); congelar `extrato` (`extratoSegundaApresentado = true`). |
| **Radar 48h (Quarta)** | Meio da semana | Antecipar estouros antes de sexta, atuando sobre riscos de prazo ou bloqueio. | Lista automaticamente itens abertos que vencem em até 2 dias úteis (`vencendoEm48h`), já estão atrasados ou estão parados há mais de 3 dias úteis. Permite **Cobrar** (`acoesQuarta[codigo].status = 'cobrado'`), **Adiar data** (grava `renegociacoes[codigo]` e atualiza `prazoAssumido`), ou **Passar para próxima semana** (`status = 'adiado'`, adiciona em `saiuDaMeta`). |
| **Fechar (Sexta)** | Fim da semana | Consolidar estimado x realizado, registrar causas reais de desvio e alimentar a memória histórica. | Marcar conclusão real, registrar `voltouPr` (retorno em revisão de código/QA), classificar desvios (`suporte_critico`, `escopo_subestimado`, `bloqueio_externo`, `wip_alto`), rodar calibração da reserva de suporte, gravar `revisaoSextaFeita = true` e consolidar `RegistroMemoriaSemana`. |

### 2.4 Estados de tarefa e ciclo de vida (`SituacaoItemDossie`)

Toda demanda opera sobre quatro estados canônicos:

| Estado (`situacao`) | Rótulo UI | Entra na carga ativa? | Conta no teto da onda? | Visibilidade no quadro |
| :--- | :--- | :---: | :---: | :--- |
| `ativa` | `Ativa` | Sim | Sim | Visível normalmente na coluna da onda. |
| `concluida` | `Concluída` | Não (zera para `0h`) | Não na carga ativa | Permanece na coluna com estilo riscado e opacidade reduzida para referência visual. |
| `prorrogada` | `Prorrogada` | Não (sai imediatamente) | Não (sai imediatamente) | Sai do quadro ativo e agrupa na área recolhível `Cancelados e prorrogados (N)` logo abaixo do quadro. |
| `cancelada` | `Cancelada` | Não (sai imediatamente) | Não (sai imediatamente) | Sai do quadro ativo e agrupa na área recolhível `Cancelados e prorrogados (N)` logo abaixo do quadro. |

**Regras operacionais obrigatórias:**
- Alterar para `prorrogada` ou `cancelada` abate na hora a carga da pessoa, recalcula ocupação da onda e chance de cumprimento, e exibe toast de salvamento automático.
- Na área `Cancelados e prorrogados (N)`, cada item oferece botão **Reativar** em 1 clique, devolvendo `situacao = 'ativa'` e restaurando imediatamente o item para sua onda e cálculo de carga.
- Retrocompatibilidade: registros legados que possuem apenas `concluida: true` sem o campo `situacao` devem ser interpretados como `situacao = 'concluida'`, e os demais como `'ativa'`.

---

## 3. Módulo de Capacidade e Sobrecarga (Regras e Fórmulas)

Todas as fórmulas abaixo são determinísticas e livres de dependências externas, prontas para implementação direta em Dart, Kotlin, Swift ou TypeScript.

### 3.1 Jornada útil real (calendário BR/RJ e recessos)

A contagem de dias úteis entre `inicioIso` e `fimIso` (inclusive) descarta:
1. Sábados (`getUTCDay() === 6`) e domingos (`getUTCDay() === 0`).
2. **Feriados nacionais fixos:** `01-01`, `04-21`, `05-01`, `09-07`, `10-12`, `11-02`, `11-15`, `11-20`, `12-25`.
3. **Feriados móveis** derivados da Páscoa (algoritmo gregoriano anônimo):
   - Carnaval segunda: `pascoa - 48 dias`
   - Carnaval terça: `pascoa - 47 dias`
   - Sexta-Feira Santa: `pascoa - 2 dias`
   - Corpus Christi: `pascoa + 60 dias`
4. **Feriados regionais opcionais (RJ, quando `incluirFeriadoRj = true`):** `01-20` (São Sebastião) e `04-23` (São Jorge).
5. **Regime de recesso:** intervalo customizado (`usarRecessoInformado` com `recessoInicio..recessoFim`) ou presets (`recesso_21_31`, `recesso_24_31`, `sem_24_25_31`, `so_natal`).

### 3.2 Reserva de suporte, corte saudável (70%) e fator de projeção

Parâmetros padrão (`PARAMETROS_SIMULACAO_PADRAO`):
- `reservaSuportePct = 30` (fração planejável padrão = `70%`, com piso de segurança de `30%`, ou seja `fracaoPlanejavel = max(0.3, (100 - reservaSuportePct) / 100)`).
- `fatorMargem` (fator de projeção de esforço nominal para esforço real): `1` (otimista/nominal), `1.8` (moderado) ou `2.5` (padrão conservador cobrindo revisão, testes, deploy e contexto).
- `limiteSimultaneasPorPessoa = 2` (teto de WIP individual).
- `metaConfiancaPct = 85` (P85, ou opção `50` para P50).

**Fórmulas por pessoa (janela semanal):**

```text
capacidadeSaudavelHoras = arredondar1Casa(horasSemanais * fracaoPlanejavel)
horasNominaisAtivas     = soma(item.horasNominais) dos itens ativos da pessoa na janela atual
horasProjetadasAtivas   = arredondar1Casa(horasNominaisAtivas * fatorMargem)
percentualUso           = capacidadeSaudavelHoras > 0
                          ? round((horasProjetadasAtivas / capacidadeSaudavelHoras) * 100)
                          : 0
excessoHoras            = max(0, arredondar1Casa(horasProjetadasAtivas - capacidadeSaudavelHoras))
```

**Classificação do status individual:**
- `com_espaco` (`Com espaço`): `percentualUso < 85`
- `no_limite` (`No limite`): `85 <= percentualUso <= 105`
- `sobrecarregado` (`Sobrecarregado`): `percentualUso > 105`

**Capacidade de uma janela de `D` dias úteis (equipe ou indivíduo):**

```text
capacidadeTotalJanela      = (horasSemanais / 5) * D
capacidadePlanejavelJanela = capacidadeTotalJanela * fracaoPlanejavel
ocupacaoJanelaPct          = round((horasProjetadasJanela / capacidadePlanejavelJanela) * 100)
```

**Calibração histórica automática da reserva de suporte (`bufferPeloHistorico`):**

```text
suportePorSemana = totalChamadosSuporteUltimasSemanas / numSemanas
esforcoTipico    = mediana(horasDosChamadosSuporte) // fallback 4h
bufferSugerido   = clamp(round(((suportePorSemana * esforcoTipico) / horasSemanais) * 100 / 5) * 5, 10, 50)
```

### 3.3 Teto de frentes simultâneas (WIP) e Lei de Little

**Teto de trabalho em paralelo:**
```text
wipRecomendadoEquipe = max(1, numPessoas) * max(1, limiteSimultaneasPorPessoa)
```

**Tempo médio de espera pela Lei de Little (`L = lambda * W`, logo `W = L / lambda`):**
```text
ritmoDiario            = max(0.25, (mediaEntregasSemanais / 5) * fatorCapacidade)
tempoMedioAtualDias    = arredondar1Casa(wipAtual / ritmoDiario)
tempoMedioFocadoDias   = arredondar1Casa(wipRecomendadoEquipe / ritmoDiario)
ganhoDiasUteis         = arredondar1Casa(max(0, tempoMedioAtualDias - tempoMedioFocadoDias))
```

**Auditoria de validade das 5 premissas da Lei de Little (`auditarLeiDeLittle`):**
Antes de confiar em projeção linear, o motor verifica 5 premissas com limiares explícitos:

| ID | Premissa | Cálculo | Limiar de aprovação |
| :--- | :--- | :--- | :--- |
| **P1** | Chegada igual a saída | `abs(chegadas - saidas) / max(chegadas, saidas) * 100` | `<= 15%` |
| **P2** | Conservação dos itens | `(cancelados / encerrados) * 100` | `< 5%` |
| **P3** | Volume em andamento estável | `abs(wipFinal - wipInicial) / wipInicial * 100` | `<= 10%` |
| **P4** | Idade do WIP estável | `(itensComIdade > p85Historico) / totalWip * 100` | `<= 15%` |
| **P5** | Unidades consistentes | `filaSegmentada || (max(p50Classes) / min(p50Classes) <= 3)` | Razão `<= 3x` ou filas separadas |

- `scoreEstabilidade` = quantidade de premissas atendidas (`0` a `5`).
- Se `scoreEstabilidade < 4`, o sistema ativa `bloquearPrevisaoLinear = true` e aciona obrigatoriamente os modelos não lineares: `markov`, `fila_preemptiva`, `monte_carlo` e `bayesiano`.

### 3.4 Cadeia de Markov absorvente (`markovAbsorvente.ts`)

Modela o ciclo de vida real dos itens em passos de 1 dia útil com 4 estados transientes (`Novo`, `Planejado`, `Em andamento`, `Aguardando`) e 2 estados absorventes (`Concluído`, `Cancelado`).

**Formulação matricial:**
- `Q` (4x4): probabilidades de transição diária entre estados transientes.
- `R` (4x2): probabilidades de absorção diária para `Concluído` ou `Cancelado`.
- **Matriz fundamental:** `N = (I - Q)^(-1)` (resolvida por eliminação de Gauss-Jordan com pivoteamento parcial). `N[i][j]` representa o número esperado de dias úteis que um item iniciado no estado `i` passa no estado `j` antes de encerrar.
- **Tempo esperado até encerramento:** `t[i] = soma_j(N[i][j])`.
- **Variância e desvio padrão do tempo até absorção:**
  `var[i] = soma_j((2 * N[i][j] - I[i][j]) * t[j]) - t[i]^2`, `desvio[i] = sqrt(max(0, var[i]))`.
- **Probabilidades de absorção (concluir vs cancelar):** `B = N * R`.

**Matrizes de referência padrão (quando não há histórico diário contínuo de transições):**
```text
Q_atual = [
  [0.72, 0.18, 0.07, 0.02],
  [0.00, 0.84, 0.12, 0.03],
  [0.00, 0.02, 0.66, 0.11],
  [0.00, 0.05, 0.15, 0.77]
]
R_atual = [
  [0.005, 0.005],
  [0.005, 0.005],
  [0.205, 0.005],
  [0.015, 0.015]
]
```
Quando há fotos em dias úteis consecutivos (`diasEntre(fotoAnterior, fotoAtual) === 1`), o motor conta transições observadas `contagens[i][j]` e normaliza cada linha (`Q[i][j] = contagens[i][j] / totalLinha`) para calibragem real.

### 3.5 Fila preemptiva M/G/1 (`filaPreemptiva.ts`)

Quantifica o efeito explosivo de interrupções de suporte urgente (classe 1, prioritária, preemptive-resume) sobre o tempo de entrega de demandas planejadas de sistema (classe 2).

**Parâmetros padrão (`PARAMETROS_FILA_PADRAO`):**
- `horasSemana = 40`, `horasPorDiaUtil = 8`
- `evolucoesSemana = 2`, `duracaoSistemaHoras = 10` (`E[S2]`), `cv2Sistema = 1.0`
- `duracaoSuporteHoras = 1.5` (`E[S1]`), `cv2Suporte = 1.2`
- `penalidadeContextoHoras = 0.45` (`delta`, custo cognitivo fixo de retomada por interrupção)
- `limiarInflexao = 6` chamados por semana

**Fórmulas exatas (para `chamadosSemana = c`):**
```text
S1_efetivo    = duracaoSuporteHoras + penalidadeContextoHoras
E[S1_ef^2]    = cv2Suporte * (duracaoSuporteHoras^2) + (S1_efetivo^2)
S2            = duracaoSistemaHoras
E[S2^2]       = (1 + cv2Sistema) * (S2^2)

lambda1       = c / horasSemana
lambda2       = evolucoesSemana / horasSemana
rho1          = lambda1 * S1_efetivo
rho2          = lambda2 * S2
rhoTotal      = rho1 + rho2

instavel      = rhoTotal >= 0.99
perdaContexto = c * penalidadeContextoHoras
pontoInflexao = c >= limiarInflexao

Se instavel:
  E[T2] = Infinity
Senão:
  E[T2] = (S2 / (1 - rho1)) + ((lambda1 * E[S1_ef^2] + lambda2 * E[S2^2]) / (2 * (1 - rho1) * (1 - rhoTotal)))
  tempoSistemaDiasUteis = E[T2] / horasPorDiaUtil
```

### 3.6 Atualização Bayesiana (Gamma-Poisson e Beta-Binomial)

#### A) Ritmo de entregas e previsão probabilística (Gamma-Poisson + Binomial Negativa)

Com prior `Gamma(alfa0, beta0)` e vetor observado `entregasPorSemana = [k_1, k_2, ..., k_m]`:
```text
alfaPosterior = alfa0 + soma(entregasPorSemana)
betaPosterior = beta0 + m
mediaSemanal  = alfaPosterior / betaPosterior
IC90          = [quantil(0.05), quantil(0.95)] via CDF Gamma regularizada P(alfa, x * beta)
```
**Simulação preditiva para janela de `D` dias úteis (`N = 10.000` amostras determinísticas):**
1. Para cada amostra `i`: sortear `taxaSemanal ~ Gamma(alfaPosterior, betaPosterior)` (Marsaglia e Tsang).
2. Sortear `entregas[i] ~ Poisson(taxaSemanal * D / 5)`.
3. Ordenar `entregas`:
   - `p95 = entregas[floor(0.05 * N)]` (95% de chance de entregar ao menos esse total)
   - `p85 = entregas[floor(0.15 * N)]` (teto seguro de 85% de confiança)
   - `p50 = entregas[floor(0.50 * N)]` (mediana)
   - `chanceAoMenos(k) = count(entregas >= k) / N`

#### B) Taxa de retrabalho e qualidade real (Beta-Binomial)

Com prior `Beta(a0, b0)`, `retornos` observados (reaberturas ou retornos em PR) em `entregas` totais:
```text
aPosterior        = a0 + retornos
bPosterior        = b0 + max(0, entregas - retornos)
taxaRetornoMedia  = aPosterior / (aPosterior + bPosterior)
IC90              = [quantilBeta(0.05), quantilBeta(0.95)] via Beta incompleta regularizada
qualidadeReal     = 1 - taxaRetornoMedia
distanciaPontos   = (qualidadeAparente - qualidadeReal) * 100
```

### 3.7 Sinais objetivos de estagnação e bloqueio (`analiseSemanal.ts`)

Cada demanda aberta recebe exatamente um sinal objetivo, avaliado em ordem estrita de precedência:

1. **`travado` (bloqueio):**
   - **Confirmado (`origem: 'confirmado'`):** `fechamento.motivo === 'bloqueio_externo'`, causa contendo `terceiro/bloqueio`, `dependenciaPorItem[codigo]` preenchido, ou `comQuem` igual a `com_o_cliente` / `com_times_internos`.
   - **Inferido (`origem: 'inferido'`):** status/etapa contendo `aguard` ou `etapaAtualStatus === 'parada_na_fila'`, sem causa formal registrada.
2. **`estagnacao` (qualquer um dos sinais abaixo):**
   - Idade aberta em dias úteis (`diasEntre(abertura, hoje)`) superior ao `P85` histórico do projeto (quando amostra `>= 4`).
   - Parado na mesma etapa entre duas leituras consecutivas (`diasParado > 0` sem avanço de etapas concluídas).
   - Mais de 1 adiamento acumulado (`contarAdiamentos > 1`, comparando extrato, prazo assumido, renegociações e previsão).
   - Item marcado como reaberto (`card.reaberto === true`) ou com retorno em PR (`fechamento[codigo].voltouPr === true`).
   - Prazo assumido vencido (`prazo < hoje` ainda aberto) ou concluído após o prazo assumido.
3. **`fora_do_plano`:** item aberto que não estava no extrato congelado de segunda-feira (`excedente`).
4. **`no_trilho`:** item dentro do prazo assumido sem bloqueios, sem sinais de estagnação e sem retorno em PR.

---

## 4. Contratos de Dados (TypeScript e JSON)

Os contratos abaixo refletem fielmente os tipos em produção no OrbisOS e podem ser compartilhados diretamente com o backend ou armazenamento local (SQLite/Realm/IndexedDB/Firestore) do aplicativo mobile.

### 4.1 Tipos TypeScript canônicos

```ts
export type SituacaoItemDossie = 'ativa' | 'concluida' | 'prorrogada' | 'cancelada';

export type NivelPrioridade = 'critica' | 'alta' | 'normal' | 'baixa';

export type NivelComplexidade = 'alta' | 'media' | 'baixa';

export type NivelEntrega = 'compromisso_critica' | 'evolucao_estrutural' | 'ajuste_suporte';

export type OndaDossie = 'estabilizacao' | 'dezembro' | 'espera' | 'janeiro' | 'pausado_p2';

export type OndaPlanoDossie = 'DEZ' | 'VIRADA' | 'MEIO_JAN' | 'Q1';

export type RegimeCalendario = 'recesso_21_31' | 'recesso_24_31' | 'sem_24_25_31' | 'so_natal';

export type MotivoDesvio =
  | 'suporte_critico'
  | 'escopo_subestimado'
  | 'bloqueio_externo'
  | 'wip_alto';

export type SinalSemana = 'no_trilho' | 'travado' | 'estagnacao' | 'fora_do_plano';

/** Demanda individual (Dossiê e Kanban) */
export interface ItemDossie {
  codigo: string;
  numeroUnico: number;
  titulo: string;
  modulo: string;
  onda: OndaDossie;
  prioridadeOriginal: string;
  prioridadeManual?: NivelPrioridade;
  statusOriginal: string;
  responsavel: string;
  inicio?: string;          // ISO YYYY-MM-DD
  vencimento?: string;      // ISO YYYY-MM-DD
  horasNominais?: number;   // passo 0.5
  origemHoras?: 'informada' | 'estimada';
  bloqueioExterno?: string;
  anomaliaData?: string;
  notaDecisao?: string;
  diasUteis?: number;
  semResponsavel?: boolean;
  semEstimativa?: boolean;
  vazamentoP2?: boolean;
  compromissoDezembro?: boolean;
  concluida?: boolean;      // mantido por retrocompatibilidade
  situacao?: SituacaoItemDossie;
  nivelEntregaManual?: NivelEntrega;
  complexidadeManual?: NivelComplexidade;
  dependeDe?: string[];
  ondaPlanejada?: OndaPlanoDossie;
  motivoAlocacao?: string;
}

/** Cadastro de capacidade semanal por pessoa */
export interface CapacidadePessoaDossie {
  id: string;
  nome: string;
  horasSemanais: number;
}

/** Parâmetros globais de capacidade e simulação */
export interface ParametrosSimulacao {
  regime: RegimeCalendario;
  incluirFeriadoRj: boolean;
  reservaSuportePct: number;          // padrão: 30
  limiteSimultaneasPorPessoa: number; // padrão: 2
  fatorMargem: 1 | 1.8 | 2.5;         // padrão: 2.5
  metaConfiancaPct?: 50 | 85;         // padrão: 85
  usarRecessoInformado?: boolean;
  recessoInicio?: string;             // ISO YYYY-MM-DD
  recessoFim?: string;                // ISO YYYY-MM-DD
}

/** Registro pessoal de intercorrência (abate capacidade semanal) */
export interface IntercorrenciaSemana {
  id: string;
  descricao: string;
  horas: number;                      // passo 0.5, > 0
  em: string;                         // ISO timestamp local
  pessoa: string;
}

/** Carga calculada por pessoa para régua de sobrecarga */
export interface CargaPessoaAgente {
  id: string;
  nome: string;
  horasSemanais: number;
  capacidadeSaudavelHoras: number;    // horasSemanais * (1 - reservaSuportePct/100)
  horasNominaisAtivas: number;
  horasProjetadasAtivas: number;      // horasNominaisAtivas * fatorMargem
  horasFuturasEmAndamento: number;
  horasJaneiroProjetadas: number;
  percentualUso: number;              // round((horasProjetadasAtivas / capacidadeSaudavelHoras) * 100)
  status: 'com_espaco' | 'no_limite' | 'sobrecarregado';
  rotuloStatus: 'Com espaço' | 'No limite' | 'Sobrecarregado';
  itensAtivos: number;
  codigosAtivos: string[];
  colisoesPrazo: number;
  proximaEntregaIso?: string;
}

/** Pacote consolidado de sobrecarga e risco para tela mobile */
export interface MetricasSobrecargaMobile {
  dataReferencia: string;
  diasUteisRestantes: number;
  reservaSuportePct: number;
  fatorMargem: 1 | 1.8 | 2.5;
  wipAtual: number;
  wipRecomendado: number;
  tempoCicloLittleDias: number;
  scoreEstabilidadeLittle: number;    // 0..5
  bloquearPrevisaoLinear: boolean;
  chanceCumprimentoPct: number;       // 0..100
  chamadosSuporteSemana: number;
  rhoTotalFila: number;               // instável se >= 0.99
  tempoSistemaDiasUteis: number | null;
  perdaContextoHorasSemana: number;
  taxaRetornoRealPct: number;
  equipe: CargaPessoaAgente[];
  intercorrenciasSemana: IntercorrenciaSemana[];
  sinais: Array<{
    codigo: string;
    titulo: string;
    responsavel: string;
    sinal: SinalSemana;
    motivo: string;
    bloqueio?: 'confirmado' | 'inferido';
  }>;
}
```

### 4.2 Payload JSON de referência para sincronização mobile

```json
{
  "dataReferencia": "2026-12-14",
  "parametros": {
    "regime": "recesso_24_31",
    "incluirFeriadoRj": true,
    "reservaSuportePct": 30,
    "limiteSimultaneasPorPessoa": 2,
    "fatorMargem": 2.5,
    "metaConfiancaPct": 85
  },
  "pessoa": {
    "id": "mariana",
    "nome": "Mariana Coutinho",
    "horasSemanais": 40,
    "capacidadeSaudavelHoras": 28,
    "horasNominaisAtivas": 10.5,
    "horasProjetadasAtivas": 26.3,
    "horasIntercorrencias": 2.5,
    "percentualUso": 94,
    "status": "no_limite",
    "rotuloStatus": "No limite",
    "itensAtivos": 2,
    "codigosAtivos": ["DEV-045", "DEV-048"],
    "colisoesPrazo": 0
  },
  "itens": [
    {
      "codigo": "DEV-045",
      "numeroUnico": 45,
      "titulo": "Vacinas com dashboard",
      "modulo": "Vacinas",
      "onda": "dezembro",
      "prioridadeOriginal": "Prioridade 1",
      "prioridadeManual": "critica",
      "complexidadeManual": "alta",
      "statusOriginal": "Em andamento",
      "situacao": "ativa",
      "responsavel": "Mariana Coutinho",
      "inicio": "2026-12-14",
      "vencimento": "2026-12-18",
      "horasNominais": 6.5,
      "origemHoras": "informada",
      "ondaPlanejada": "DEZ"
    },
    {
      "codigo": "DEV-052",
      "numeroUnico": 52,
      "titulo": "Exportação legada CSV",
      "modulo": "Relatórios",
      "onda": "dezembro",
      "prioridadeOriginal": "Normal",
      "statusOriginal": "Prorrogado",
      "situacao": "prorrogada",
      "responsavel": "Mariana Coutinho",
      "horasNominais": 4,
      "origemHoras": "informada"
    }
  ],
  "intercorrencias": [
    {
      "id": "ic-1734192000000",
      "descricao": "Suporte crítico em produção",
      "horas": 2.5,
      "em": "2026-12-14T11:30:00",
      "pessoa": "Mariana Coutinho"
    }
  ],
  "metricasSobrecarga": {
    "diasUteisRestantes": 7,
    "wipAtual": 6,
    "wipRecomendado": 6,
    "tempoCicloLittleDias": 4.8,
    "scoreEstabilidadeLittle": 4,
    "bloquearPrevisaoLinear": false,
    "chanceCumprimentoPct": 86,
    "chamadosSuporteSemana": 4,
    "rhoTotalFila": 0.695,
    "tempoSistemaDiasUteis": 3.4,
    "perdaContextoHorasSemana": 1.8,
    "taxaRetornoRealPct": 8.2
  }
}
```

### 4.3 Recomendações de arquitetura para o app mobile

1. **Motor de cálculo local (offline-first):** portar as funções puras de `parserAvantExpandido.ts` (dias úteis), `agenteDecisao.ts` (carga e prioridade), `auditoriaLittle.ts`, `markovAbsorvente.ts`, `filaPreemptiva.ts` e `bayesiano.ts` para rodar sem rede no aparelho.
2. **Debounce e resolução de conflitos:** gravar alterações locais imediatamente e sincronizar em lote após 1000 ms, preservando campos em edição ativa (`camposEmFoco`) ao receber snapshots remotos do Firestore.
3. **Separação de estados inativos:** manter `cancelada` e `prorrogada` sempre fora dos somatórios de capacidade, WIP e teto de onda, mas acessíveis em lista recolhível com reativação em 1 toque.
4. **Higiene de texto:** evitar jargão técnico cru em resumos para gestão e manter textos gerados sem travessões.
