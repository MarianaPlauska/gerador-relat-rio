# Auditoria forense de UI — OrbisOS

Fase 0 do protocolo de rebranding. Este arquivo só descreve o que está no repositório em 6 de dezembro de 2026. Não escolhe paleta, não propõe layout novo e não autoriza edição de tela.

Gate 0: parar aqui e esperar aprovação explícita antes da Fase 1 (`docs/BRAND.md`).

## Escopo e método

App em `apps/relatorio`. Monorepo npm (não pnpm). Leitura estática de rotas, CSS, kit `src/lib/ui` e do contrato em `DESIGN.md`. Nenhuma tela foi alterada nesta fase. Contagens de `#hex` vêm de busca nos `.svelte` e `.css` de `apps/relatorio/src`. Não houve captura Playwright nesta fase: o repositório não tem suíte visual.

Comandos reais deste repositório:

- Subir o app: `npm.cmd run dev` na raiz. No PowerShell, `npm` sem `.cmd` falha porque a execução de scripts está desligada (`npm.ps1`).
- Checagem de tipos: `npm run check -w @supervisao/relatorio`.
- O protocolo cita `pnpm run lint:css`. Este repositório não tem pnpm nem script `lint:css`.

## Mapa do que pinta a interface

CSS global, nesta ordem de import em `apps/relatorio/src/app.css`:

1. `open-props/sizes`, `borders`, `shadows`, `easings`
2. `apps/relatorio/src/lib/ui/tokens.css`
3. `apps/relatorio/src/lib/ui/primitives.css`
4. Aliases antigos no próprio `app.css` (`--fundo`, `--marca`, `--fonte-maquina`, etc.)

Outros CSS: `apps/relatorio/src/lib/calendario/cores.css` (classes de calendário em cima dos aliases). Não há `@layer` em nenhum `.css`, `.html` ou `.svelte`.

`apps/relatorio/src/app.html` define o tema no `<head>` lendo `orbisos-tema` e, em seguida, injeta `%sveltekit.head%`. O `<body>` usa `style="display: contents"` no wrapper do `%sveltekit.body%`. Não há declaração de camadas acima do head do SvelteKit.

A configuração do SvelteKit está em `apps/relatorio/vite.config.ts` (`@sveltejs/kit/vite` e `adapter-static`). Não há `svelte.config.js` separado no app.

### Rotas (`+page.svelte`)

Vinte e quatro rotas:

| Rota | Papel |
| --- | --- |
| `/` | Visão executiva (início) |
| `/entrar` | Entrada |
| `/comecar` | Primeiro uso |
| `/painel` | Diário, CSV e prints |
| `/semana` | Ritual da semana |
| `/ritual` | Ritual (rota própria, além de `/semana`) |
| `/consultor` | Consultor / auditoria |
| `/relatorio` | Relatório na tela |
| `/ler` | Relatório recebido por link |
| `/mes` | Visão do mês |
| `/calendario` | Calendário |
| `/cards` | Cards |
| `/perfil` | Conta, identificação, backup |
| `/brand` | Página de marca já existente (um território, não três stylescapes) |
| `/sobre` | Sobre |
| `/roadmap` | Roadmap |
| `/listas` | Listas |
| `/fluxos` | Fluxogramas |
| `/atas` | Atas |
| `/planilhas` | Planilhas |
| `/priorizacao` | Priorização |
| `/modelos` | Modelos de relatório |
| `/vivos` | Relatórios vivos |
| `/retornos` | Retornos de links |

O shell logado está em `apps/relatorio/src/routes/+layout.svelte`: `AppHeader` no topo e `StatusBar` fixa embaixo. Não há sidebar persistente de 240 px / 60 px. `--status-altura` em `tokens.css` vale 44 px. O `DESIGN.md` pede 28–32 px. `--header-altura` vale 48 px.

### Kit exportado

`apps/relatorio/src/lib/ui/index.ts` exporta só: Badge, Button, Drawer, Field, IconButton, InputGroup, MetricCard, ProgressBar, Surface, Tabs.

`Button.svelte` já usa runes, `Snippet` e `data-variant`. A variação visual não está fechada com `Omit` de `style` e `class`, e não usa `$props.id()`.

Treze arquivos importam `#lib/ui`. A maior parte das rotas desenha HTML e `<style>` locais. Não existem, no índice, `DataTable`, `ExpandableRow`, `Icon` de traço único, `OrbisMark`, `StatusLozenge`, `MetricBar`, `EmptyState` nem `SegmentedControl`.

Símbolos fora do índice: `apps/relatorio/src/lib/brand/SimboloOrbis.svelte` (variantes trajetória, eclipse, retículo) e `apps/relatorio/src/lib/OrbitaIcone.svelte`.

## Focos de deriva

### Cor literal

`tokens.css` é a única fonte pretendida e guarda a paleta em hexadecimal, não em OKLCH e não no formato DTCG. Valores vigentes no escuro: canvas `#0b1017`, marca `#28c794`, texto `#edf2f7`. No claro: canvas `#f4f7fa`, painel `#ffffff`, marca `#0f7a5a`, texto `#0f172a`. Há aliases duplicados (`--acao` aponta para `--marca`; `app.css` repete a mesma ideia em `--verde`, `--azul`, `--fundo`).

Fora de `tokens.css`, a busca por `#` seguido de 3 a 8 dígitos hex encontra ocorrências em mais de 70 arquivos `.svelte`. A soma dessas ocorrências passa de 350. Os maiores acúmulos:

