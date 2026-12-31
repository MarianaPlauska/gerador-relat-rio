<script lang="ts">
  import { untrack } from 'svelte';

  let {
    rotulo,
    ajuda = '',
    placeholder = '',
    linhas = 8,
    texto,
    aoAnotar,
  }: {
    rotulo: string;
    ajuda?: string;
    placeholder?: string;
    linhas?: number;
    texto: string;
    aoAnotar: (texto: string) => void;
  } = $props();

  const uid = $props.id();

  let rascunho = $state(untrack(() => texto));
  let espera: ReturnType<typeof setTimeout> | undefined;

  function salvar(): void
  {
    clearTimeout(espera);
    if (rascunho.trim() !== texto) aoAnotar(rascunho);
  }

  function digitou(): void
  {
    clearTimeout(espera);
    espera = setTimeout(salvar, 600);
  }

  $effect(() => () => untrack(salvar));
</script>

<div class="nota">
  <label for={uid}>{rotulo}</label>
  {#if ajuda}<p>{ajuda}</p>{/if}
  <textarea id={uid} rows={linhas} {placeholder} bind:value={rascunho} oninput={digitou} onblur={salvar}></textarea>
</div>

<style>
  .nota
  {
    display: grid;
    gap: var(--space-4);
    min-width: 0;
  }

  label
  {
    margin: 0;
    color: var(--color-ink);
    font-weight: 600;
  }

  textarea
  {
    box-sizing: border-box;
    width: 100%;
    resize: vertical;
    line-height: 1.5;
  }

  p
  {
    margin: 0;
    color: var(--color-muted);
    font-size: var(--font-size-label);
  }
</style>
