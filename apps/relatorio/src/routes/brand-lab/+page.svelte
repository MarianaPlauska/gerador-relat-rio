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
    --cor-desvio: oklch(0.460 0.095 152);
    min-height: 100vh;
    background: oklch(0.925 0.010 210);
    color: oklch(0.200 0.018 220);
    font-family: "Source Sans 3", sans-serif;
  }
  .laboratorio[data-modo='escuro'] { --cor-desvio: oklch(0.760 0.125 150); }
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
  .portao p { margin: 0 0 4px; font-size: 0.75rem; letter-spacing: 0.04em; text-transform: uppercase; }
  .portao h1
  {
    margin: 0;
    font-family: "Schibsted Grotesk", "Source Sans 3", sans-serif;
    font-size: 1.5rem;
    font-weight: 600;
    letter-spacing: -0.03em;
  }
  .modos { display: flex; }
  .modos button
  {
    height: 36px;
    padding: 0 14px;
    border: 1px solid currentColor;
    border-radius: 4px;
    background: transparent;
    color: inherit;
    font: inherit;
    font-size: 0.9rem;
  }
  .modos button + button { margin-left: 8px; }
  .modos button[aria-pressed='true'] { background: oklch(0.200 0.018 220); color: oklch(0.960 0.006 210); }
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
    border-radius: 6px;
    background: oklch(0.995 0.002 210);
  }
  .escolha h2 { margin: 0; font-family: "Schibsted Grotesk", sans-serif; font-size: 1.2rem; font-weight: 600; }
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
    border-radius: 6px 6px 0 0;
    font-size: 0.78rem;
  }
  .aba.clara { background: oklch(0.940 0.004 210); color: oklch(0.250 0.015 220); }
  .aba.escura { background: oklch(0.280 0.012 230); color: oklch(0.920 0.008 180); }
  .usos { display: flex; gap: 28px; align-items: end; }
  figure { margin: 0; display: grid; gap: 6px; justify-items: center; }
  figcaption { font-family: "Martian Mono", ui-monospace, monospace; font-size: 0.62rem; }
</style>
