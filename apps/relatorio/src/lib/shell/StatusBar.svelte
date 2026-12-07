<script lang="ts">
  import EstadoNuvem from '#lib/EstadoNuvem.svelte';
  import { dataCurta } from '#lib/semana.ts';

  let {
    projeto,
    semana,
  }: {
    projeto: string;
    semana: string;
  } = $props();
</script>

<footer class="status">
  <p class="contexto">OrbisOS · {projeto} · Semana {dataCurta(semana)}</p>
  <p class="frase">o que orbita a sua gestão</p>
  <div class="direita">
    <a href="https://github.com/MarianaPlauska/gerador-relat-rio" target="_blank" rel="noreferrer">GitHub</a>
    <a href="https://www.linkedin.com/in/mariana-costa-coutinho-715331249/" target="_blank" rel="noreferrer">LinkedIn</a>
    <EstadoNuvem />
  </div>
</footer>

<style>
  .status
  {
    position: fixed;
    z-index: var(--z-status);
    right: 0;
    bottom: 0;
    left: 0;
    height: var(--status-altura);
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
    align-items: center;
    gap: var(--space-16);
    padding: 0 var(--space-16);
    border-top: 1px solid var(--border);
    border-radius: var(--radius-none);
    background: var(--bg-elevated);
    color: var(--color-muted);
    font-family: var(--font-ui);
    font-size: var(--font-size-xs);
  }
  .contexto,
  .frase,
  .direita
  {
    min-width: 0;
    margin: 0;
  }
  .contexto
  {
    overflow: hidden;
    font-variant-numeric: tabular-nums;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .frase
  {
    color: var(--color-ink);
    font-family: var(--font-display);
    font-size: var(--font-size-sm);
    white-space: nowrap;
  }
  .direita
  {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: var(--space-12);
    white-space: nowrap;
  }
  a
  {
    color: var(--color-muted);
    font-size: var(--font-size-xs);
    text-decoration: none;
  }
  a:hover
  {
    color: var(--color-ink);
  }
  a:focus-visible
  {
    outline: 2px solid var(--color-accent);
    outline-offset: 2px;
  }
  @media (width < 768px)
  {
    .status
    {
      gap: var(--space-8);
      padding: 0 var(--space-12);
    }
    .frase
    {
      display: none;
    }
  }
</style>
