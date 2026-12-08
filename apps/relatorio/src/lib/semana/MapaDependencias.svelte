<script lang="ts">
  import type { CadeiaDependencia } from '#lib/governanca/impactoSemana.ts';

  let {
    cadeias,
  }: {
    cadeias: CadeiaDependencia[];
  } = $props();
</script>

{#if cadeias.length}
  <div class="mapa-dep" role="list" aria-label="Mapa visual de dependências">
    {#each cadeias as cadeia (cadeia.id)}
      <div class="cadeia" role="listitem">
        {#each cadeia.nos as no, idx (`${cadeia.id}-${no.codigo}-${idx}`)}
          <div class="no" data-tom={no.tom}>
            <div class="no-topo">
              <code>{no.codigo}</code>
              <span class="no-status">{no.status}</span>
            </div>
            <p class="no-titulo" title={no.titulo}>{no.titulo}</p>
            <p class="no-meta">{no.responsavel.split(' ')[0] ?? no.responsavel}</p>
            {#if no.motivoAtraso}
              <p class="no-motivo" title={no.motivoAtraso}>{no.motivoAtraso}</p>
            {/if}
          </div>
          {#if idx < cadeia.nos.length - 1}
            <div class="seta-trava" aria-hidden="true">
              <span>trava</span>
              <svg viewBox="0 0 44 12" width="44" height="12">
                <line x1="0" y1="6" x2="36" y2="6" />
                <polygon points="36,2 44,6 36,10" />
              </svg>
            </div>
          {/if}
        {/each}
      </div>
    {/each}
  </div>
{/if}

<style>
  .mapa-dep
  {
    display: grid;
    gap: var(--space-12);
  }
  .cadeia
  {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-8);
    padding: var(--space-12) 0;
    border-top: 1px solid var(--color-line);
  }
  .cadeia:first-child
  {
    padding-top: 0;
    border-top: 0;
  }
  .no
  {
    display: grid;
    gap: var(--space-4);
    min-width: 180px;
    max-width: 260px;
    padding: var(--space-8) var(--space-12);
    border: 1px solid var(--color-line);
    border-radius: var(--radius-control);
    background: var(--color-surface);
  }
  .no[data-tom='danger'] { border-color: var(--color-danger); }
  .no[data-tom='warn'] { border-color: var(--color-warn); }
  .no[data-tom='ok'] { border-color: var(--color-ok); }
  .no-topo
  {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: var(--space-8);
  }
  .no code
  {
    color: var(--color-ink);
    font-family: var(--font-mono);
    font-size: var(--font-size-xs);
    font-weight: 600;
  }
  .no-status
  {
    color: var(--color-muted);
    font-family: var(--font-ui);
    font-size: var(--font-size-xs);
    font-weight: 600;
  }
  .no[data-tom='danger'] .no-status { color: var(--color-danger); }
  .no[data-tom='warn'] .no-status { color: var(--color-warn); }
  .no[data-tom='ok'] .no-status,
  .no[data-tom='brand'] .no-status { color: var(--color-ok); }
  .no-titulo,
  .no-meta,
  .no-motivo
  {
    margin: 0;
    font-family: var(--font-ui);
  }
  .no-titulo
  {
    overflow: hidden;
    color: var(--color-ink);
    font-size: var(--font-size-sm);
    font-weight: 600;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .no-meta
  {
    color: var(--color-muted);
    font-size: var(--font-size-xs);
  }
  .no-motivo
  {
    color: var(--color-danger);
    font-size: var(--font-size-xs);
  }
  .no[data-tom='warn'] .no-motivo { color: var(--color-warn); }
  .no[data-tom='neutral'] .no-motivo,
  .no[data-tom='brand'] .no-motivo,
  .no[data-tom='ok'] .no-motivo { color: var(--color-muted); }
  .seta-trava
  {
    display: grid;
    justify-items: center;
    gap: var(--space-4);
    color: var(--color-muted);
    font-family: var(--font-ui);
    font-size: var(--font-size-2xs);
  }
  .seta-trava svg
  {
    display: block;
    overflow: visible;
  }
  .seta-trava line
  {
    stroke: currentColor;
    stroke-width: 1.5;
  }
  .seta-trava polygon
  {
    fill: currentColor;
  }
</style>