| Arquivo | Ocorrências |
| --- | --- |
| `routes/brand/+page.svelte` | 59 |
| `lib/EditorFluxo.svelte` | 24 |
| `routes/listas/+page.svelte` | 24 |
| `routes/atas/+page.svelte` | 14 |
| `routes/ler/+page.svelte` | 13 |
| `routes/relatorio/+page.svelte` | 12 |
| `lib/ListaDeBlocos.svelte` | 9 |
| `lib/NoDoFluxo.svelte` | 8 |
| `lib/painel/CapturaItem.svelte` | 8 |

`tokens.css` soma cerca de 40 literais, o que é esperado enquanto a paleta morar ali. `app.css` tem pelo menos um literal além dos aliases. `calendario/cores.css` consome variáveis, não hex.

Não há `border-radius` de 16 px a 24 px nos `.svelte` pesquisados. O raio operacional em token é 4–6 px (`--raio-pequeno` 4 px, `--raio-controle` 5 px, `--raio` 6 px). `--sombra-flutuante` existe no token (`0 18px 48px`).

### Estilo inline

Dois atributos `style=` em `.svelte`:

- `routes/entrar/+page.svelte`: variável CSS `--giro` no SVG da órbita.
- `lib/NoDoFluxo.svelte`: posição de um `Handle` do editor de fluxo (`top: 22%`).

`SimboloOrbis.svelte` usa a diretiva `style:--traco`, que não é um atributo `style="..."`. A deriva de cor está nos blocos `<style>`, não em atributos inline.

### Tipografia

`--fonte-display` é `"Space Grotesk"`. O layout importa `@fontsource/space-grotesk` nos pesos 500 e 600. A rota `/brand` importa a mesma fonte de novo e fixa `font-family: "Space Grotesk"` em vários seletores. UI e dados usam IBM Plex Sans e IBM Plex Mono, também importados no layout.

O `DESIGN.md` vigente autoriza Space Grotesk como voz de display. O protocolo Revolution cola no chat bane Space Grotesk. Os dois contratos estão ativos ao mesmo tempo. Esta auditoria não escolhe qual vale.

### Cascata e componentes duplicados

Não há `@layer reset, tokens, base, primitives, patterns, overrides`. Open Props entra antes dos tokens locais e traz sombras, raios e easings próprios. `primitives.css` estiliza `.ui-button` e controles globais. Cada rota grande repete cartão, tabela e botão no próprio `<style>`.

`/brand` não é `/brand-lab`. É uma página de um sistema só (esmeralda, Space Grotesk, símbolo já desenhado). Não há três territórios lado a lado nem alternância Mild / Medium / Spicy.

### Shell contra o DESIGN.md vigente

O `DESIGN.md` descreve quatro regiões: sidebar recolhível, cabeçalho de 48–52 px, área densa e barra de status de 28–32 px. Na tela logada há cabeçalho superior (`AppHeader`) e barra de 44 px com a frase "o que orbita a sua gestão", links de GitHub e LinkedIn, e o estado da nuvem. Não há rail de 60 px nem atalho `Ctrl+B` de sidebar. `<aside>` aparece dentro de páginas (relatório, modelos, mês, fluxo, entrada), não como navegação global.

### Blindagem que não existe

Não há `stylelint.config.mjs`, `eslint.config.js`, `AGENTS.md` nem `CLAUDE.md` na raiz. Não há suíte Playwright de screenshot nem axe-core no app. `svelte-check` (`npm run check -w @supervisao/relatorio`) termina com 0 erros. Os avisos atuais são anteriores a esta auditoria (CSS órfão no layout, cliques sem teclado, estado capturado uma vez no perfil). Nada disso impede um agente de gravar `#hex` ou `style=` numa rota.

### O que não é deriva de marca

Caracteres como `>` em `.svelte` são sintaxe (`{#each}`, tags). A busca por `✨`, `▸` e `□` no app só marca a página `/brand`, e mesmo assim o achado precisa ser lido no contexto do arquivo antes de tratar como ícone improvisado. Não usar essa busca sozinha como lista de banimento.

## O que o rebranding não pode reescrever

Estas peças são regra de negócio. Fases seguintes de UI não as substituem:

- Nuvem e conta: `apps/relatorio/src/lib/nuvem.svelte.ts`, `armazenamento.ts`, `firebaseConfig.ts`
- Leitura de CSV, prints e diário: `apps/relatorio/src/routes/painel/`, `packages/core` leitor
- Motor da semana: `apps/relatorio/src/lib/fluxo/motorFluxo.ts`, `governanca.ts`
- Auditoria AVANT × Git: `apps/relatorio/src/lib/consultor/`
- PDF: `apps/relatorio/src/lib/pdf.ts` e `pdfConsultor.ts`

## Dois contratos, uma interface

| Tema | `DESIGN.md` vigente | Protocolo Revolution colado no chat |
| --- | --- | --- |
| Regime | Evoluir dentro do mundo atual | Revolution: mundo novo, um território só depois do Gate 2 |
| Display | Space Grotesk autorizado | Space Grotesk banido |
| Cor | Esmeralda + azul orbital, hex no token | Três territórios OKLCH; escolha humana única |
| Ordem | Skill pode refinar a tela dentro do contrato | Proibido código de tela antes dos Gates 0 a 4 |
| Shell | Sidebar 240/60 pedida e ainda não construída | A mesma sidebar só na subfase 5.1 |

Enquanto o Gate 0 não for aprovado, o arquivo que manda na implementação continua sendo o `DESIGN.md`. Este relatório não o substitui e não antecipa `docs/BRAND.md`.

## Gate 0

A auditoria está registrada. Nenhuma cor nova, stylescape, token DTCG, stylelint ou reconstrução de rota entra sem aprovação explícita desta fase.
