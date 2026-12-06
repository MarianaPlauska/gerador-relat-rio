# Estratégia de marca — OrbisOS

Fase 1 do protocolo Revolution. Este arquivo é o contrato de posicionamento. O Gate 2 escolheu o território T3, Cartografia de Radar, e descartou T1 e T2. Os valores estão em `apps/relatorio/design/tokens.tokens.json`. O `DESIGN.md` antigo está revogado. O símbolo do laboratório que parecia um peixe está rejeitado; a escolha entre os candidatos A, B e C espera o Gate 3.

Gate 1: parar aqui e esperar aprovação explícita antes da Fase 2 (`/brand-lab`).

## Decisões herdadas do Gate 0

Quatro decisões fecham os conflitos da auditoria em `docs/AUDIT_UI.md`.

1. Hierarquia. O Protocolo Revolution é o único contrato soberano. O `DESIGN.md` antigo está revogado, inclusive Space Grotesk e a paleta que ele descreve. Não serve de referência estética. Será substituído depois do Gate 2 e do Gate 3.
2. Monorepo. O app é `apps/relatorio`. Comandos usam `npm.cmd` e o workspace `@supervisao/relatorio`. Não há pnpm. Scripts futuros de `lint:css`, `lint` e o `AGENTS.md` seguem essa forma.
3. Domínio intocável. Permanecem fora do rebranding: `nuvem.svelte.ts`, `armazenamento.ts`, `firebaseConfig.ts`, `routes/painel/`, `packages/core`, `motorFluxo.ts`, `governanca.ts`, `lib/consultor/`, `pdf.ts` e `pdfConsultor.ts`.
4. Dívida adiada. A retirada do Open Props, dos aliases antigos de `app.css` e dos literais de cor soltos entra na Fase 3 ou na Fase 5. A relação entre as rotas `/semana` e `/ritual` também fica para depois. Nada disso se resolve neste arquivo.

## 1. Onlyness

O OrbisOS é o único sistema operacional de supervisão de engenharia que reúne, no mesmo instrumento, a leitura do fluxo aparente, a auditoria técnica do que chegou a produção, a telemetria semanal de capacidade e a calibragem humana — para quem supervisiona um time de desenvolvimento e precisa decidir antes que o trabalho saia da trajetória, num momento em que o quadro de tarefas é tratado como se fosse a entrega.

As quatro camadas, como o produto já as calcula:

- Fluxo aparente. O painel do gestor entra por colagem, print ou CSV de demandas. O OrbisOS lê totais, cards, etapas e ondas. Não recalcula o número que o painel já mostrou. No projeto KITU, o tipo separa suporte e sistema.
- Realidade técnica. O consultor cruza essa leitura (AVANT) com o markdown do Git: pull requests mergeados, merges diretos, retrabalho próprio e cruzado, descrição ausente, revisão humana ausente, branch genérica e assunto misturado. A qualidade que o painel sugere pode divergir da qualidade que o repositório sustenta.
- Telemetria semanal. O motor mede prazo por tipo no percentil 50 e no percentil 85, reserva uma faixa da semana para suporte e urgência, limita o trabalho em curso por pessoa e aponta o que vence na janela de 48 horas. O fechamento de sexta compara o extrato congelado na segunda com o que de fato saiu. O desvio repetido tem causa: suporte crítico, escopo subestimado, bloqueio externo ou trabalho em curso alto demais.
- Calibragem humana. A supervisão confirma o porquê, as etapas e o motivo do atraso, assume o prazo, fatia o que não cabe, renegocia no meio da semana e congela o extrato. A meta de prazo do mês é um acordo com a gestão, não um gráfico decorativo. O PDF de diretoria só leva número já auditado.

Jira, Linear, Notion e o kanban comum organizam o card. O card declara o estado. O OrbisOS mede a distância entre essa declaração e a semana que se fechou. A unidade de valor não é mover uma demanda de coluna. É expor posição, período, desvio, cauda longa e a coerência entre o estimado e o realizado.

A frase que a barra já usa cabe nesta tese: o que orbita a sua gestão. Órbita aqui é o ciclo de segunda a sexta em volta de um compromisso congelado, não um planeta ilustrado.

## 2. Mapa competitivo e anti-clichês

O mercado de ferramenta de time convergiu para o mesmo gesto: um quadro, um cartão, um estado autodeclarado. A diferença entre produtos virou cor de acento e raio de canto. Ferramentas de IA repetem o mesmo segundo gesto: bloco central, três cartões iguais, degradê, fonte de interface genérica e um símbolo que poderia servir a qualquer outro software.

| Concorrente de hábito | O que ele trata como verdade | Onde o OrbisOS se separa |
| --- | --- | --- |
| Jira e kanbans de coluna | O card muda de coluna e o trabalho "andou" | A coluna não entra no instrumento. A fonte é o painel lido, o CSV e a foto do dia |
| Linear e issue trackers de engenharia | O issue é a unidade, e a marca é o acento em quase todo controle | O código `DEV-*` é um identificador de auditoria, não um cartão de produto. A cor de marca não pinta a bancada inteira |
| Notion e bases documentais | A página flexível e o bloco amigável | O relatório de diretoria é editorial e fechado. A bancada diária não é um documento em branco |
| Templates de IA para SaaS | Três benefícios, herói central, degradê roxo-azul, cartão bento | A promessa é uma distância mensurável, não uma lista de vantagens |

