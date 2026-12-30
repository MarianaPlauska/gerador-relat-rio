<script lang="ts">
  import { untrack } from 'svelte';

  let { texto, aoAnotar }: { texto: string; aoAnotar: (texto: string) => void } = $props();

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

<label>Combinados da reunião
  <textarea rows="12" placeholder="Um combinado por linha" bind:value={rascunho} oninput={digitou} onblur={salvar}></textarea>
</label>
<p>Salva sozinho e entra no PDF logo depois do plano de ação. Vazio, a seção não aparece.</p>

<style>
  label
  {
    display: grid;
    gap: var(--space-4);
  }

  textarea
  {
    box-sizing: border-box;
    width: 100%;
    resize: vertical;
  }

  p
  {
    margin: var(--space-8) 0 0;
    color: var(--color-muted);
    font-size: var(--font-size-label);
  }
</style>
