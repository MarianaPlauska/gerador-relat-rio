# OrbisOS: o que é, como funciona e o plano

Atualizado em 16/12/2026. Autoria: Mariana Coutinho.

No ar: https://orbissystem.vercel.app

## 1. O que é

O OrbisOS é uma camada determinística entre as fontes externas do time (AVANT, Git, suporte, calendário, notas da gestão) e os artefatos que a gestão lê (PDF, link vivo, resumo, planilha). Ele lê, calcula, simula e emite. Não substitui o AVANT nem abre chamados.

```text
Fontes externas      AVANT e trackers | Git | Suporte | Calendário e feriados | Notas da gestão
        |
Motor determinístico Lei de Little | Markov absorvente | Fila preemptiva | Monte Carlo e Bayes | Parsers locais
        |
Bancada no navegador Diário e Meu dia | Semana | Dossiê Executivo | Auditoria matemática
        |
Fábrica de artefatos PDF vetorial | Link vivo | Resumo e ata | Planilha Excel
```

Três regras sustentam o produto:

1. O painel do gestor é a fonte da verdade. O OrbisOS só lê e compara; não recalcula o que o painel já mostra.
2. Toda conta (prazo, hora, percentual, risco, alocação) é feita em código testado. IA, quando usada, só redige texto a partir de números já calculados.
3. Leitor de link e de PDF não paga nem cria conta.

## 2. Stack e estrutura

| Parte | Onde | O que faz |
| :--- | :--- | :--- |
| App | `apps/relatorio` (`@supervisao/relatorio`) | SvelteKit estático, Svelte 5 com runes, TypeScript, CSS nativo com `@layer` e OKLCH |
| Regras puras | `packages/core` (`@supervisao/core`) | Leitores do painel, fluxo, plano, checklist, modelos de relatório, acesso, planilha. Sem DOM, com vitest |
| Funções serverless | `api/` | `redigir-executivo.ts`, `ia/diretoria`, `ia/meta`, `ia/organizar` (redator opcional) e `admin.py` |
| Nuvem | Firebase (Auth por e-mail e senha, Firestore) | Sincronização opcional, links publicados, convites |
| Publicação | Vercel, projeto `orbisos` | Cada envio para a `main` publica sozinho (`vercel.json`) |

Dependências principais: `jspdf` e `pdfmake` (PDF), `exceljs` e `read-excel-file` (planilha), `tesseract.js` e `pdfjs-dist` (leitura de print e PDF), `@xyflow/svelte` (fluxogramas), `bits-ui` (primitivas acessíveis), `d3-scale`, `@mlc-ai/web-llm` (IA local opcional), `firebase`.

Comandos (sempre `npm.cmd`, não há pnpm):

```text
npm.cmd run dev
npm.cmd run lint:css -w @supervisao/relatorio
npm.cmd run lint -w @supervisao/relatorio
npm.cmd run check -w @supervisao/relatorio
npm.cmd test
npm.cmd run build
```

Testes: 35 arquivos (306 testes) em `packages/core` e 19 arquivos (125 testes) em `apps/relatorio` (fluxo, dossiê, inteligência, análise e interpretador da semana).

## 3. Telas

Menu lateral em `src/lib/shell/navigation.ts`.

| Grupo | Rota | Para quê |
| :--- | :--- | :--- |
| Início | `/` | Visão da semana e Meu checklist |
| Painel e cards | `/painel` | Diário do painel: colar print, Ctrl+C ou CSV, comentar e guardar por pasta |
| | `/cards` | Busca, filtros e detalhe das demandas lidas |
| Ciclo e rotina | `/semana` | Abas Visão, Planejar, Radar 48h, Fechar e Checklist |
| | `/calendario` | Cronograma do mês |
| | `/mes` | Consolidado do mês e relatório mensal |
| | `/atas` | Atas, combinados e radar de prazos |
| Ferramentas | `/listas` | Checklists de implantação |
| | `/fluxos` | Fluxogramas (texto, Mermaid ou arrastar) |
| | `/planilhas` | Material solto vira orçamento e .xlsx de 3 abas |
| | `/priorizacao` | Impacto x Esforço e RICE |
| Relatórios | `/dossie`, `/dossie/[id]` | Dossiê Executivo: ondas, capacidade, Gantt, Kanban, parecer, revisões e PDF |
| | `/relatorio` | Relatório por modelo de blocos: PDF, Excel e link |
| | `/vivos` | Links públicos que atualizam sozinhos |
| | `/consultor` | Auditoria cruzada do mês: AVANT x Git |
| | `/modelos` | Estrutura dos relatórios |
| | `/retornos` | Respostas dos links (Ciente, Concordo, Dúvida, comentário) |
| Outras | `/entrar`, `/perfil`, `/comecar`, `/sobre`, `/roadmap`, `/ler` (link recebido) | Conta, perfil, onboarding, roadmap 2027 e leitura pública |
| Design | `/ui-kit`, `/brand`, `/brand-lab` | Kit T3 e laboratório de marca |

