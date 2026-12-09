<script lang="ts">
  import { nuvem, tentarDeNovo } from '#lib/nuvem.svelte.ts';
</script>

{#if nuvem.estado !== 'ok' || nuvem.verificando}
  <span class="estado-nuvem" class:erro={nuvem.estado === 'erro'} class:aviso={!!nuvem.aviso && nuvem.estado !== 'erro'} data-estado={nuvem.estado} title={nuvem.erro || nuvem.aviso || ''}>
    <i class="ponto" aria-hidden="true"></i>
    {#if nuvem.estado === 'sincronizando' || nuvem.verificando}
      Sincronizando
    {:else if nuvem.estado === 'erro'}
      Erro ao sincronizar
      <button type="button" class="link" onclick={() => tentarDeNovo()}>Tentar de novo</button>
    {:else if nuvem.estado === 'sem_login'}
      <a href="/entrar?modo=conta">Só neste navegador</a>
    {:else}
      Nuvem desligada
    {/if}
  </span>
{/if}

<style>
  .estado-nuvem
  {
    display: inline-flex;
    align-items: center;
    gap: var(--space-8);
    color: var(--color-muted);
    font-family: var(--font-ui);
    font-size: var(--font-size-xs);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }
  .estado-nuvem.erro
  {
    color: var(--color-danger);
  }
  .estado-nuvem.aviso
  {
    color: var(--color-warn);
  }
  .ponto
  {
    width: var(--space-4);
    height: var(--space-4);
    border-radius: var(--radius-dot);
    background: var(--color-faint);
  }
  .estado-nuvem.aviso .ponto
  {
    background: var(--color-warn);
  }
  .estado-nuvem.erro .ponto
  {
    background: var(--color-danger);
  }
  .link, a
  {
    border: none;
    background: none;
    color: inherit;
    text-decoration: underline;
    padding: 0;
    font: inherit;
    cursor: pointer;
  }
</style>