O que o OrbisOS nunca fará visualmente:

- Cosplay de terminal: chuva de caracteres, prefixo de prompt, cursor piscando, fonte pixelada.
- Ornamento de IA: estrela decorativa, emoji no lugar de ícone, brilho em título.
- Degradê roxo-azul, cartões bento uniformes e fileiras de três ou quatro caixas com o mesmo peso.
- Login partido ao meio como landing de marketing, com benefícios repetidos ao lado do formulário.
- Fundo preto absoluto e texto branco puro em leitura longa no modo escuro.
- Inter, Roboto e Space Grotesk. A revogação do `DESIGN.md` inclui esta última.
- Sombra em superfície parada, vidro fosco decorativo e raio largo em área de operação.
- Caractere Unicode no lugar de ícone desenhado.
- Quadro de colunas como metáfora da marca. O painel do gestor é entrada de dados, não a forma do produto.

A cor, quando a Fase 2 a definir, será sinal: estado, desvio, ação única. Não será o fundo da personalidade.

## 3. Arquitetura verbal e modos

A personalidade é uma só: precisão sem teatro. Honesta sobre o desvio, rigorosa com número, silenciosa na bancada, editorial quando fala com a diretoria. O volume muda conforme o modo. O vocabulário não muda.

Palavras do domínio, em qualquer modo: demanda, foto, extrato, percentil, buffer, trabalho em curso, renegociação, fechamento, desvio, retrabalho, qualidade aparente. Evitar "elevar", "desbloquear o potencial", "missão" como marketing e qualquer verbo que prometa organizar tarefas.

Dois modos.

**Marca, expressiva.** Cabe na tela de entrada, na capa e na abertura do relatório para a diretoria, e no símbolo. Aqui a geometria do Orbis pode ocupar espaço, o nome pode ser dito por extenso e a frase de órbita pode aparecer uma vez. O texto ainda é curto. A entrada identifica quem opera o instrumento. Não vende o instrumento com uma lista de benefícios.

**Produto, silencioso.** Cabe nas tabelas de `DEV-*`, na captura de CSV e de print, no ritual semanal (planejar, radar de 48 horas, fechar) e na auditoria AVANT × Git. Hierarquia por densidade, alinhamento e número tabular. Um único convite de ação por trecho. Sem sobretítulo decorativo. Sem repetir o símbolo a cada bloco. O desvio aparece como fato (prazo assumido contra o percentil, estimado contra realizado, qualidade aparente contra retrabalho no Git), não como ilustração.

A modulação é o teste de reconhecimento sem logotipo: na bancada, a pessoa reconhece o produto pela tabela, pelo mono dos códigos e pela ausência de cartão decorativo. Na capa, reconhece pela geometria e pela voz. Se os dois modos precisarem do símbolo grande para parecerem o mesmo produto, a marca falhou.

## 4. Conceito simbólico de Orbis

O símbolo tem quatro partes e nenhuma delas é um planeta.

- Núcleo. O compromisso da semana: o extrato que a supervisão congelou. Marca pequena, cheia, estável. Não é um átomo, não brilha e não tem elétrons.
- Órbita. Um arco só, aberto, com começo e fim. O arco é o período de segunda a sexta. Círculo fechado vira selo genérico. Elipse inclinada vira sistema solar.
- Período. O arco mostra que o tempo tem medida. A posição sobre o arco é a posição na semana, não um satélite solto.
- Desvio. Um segundo traço, mais curto, que sai do arco. É a distância entre o que o painel afirma e o que a sexta, ou o Git, confirma. O desvio é o motivo do produto existir. Não é uma lua, um ponto decorativo nem um alvo de mira.

O conjunto deve permanecer legível quando pequeno, ao lado de um código `DEV-*`, e quando grande, na capa. Um traço constante. Uma geometria. Três desenhos concorrentes deixam de existir.

### O que se descarta dos símbolos atuais

`SimboloOrbis.svelte` guarda três variantes. Nenhuma vira a marca final.

- `eclipse` se descarta por inteiro. A elipse inclinada com eixo e um ponto na borda lê como planeta e como átomo. É o clichê que a tese rejeita.
- `reticulo` se descarta como marca principal. O círculo partido em cruz com marcas de mira repete o alvo de rádio e de luneta. `OrbitaIcone.svelte` fixa essa variante no tamanho de interface. O ícone de produto não herda o retículo.
- `trajetoria` é a parente mais próxima e ainda assim não se preserva. Os quatro arcos quebrados, o núcleo circular e o ponto satélite na ponta ainda desenham um corpo em órbita decorativa. A peça que interessa na ideia, e só na ideia, é o arco interrompido mais a saída do percurso. O satélite, os arcos espelhados e o núcleo "fora do óbvio" saem.

Também sai a regra atual de traço que engrossa quando o desenho encolhe. O símbolo futuro não depende de três nomes de variante nem de um invólucro que escolhe o retículo.

A Fase 2 desenha essa geometria três vezes, uma em cada território, com símbolo próprio em cada um. Este arquivo não escolhe o território e não desenha a tela.

## Gate 1

A estratégia está registrada. Nenhum hexadecimal, token CSS, layout ou arquivo de interface entra sem aprovação explícita desta fase.