Ctrl+K abre a paleta de comandos.

## 4. Entrada de dados

- Ctrl+C da tela do painel, print (OCR no navegador com tesseract.js) ou CSV da lista de Demandas.
- Leitores em `packages/core/src/leitor/`: totais, cards, etapas, ondas, CSV, descarte, mesclagem, Gantt, métricas automáticas.
- Notas da gestão: `lib/inteligencia/parserAnotacoesGestao.ts` (janelas, expansão de escopo, bloqueios, teto de ocupação de 85%).
- AVANT expandido: `lib/dossie/parserAvantExpandido.ts`.
- Git: `lib/consultor/gitMarkdownParser.ts` (log em .md).
- Cada leitura vira uma foto do dia. A sequência de fotos é o histórico.

## 5. Motor determinístico

| Mecanismo | Arquivo | Onde aparece |
| :--- | :--- | :--- |
| Auditoria das 5 premissas da Lei de Little | `lib/inteligencia/auditoriaLittle.ts` | Semana e Auditoria do Dossiê |
| Lei de Little, impacto de WIP | `lib/previsao/motorProbabilistico.ts` | Previsão de ondas |
| Markov absorvente (4 transientes, 2 absorventes) | `lib/inteligencia/markovAbsorvente.ts` | Semana. Usa as transições reais entre fotos quando há histórico; senão, a matriz de referência |
| Fila M/G/1 preemptiva (suporte interrompe evolução) | `lib/inteligencia/filaPreemptiva.ts` | Auditoria do Dossiê |
| Monte Carlo com semente fixa e dias úteis BR/RJ | `lib/previsao/motorProbabilistico.ts` | Dossiê, ondas, Semana |
| Gamma-Poisson (vazão) e Beta-Binomial (retrabalho) | `lib/inteligencia/bayesiano.ts` | Semana e Auditoria do Dossiê |
| Dados de referência DEV/KITU | `lib/inteligencia/referenciaDevKitu.ts` | Prior e matrizes enquanto não há histórico |
| Agente de decisão e dependências | `lib/dossie/agenteDecisao.ts`, `dependencias.ts` | Redistribuição de carga e motivo de cada decisão |

Capacidade: 70% planejável e 30% de reserva para suporte e imprevistos. Base do time DEV/KITU: Douglas Cerqueira 30 h, Mariana Coutinho 40 h, Rodrigo Cinelli 40 h (110 h nominais, 77 h planejáveis).

Diferenças entre o desenho estratégico e o código, para não confundir:

- Não existe `monteCarlo.ts`. O Monte Carlo está em `previsao/motorProbabilistico.ts`.
- O núcleo de cálculo não usa LLM. Há redator opcional em `api/` que chama Gemini ou Groq (chave no servidor) e IA local por WebLLM nos campos de texto. Nenhum deles altera número.

## 6. Bancada

- **Início e Meu checklist:** tarefas da pessoa na última foto, marcar feito em um toque, barra de carga com intercorrências (abaixo de 70% normal, até 100% reserva, acima disso sobrecarga). Segue a pessoa logada e mostra a Ação do dia vinda da Matriz da semana, travados primeiro.
- **Diário do painel:** captura, triagem, comentário por card, registro com PDF.
- **Matriz da semana:** pessoa x dia, cadeado da gestão, dias sem fazer pela data, perda por troca de tarefa, chance de fechar os travados e Redistribuir excedente (`routes/semana/MatrizSemana.svelte`, lógica em `lib/semana/matrizSemana.ts`).
- **Semana:** plano por pessoa, Radar 48h, fechamento com extrato congelado, análise semanal (Little, Markov, Bayes), link vivo e .xlsx.
- **Dossiê Executivo:** ondas, capacidade individual, raias, Gantt, Kanban com edição inline, anotações da gestão, revisões congeladas (v1.0, v1.1), fechamento e reabertura do direcionamento, trilha de auditoria.
- **Consultor:** cruza AVANT e Git e estima retrabalho real.

