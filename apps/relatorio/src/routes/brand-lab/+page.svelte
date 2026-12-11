<script lang="ts">
  import Simbolos from '#lib/brand-lab/Simbolos.svelte';
  import Territorio from '#lib/brand-lab/Territorio.svelte';
  import type { Modo } from '#lib/brand-lab/paleta.ts';

  let modo = $state<Modo>('claro');
  const opcoes = [
    { id: 'a', nome: 'A, anel deslocado', texto: 'O anel lê como a letra O. O quadrante superior direito sai do eixo: é o desvio.' },
    { id: 'b', nome: 'B, arco e meridiano', texto: 'Três quartos de arco são a semana. O traço verde no vão é o desvio. O quadrado é o núcleo.' },
    { id: 'c', nome: 'C, selo de carta', texto: 'A moldura de 4 px é o selo. O meridiano verde corta o arco e toca a borda.' },
  ] as const;
</script>

<svelte:head>
  <title>Brand lab · OrbisOS</title>
</svelte:head>

<div class="laboratorio" data-modo={modo}>
  <header class="portao">
    <div>
      <p>Brand lab, fase 3, território T3</p>
      <h1>Cartografia de radar e três símbolos</h1>
    </div>
    <div class="modos" role="group" aria-label="Modo de cor">
      <button type="button" aria-pressed={modo === 'claro'} onclick={() => (modo = 'claro')}>Claro</button>
      <button type="button" aria-pressed={modo === 'escuro'} onclick={() => (modo = 'escuro')}>Escuro</button>
    </div>
  </header>

  <Territorio {modo} />

  <section class="escolha" aria-label="Candidatos de símbolo">
    {#each opcoes as opcao (opcao.id)}
      <article>
        <h2>{opcao.nome}</h2>
        <p>{opcao.texto}</p>
        <div class="abas" aria-label="Aba do navegador a 16 pixels">
          <div class="aba clara"><Simbolos opcao={opcao.id} tamanho={16} /><span>OrbisOS</span></div>
          <div class="aba escura"><Simbolos opcao={opcao.id} tamanho={16} /><span>OrbisOS</span></div>
        </div>
        <div class="usos">
          <figure><Simbolos opcao={opcao.id} tamanho={20} /><figcaption>Cabeçalho 20</figcaption></figure>
          <figure><Simbolos opcao={opcao.id} tamanho={24} /><figcaption>Grade 24</figcaption></figure>
          <figure><Simbolos opcao={opcao.id} tamanho={48} /><figcaption>Capa 48</figcaption></figure>
        </div>
      </article>
    {/each}
  </section>
</div>

<style>
  .laboratorio
  {
    --cor-desvio: var(--color-ok);
    min-height: 100vh;
    background: var(--color-surface);
    color: var(--color-ink);
    font-family: var(--font-ui);
  }
  .laboratorio[data-modo='escuro'] { --cor-desvio: var(--color-ok); }
  .portao
  {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    gap: 16px;
    align-items: end;
    max-width: 980px;
    margin: 0 auto;
    padding: 28px 24px 8px;
  }
  .portao p { margin: 0 0 4px; font-size: var(--font-size-sm); letter-spacing: 0.04em; text-transform: uppercase; }
  .portao h1
  {
    margin: 0;
    font-family: var(--font-display);
    font-size: var(--font-size-lg);
    font-weight: 600;
    letter-spacing: -0.03em;
  }
  .modos { display: flex; }
  .modos button
  {
    height: 36px;
    padding: 0 14px;
    border: 1px solid currentColor;
    border-radius: var(--radius-control);
    background: transparent;
    color: inherit;
    font: inherit;
    font-size: var(--font-size-label);
  }
  .modos button + button { margin-left: 8px; }
  .modos button[aria-pressed='true'] { background: var(--color-canvas); color: var(--color-ink); }
  .escolha
  {
    display: grid;
    gap: 20px;
    max-width: 980px;
    margin: 0 auto;
    padding: 8px 24px 48px;
  }
  .escolha article
  {
    display: grid;
    gap: 12px;
    padding: 20px;
    border-radius: var(--radius-panel);
    background: var(--color-surface);
  }
  .escolha h2 { margin: 0; font-family: var(--font-display); font-size: var(--font-size-lg); font-weight: 600; }
  .escolha p { margin: 0; }
  .abas { display: flex; gap: 12px; flex-wrap: wrap; }
  .aba
  {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 160px;
    height: 32px;
    padding: 0 10px;
    border-radius: var(--radius-panel) var(--radius-panel) 0 0;
    font-size: var(--font-size-ui);
  }
  .aba.clara { background: var(--color-surface); color: var(--color-ink); }
  .aba.escura { background: var(--color-canvas); color: var(--color-ink); }
  .usos { display: flex; gap: 28px; align-items: end; }
  figure { margin: 0; display: grid; gap: 6px; justify-items: center; }
  figcaption { font-family: var(--font-mono); font-size: var(--font-size-2xs); }
</style>
