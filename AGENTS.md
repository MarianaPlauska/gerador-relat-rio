# OrbisOS — contrato de engenharia

Território oficial: T3, Cartografia de Radar. Estratégia em `docs/BRAND.md`. Tokens em `apps/relatorio/design/tokens.tokens.json` e `apps/relatorio/src/lib/styles/tokens.css`. O `DESIGN.md` antigo está revogado.

## Stack

Svelte 5 (runes e snippets), SvelteKit, TypeScript, CSS nativo com `@layer` e OKLCH. Proibido React, Tailwind e shadcn/ui. App em `apps/relatorio`. Comandos com `npm.cmd` e `-w @supervisao/relatorio`. Não há pnpm.

## Comandos

```text
npm.cmd run dev
npm.cmd run lint:css -w @supervisao/relatorio
npm.cmd run lint -w @supervisao/relatorio
npm.cmd run check -w @supervisao/relatorio
```

`lint:css` cobre `src/lib/styles` e `src/lib/ui`. `lint` cobre `src/lib/ui`, `src/lib/brand-lab` e `src/routes/brand-lab`. As 24 rotas legadas ficam de fora até a Fase 5, para o lint nascer verde e passar a barrar regressão no kit novo.

## Tokens

Três camadas: primitive (`--prim-*`), semantic e component. Fora de `tokens.css` é proibido cor literal, `font-family`, `font-size`, `border-radius`, `z-index` e `box-shadow` sem `var(--...)`, e é proibido `var(--prim-*)`.

Raios: 4 px em controle, input, badge e linha; 6 px no máximo em painel externo; 0 em divisória e barra acoplada.

Fontes: Schibsted Grotesk, Source Sans 3, Martian Mono. Proibido Inter, Roboto e Space Grotesk.

## Domínio intocável

`nuvem.svelte.ts`, `armazenamento.ts`, `firebaseConfig.ts`, `routes/painel/`, `packages/core`, `motorFluxo.ts`, `governanca.ts`, `lib/consultor/`, `pdf.ts`, `pdfConsultor.ts`.

## Banimento visual

Cosplay de terminal, emoji no lugar de ícone, degradê roxo-azul, cartão bento, login 50/50, fundo preto absoluto, texto branco puro em leitura longa no escuro, sombra em superfície parada, vidro decorativo. Símbolo oficial: Opção A, anel deslocado, em `OrbisMark.svelte`. B, C e as marcas antigas estão descartadas.

## Pesquisa antes de desenhar

Antes de criar uma tela ou mudar o caminho de uma existente, pesquisar na web fontes atuais sobre três pontos: UI/UX, organização de sistemas de gestão e orientação ao usuário final. Preferir a fonte original (Nielsen Norman Group, guias oficiais, documentação do produto) a listas de blog.

- Registrar em `docs/REFERENCIAS.md` a fonte, o que foi adotado e onde.
- Citar o link ao entregar a mudança.
- O visual aprovado continua. A pesquisa serve para deixar o sistema mais claro, não para trocar o layout.
- Toda tela precisa ser entendida por quem abre pela primeira vez: dizer para que serve, mostrar o próximo passo e deixar o detalhe técnico recolhido.
- Conta estatística fica por trás. Na tela aparece a decisão, em português comum, com a conta disponível para quem quiser conferir.

## Fase

A Fase 4 (`src/lib/ui`, `OrbisMark.svelte`, `/ui-kit`) só começa depois da escolha do símbolo e da aprovação do Gate 3.