## 7. Artefatos

| Saída | Gerador |
| :--- | :--- |
| PDF por modelo de blocos | `lib/pdf.ts` (pdfmake) |
| PDF espelho da semana | `lib/exportacao/pdfEspelho.ts` |
| PDF vetorial do Dossiê | `lib/dossie/pdfVetorial/` (jsPDF, cenas próprias, Source Sans 3 e Martian Mono) |
| PDF do Consultor | `lib/consultor/pdfConsultor.ts` |
| Link vivo e link interativo | `lib/exportacao/linkVivo.ts`, `publicados/{codigo}` no Firestore |
| Planilha | `lib/exportacao/xlsxSemana.ts`, `lib/planilhas/xlsx` |
| Mensagem do Teams e pacote para IA gratuita | `lib/saidas.ts`, `core/pacote.ts` |

São quatro geradores de PDF separados. Unificar é tarefa do plano.

## 8. Dados, nuvem e acesso

- Cópia de trabalho no `localStorage`, isolada por espaço. Backup em .json.
- Com Firebase: gravação no Firestore após alguns segundos, a versão mais nova vence. `usuarios/{uid}/geral/dados`, `fotos/{id}`, `registros/{id}`, `imagens/{id}` (cada documento abaixo de 1 MB).
- Convites e papéis (dono, supervisor, leitor) em `convites/` e `usuarios/{donoUid}/membros/`. Lógica em `packages/core/src/acesso.ts`.
- Limites conhecidos: regras nunca rodaram no emulador; projeto liberado no convite só filtra a tela; e-mail não verificado; última gravação vence.

## 9. Design T3 (Cartografia de Radar)

- Estratégia em `docs/BRAND.md`. Tokens em `design/tokens.tokens.json` e `src/lib/styles/tokens.css`. Kit em `src/lib/ui`.
- Três camadas de token. Fora de `tokens.css`, nada de cor literal, fonte, raio, z-index ou sombra sem `var(--...)`, e nada de `var(--prim-*)`.
- Fontes: Schibsted Grotesk, Source Sans 3, Martian Mono.
- Raios: 4 px em controle, 6 px no máximo em painel, 0 em divisória.
- Símbolo: Opção A, anel deslocado, `OrbisMark.svelte`.
- Proibido: travessão, emoji como ícone, degradê roxo-azul, cartão bento, selo decorativo, mais de 1 botão primário por seção, sombra em superfície parada.

Arquivos que só mudam com autorização: `nuvem.svelte.ts`, `armazenamento.ts`, `firebaseConfig.ts`, `routes/painel/`, `packages/core`, `motorFluxo.ts`, `governanca.ts`, `lib/consultor/`, `pdf.ts`, `pdfConsultor.ts`.

## 10. Plano

Ordem fechada. Cada etapa só começa quando a anterior passar no critério de pronto. Toda etapa termina com `lint:css`, `lint`, `check`, testes e build em 0 erros.

### Etapa 1. Matriz da Semana (Pessoa x Dia)

Situação: feita no código em 16/12/2026. Falta o uso real confirmar o critério de pronto.

Nova visão dentro de `/semana`. Pessoas nas linhas, Seg a Sex nas colunas (sábado e domingo opcionais).

Modelo `SlotDiario`, campo novo e opcional em `armazenamento.ts`:

| Campo | Valores |
| :--- | :--- |
| `codigo` | código do card |
| `pessoa` | id da pessoa |
| `dia` | data ISO |
| `origem` | `gestao` ou `autoincluido` |
| `estadoDia` | `acao_do_dia`, `feita`, `nao_feita`, `prorrogada`, `cancelada` |
| `janelaHorario` | texto opcional ("até 09:22") |
| `esforcoDiaH` | horas no dia |
| `feitoEm` | timestamp opcional |

Sem `rolloverCount` gravado: os dias sem fazer são calculados pela data do slot contra hoje, para não contar em dobro com dois aparelhos abertos.

Tela:

- Célula com código, título curto e horas alinhadas à direita em `tabular-nums`.
- Travado pela gestão: ícone de cadeado do `Icon.svelte`, 12 px, `aria-label="Travado pela gestão"`. Só supervisão ou dono move ou remove.
- Feita: riscada e cinza, ícone de reabrir diferente do de concluir.
- Dia passado sem marcar: filete âmbar e "2d sem fazer".
- Edição só no item clicado.
- O item do dia aparece no Meu checklist, e o checklist passa a usar a pessoa logada em vez do nome fixo.

