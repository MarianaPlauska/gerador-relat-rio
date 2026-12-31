<script lang="ts">
  import { untrack } from 'svelte';
  import { Button } from '#lib/ui/index.ts';
  import type { ItemDossie, MudancasItemDossie } from './typesDossie.ts';

  let { item, aoMudar }: { item: ItemDossie; aoMudar: (codigo: string, mudancas: MudancasItemDossie) => void } = $props();

  const uid = $props.id();
  let titulo = $state(untrack(() => item.titulo));
  let textoPdf = $state(untrack(() => item.textoPdf ?? ''));
  let espera: ReturnType<typeof setTimeout> | undefined;

  function salvar(): void
  {
    clearTimeout(espera);
    const mudancas: MudancasItemDossie = {
      ...(titulo.trim() && titulo.trim() !== item.titulo ? { titulo: titulo.trim() } : {}),
      ...(textoPdf.trim() !== (item.textoPdf ?? '') ? { textoPdf: textoPdf.trim() } : {}),
    };
    if (Object.keys(mudancas).length) aoMudar(item.codigo, mudancas);
  }

  function digitou(): void
  {
    clearTimeout(espera);
    espera = setTimeout(salvar, 800);
  }

  $effect(() => () => untrack(salvar));
</script>

<div class="textos">
  <div class="campo">
    <label for="{uid}-titulo">Título</label>
    <textarea id="{uid}-titulo" rows="2" bind:value={titulo} oninput={digitou} onblur={salvar}></textarea>
  </div>
  <div class="campo">
    <span class="rotulo">Descrição no AVANT</span>
    {#if item.descricao}
      <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
      <p class="descricao" tabindex="0">{item.descricao}</p>
    {:else}
      <p class="vazio">O título é tudo o que veio. Importe o CSV de novo para trazer a descrição completa.</p>
    {/if}
  </div>
  <div class="campo">
    <label for="{uid}-pdf">Texto para o PDF</label>
    <textarea id="{uid}-pdf" rows="3" placeholder="Explique a tarefa como a diretoria deve ler" bind:value={textoPdf} oninput={digitou} onblur={salvar}></textarea>
    {#if item.descricao && !textoPdf.trim()}
      <Button variant="ghost" size="compact" onclick={() => { textoPdf = item.descricao ?? ''; salvar(); }}>Partir da descrição do AVANT</Button>
    {:else if textoPdf.trim()}
      <p class="vazio">Sai no PDF em "Detalhe das tarefas".</p>
    {/if}
  </div>
</div>

<style>
  .textos
  {
    display: grid;
    grid-column: 1 / -1;
    gap: var(--space-8);
    min-width: 0;
  }

  .campo
  {
    display: grid;
    justify-items: start;
    gap: var(--space-4);
    min-width: 0;
  }

  label,
  .rotulo
  {
    margin: 0;
    color: var(--color-muted);
    font-size: var(--font-size-label);
  }

  textarea
  {
    box-sizing: border-box;
    width: 100%;
    min-height: 0;
    padding: var(--space-8);
    border: 1px solid var(--color-line);
    border-radius: var(--radius-control);
    background: var(--color-field);
    color: var(--color-ink);
    font-family: var(--font-ui);
    font-size: var(--font-size-label);
    line-height: 1.45;
    resize: vertical;
  }

  textarea:focus-visible,
  .descricao:focus-visible
  {
    outline: none;
    box-shadow: var(--shadow-focus);
  }

  p { margin: 0; }

  .descricao
  {
    box-sizing: border-box;
    width: 100%;
    max-height: 200px;
    overflow-y: auto;
    padding-left: var(--space-8);
    border-left: 2px solid var(--color-line-strong);
    color: var(--color-ink);
    font-size: var(--font-size-label);
    line-height: 1.5;
    white-space: pre-line;
    overflow-wrap: anywhere;
  }

  .vazio
  {
    color: var(--color-muted);
    font-size: var(--font-size-label);
  }
</style>
