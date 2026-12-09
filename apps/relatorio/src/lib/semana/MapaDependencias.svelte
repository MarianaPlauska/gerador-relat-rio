<script lang="ts">
  import type { CadeiaDependencia, NoDependencia } from '#lib/governanca/impactoSemana.ts';

  let {
    cadeias,
  }: {
    cadeias: CadeiaDependencia[];
  } = $props();

  // Agrupa por tarefa bloqueadora para evitar repetir o mesmo card várias vezes
  const grupos = $derived.by(() =>
  {
    const mapa = new Map<string, { raiz: NoDependencia; alvos: NoDependencia[] }>();
    for (const cadeia of cadeias)
    {
      for (let i = 0; i < cadeia.nos.length - 1; i++)
      {
        const raiz = cadeia.nos[i]!;
        const alvo = cadeia.nos[i + 1]!;
        const chave = raiz.codigo.trim().toUpperCase();
        const grupo = mapa.get(chave) ?? { raiz, alvos: [] };
        if (!grupo.alvos.some((a) => a.codigo.trim().toUpperCase() === alvo.codigo.trim().toUpperCase()))
        {
          grupo.alvos.push(alvo);
        }
        mapa.set(chave, grupo);
      }
    }
    return [...mapa.values()];
  });
</script>

{#if grupos.length}
  <div class="mapa-dep" role="list" aria-label="Mapa visual de dependências">
    {#each grupos as grupo (grupo.raiz.codigo)}
      <div class="grupo" role="listitem">
        <div class="no" data-tom={grupo.raiz.tom}>
          <div class="no-topo">
            <code>{grupo.raiz.codigo}</code>
            <span class="no-status">{grupo.raiz.status}</span>
          </div>
          <p class="no-titulo" title={grupo.raiz.titulo}>{grupo.raiz.titulo}</p>
          <p class="no-meta">{grupo.raiz.responsavel.split(' ')[0] ?? grupo.raiz.responsavel}</p>
          {#if grupo.raiz.motivoAtraso}
            <p class="no-motivo" title={grupo.raiz.motivoAtraso}>{grupo.raiz.motivoAtraso}</p>
          {/if}
        </div>

        <div class="seta-trava" aria-hidden="true">
          <span>trava{grupo.alvos.length > 1 ? ` (${grupo.alvos.length})` : ''}</span>
          <svg viewBox="0 0 44 12" width="44" height="12">
            <line x1="0" y1="6" x2="36" y2="6" />
            <polygon points="36,2 44,6 36,10" />
          </svg>
        </div>

        <div class="alvos">
          {#each grupo.alvos as no (no.codigo)}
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
          {/each}
        </div>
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
  .grupo
  {
    display: grid;
    grid-template-columns: minmax(180px, 250px) auto minmax(200px, 1fr);
    align-items: center;
    gap: var(--space-12);
    padding: var(--space-12) 0;
    border-top: 1px solid var(--color-line);
  }
  .grupo:first-child
  {
    padding-top: 0;
    border-top: 0;
  }
  .alvos
  {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
    gap: var(--space-8);
  }
  .no
  {
    display: grid;
    gap: var(--space-4);
    min-width: 0;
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
  @media (width <= 720px)
  {
    .grupo { grid-template-columns: 1fr; }
  }
</style>