Pronto quando: uma semana real montada continua igual ao reabrir, no desktop e no telefone.

Depende de: autorização para tocar em `armazenamento.ts`.

### Etapa 2. Entrada pelo AVANT

Colar a tela semanal do AVANT e a matriz se preencher (pessoa, dia, card, cadeado, horário). Leitor novo em `packages/core/src/leitor/` com teste usando o texto real colado.

Pronto quando: a semana de 14 a 18/12 bater com o painel: 30 itens, 14 feitos, 9 travados, 21 autoincluídos, 3 dias sem fazer.

Depende de: um Ctrl+C e um print da tela semanal do AVANT, e autorização para tocar em `packages/core`.

### Etapa 3. Inteligência do dia

Situação: feita junto com a Etapa 1, menos o efeito dominó pelo mapa de dependências. Feriados ainda não entram na contagem de dias.

- Cabeçalho de cada dia: cards, carga útil e perda por troca de tarefa. Alerta quando alguém passa de 2 cards no dia.
- Faixa superior com 4 números: Planejado, Feito %, Dias sem fazer, total da equipe gestão x autoincluído.
- Um botão primário: Redistribuir excedente. Move só itens não travados de dias acima do teto para dias com folga, nunca deixa ninguém acima de 100% e mostra o motivo de cada movimento.
- Chance de fechar os travados até sexta (Monte Carlo com semente fixa).
- Perda de 12% por tarefa e ritmos de 3 a 7 e 1 a 5 por dia aparecem marcados como estimativa até haver 4 semanas de histórico da matriz; depois, calibrados pelo histórico.
- Gestão x autoincluído só no total da equipe. Nada por pessoa, para não virar ranking.

Pronto quando: cada número abre a fórmula e os dados que o geraram (`AjudaFormula.svelte`).

### Etapa 4. Tablet e DeX

- `@container` na matriz em vez de só `@media`.
- 5 dias com a coluna da pessoa fixa (`position: sticky`) quando o container tem 1024 px ou mais.
- 2 ou 3 dias com `scroll-snap` entre 640 e 1023 px (Tab S10 FE retrato e DeX em janela).
- 1 dia por vez abaixo de 640 px.
- Alvos de 44 px com `pointer: coarse`, 24 px no mínimo com `pointer: fine`, 36 px nas barras densas.

Pronto quando: a matriz funciona sem estouro horizontal no Tab S10 FE em retrato, paisagem e DeX e no telefone.

### Etapa 5. Memorando de trade-off

PDF de 1 página A4 para quando surge urgência fora do plano: o que entra, o que sai, impacto na chance da janela (Monte Carlo e fila preemptiva) e decisão binária (aprovar corte ou adiar urgência). Mais a versão em texto para Teams ou e-mail. Feito no motor vetorial do Dossiê.

Pronto quando: gerado a partir da semana real em até 3 cliques, sem página viúva e com rodapé de autoria.

### Depois, uma de cada vez

| Ordem | Entrega | Pronto quando | Depende de |
| :--- | :--- | :--- | :--- |
| 6 | Faxina: unificar `pdf.ts` e `pdfEspelho.ts` no motor vetorial, migrar `/listas`, `/fluxos`, `/planilhas`, `/calendario`, `/cards` para T3, zerar os 9 avisos do `svelte-check` | Lint cobre o repositório inteiro com 0 erros e 0 avisos; PDF semanal igual ao link vivo | Liberar `pdf.ts` e `routes/painel/` (3 dos 9 avisos) |
| 7 | Log de transições entre fotos gravado por dia, para calibrar Markov e Bayes sem matriz de referência | Markov usa só histórico quando houver 4 semanas ou mais | Autorização em `armazenamento.ts` |
| 8 | Roadmap probabilístico P50, P85, P95 com dotplot de 20 pontos | PDF paisagem e link vivo com os mesmos números | Etapa 6 |
| 9 | Conectores somente leitura: CSV de Jira e Linear, PRs do GitHub, CSV de suporte, .ics de férias | Retrabalho alimentado por PR sem marcação manual | Modelo canônico definido antes |
| 10 | Pacote para cliente sem marca e Relatório de controle de sobrecarga | Gerados em até 3 cliques, agregados por equipe | Revisão jurídica do texto NR-1 e LGPD |
| 11 | SaaS: `tenants/{tenantId}`, custom claims, regras com `.keys().hasOnly`, App Check, PITR, testes cross-tenant no CI, sandbox de demonstração, cobrança por equipe | 100% dos testes de isolamento passam | Mexe em `nuvem.svelte.ts`, `firebaseConfig.ts` e `firestore.rules`; decisão comercial |

