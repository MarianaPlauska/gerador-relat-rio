<script lang="ts">
  import type { Dados } from '#lib/armazenamento.ts';
  import type { Rascunho } from '#lib/demandas/comando.ts';
  import ListaRascunhos from '#lib/demandas/ListaRascunhos.svelte';
  import { hoje } from '#lib/semana.ts';
  import { diaDaRotina, rotinaDoDia } from './rotina.ts';

  let { dados, projeto, semana }: { dados: Dados; projeto: string; semana: string } = $props();

  const dia = diaDaRotina(hoje());
  const titulos = { segunda: 'Segunda: plano da semana', quarta: 'Quarta: cobranças', sexta: 'Sexta: fechamento' };
  let rascunhos = $state<Rascunho[]>([]);

  $effect(() =>
  {
    rascunhos = rotinaDoDia(dados, projeto.toUpperCase(), hoje(), semana);
  });
</script>

{#if dia && (rascunhos.length || dia === 'sexta')}
  <section class="hoje" aria-label="Rotina de hoje">
    <h2>{titulos[dia]}</h2>
    {#if dia === 'sexta'}
      <p class="nota">Revise o fechamento e gere o PDF ou o link vivo em <a href="/semana?aba=fechar">Fechar a semana</a>.</p>
    {/if}
    {#if rascunhos.length}<ListaRascunhos bind:rascunhos />{/if}
  </section>
{/if}

<style>
  .hoje
  {
    display: flex;
    flex-direction: column;
    gap: var(--space-8);
    padding-top: var(--space-16);
    border-top: 1px solid var(--color-line);
  }

  h2
  {
    margin: 0;
    color: var(--color-ink);
    font-family: var(--font-display);
    font-size: var(--font-size-md);
    font-weight: 600;
  }

  .nota
  {
    margin: 0;
    color: var(--color-muted);
    font-family: var(--font-ui);
    font-size: var(--font-size-ui);
  }

  .nota a
  {
    color: var(--color-accent);
  }
</style>
