<script lang="ts">
  import { nuvem, tentarDeNovo } from '#lib/nuvem.svelte.ts';

  const hora = (iso?: string) => (iso ? new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : '');
</script>

<span class="estado-nuvem" class:erro={nuvem.estado === 'erro'} class:aviso={!!nuvem.aviso && nuvem.estado !== 'erro'} data-estado={nuvem.estado} title={nuvem.erro || nuvem.aviso || ''}>
  <i class="ponto" aria-hidden="true"></i>
  {#if nuvem.estado === 'ok'}
    Salvo{nuvem.ultimoEnvio ? ` ${hora(nuvem.ultimoEnvio)}` : ''}
  {:else if nuvem.estado === 'sincronizando'}
    Salvando…
  {:else if nuvem.verificando}
    Verificando…
  {:else if nuvem.estado === 'erro'}
    Erro ao sincronizar — operando local
    <button type="button" class="link" onclick={() => tentarDeNovo()}>Tentar de novo</button>
  {:else if nuvem.estado === 'sem_login'}
    <a href="/entrar?modo=conta">Só neste navegador</a>
  {:else}
    Nuvem desligada
  {/if}
</span>

<style>
  .estado-nuvem
  {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    color: var(--t-2);
    white-space: nowrap;
  }
  .estado-nuvem.erro
  {
    color: var(--erro);
  }
  .estado-nuvem.aviso
  {
    color: var(--alerta);
  }
  .ponto
  {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: var(--t-3);
  }
  .estado-nuvem[data-estado='ok'] .ponto
  {
    background: var(--ok);
  }
  .estado-nuvem[data-estado='sincronizando'] .ponto,
  .estado-nuvem.aviso .ponto
  {
    background: var(--alerta);
  }
  .estado-nuvem.erro .ponto
  {
    background: var(--erro);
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