### O que fica fora do plano

- Virar sistema de chamados.
- LLM calculando qualquer número.
- Ranking individual de pessoas.
- Cobrança por leitor de link ou PDF.

### Pontos não verificados

Datas e conteúdo da NR-1 (Portaria MTE 1.419/2024, adiamentos, ADPF 1316), bases legais da LGPD e preços de concorrentes vieram do documento estratégico e não foram conferidos. Precisam de revisão jurídica e comercial antes de ir a cliente.

### Decisões pendentes

1. Enviar Ctrl+C e print da tela semanal do AVANT (Etapa 2).
2. Liberar `pdf.ts` e `routes/painel/` quando chegar a Etapa 6.

## 11. Prontidão para SaaS

Retrato de dezembro de 2026, conferido contra o código. Uso interno já funciona; venda para outros times ainda não.

| Dimensão | Hoje | Uso interno | Venda SaaS | O que falta |
| :--- | :--- | :--- | :--- | :--- |
| Motor determinístico | Little, Markov, fila preemptiva, Monte Carlo, Bayes e leitores com testes (431 no total) | Pronto | Parcial | Markov e Bayes calibrados pelo histórico diário em vez da matriz de referência; capacidade e calendário configuráveis por cliente |
| Interface T3 | Dossiê, Kanban, capacidade, Matriz da semana, toast e link vivo no ar | Pronto | Parcial | Faxina de `/listas`, `/fluxos`, `/planilhas`, `/calendario`, `/cards`; `@container` na matriz para DeX (hoje há 1 uso no app); unificar `pdf.ts` e `pdfEspelho.ts` |
| Dados e multi-tenant | Um espaço por conta (`usuarios/{uid}/...`), convites com papéis e cópia em `localStorage` | Pronto | Bloqueador | `tenants/{tenantId}` com custom claims, papéis granulares, App Check, PITR e testes de isolamento entre clientes no CI |
| Integrações | Entrada manual: Ctrl+C, print, CSV, .md, PDF e notas da gestão; saída para o SunFy | Pronto | Gap alto | Adaptadores para Jira, Linear, GitHub e webhooks, mantendo o CSV como entrada sem atrito |
| Segurança e LGPD | Anonimizador local no dossiê de correlação (`lib/correlacao`); links públicos em coleção separada (`publicados/{codigo}`); regras nunca rodaram no emulador | Parcial | Bloqueador | Retenção e exclusão por cliente, RIPD, inventário de dados, termo de transparência, trilha de acesso; anonimizar já na entrada |
| Onboarding e venda | Sem autoatendimento nem dados de demonstração | Não se aplica | Bloqueador | Sandbox com 3 pessoas fictícias (primeiro PDF em menos de 5 minutos), login Google e GitHub, cobrança por equipe com leitores ilimitados |

Controles exigidos antes do primeiro cliente externo (Fase 3, item 11 do plano):

1. `tenantId` e papel só em custom claims definidas no servidor; as regras conferem `request.auth.token.tenantId` e nunca confiam no corpo da requisição.
2. Regras com tipos, faixas, lista fechada de campos (`.keys().hasOnly`) e campos imutáveis (`createdAt`, `tenantId`, `ownerId`).
3. Coleções privadas em `tenants/{tenantId}` e espelho público sanitizado em `publicados/{codigo}`, com expiração e revogação.
4. App Check em modo Enforce, PITR de 7 dias, backup automático e logs de acesso a dados.
5. Testes no CI que tentam ler, exportar e alterar dados do cliente B logado como cliente A, e precisam ser negados.
6. Segredos de integração por cliente no Secret Manager, nunca em `.env` compartilhado nem no navegador; Admin SDK só em função com permissão mínima.

O que o documento estratégico afirma sobre NR-1 (Portaria MTE 1.419/2024, vigência em 26/05/2026, ADPF 1316), bases legais da LGPD, taxas de conversão e preços de concorrentes não foi verificado. Precisa de revisão jurídica e comercial antes de ir para material de venda.
