<script lang="ts">
  import type { DadosOrbis } from './crudDemandas.ts';
  import { historicoDe, porDia } from './historico.ts';

  let { dados, codigo, agora }: { dados: DadosOrbis; codigo: string; agora: string } = $props();

  const dias = $derived(porDia(historicoDe(dados, codigo, agora)));
  const nomeDoDia = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'UTC' });
</script>

{#each dias as grupo (grupo.dia)}
  <section>
    <h3>{nomeDoDia(grupo.dia)}</h3>
    <ol>
      {#each grupo.eventos as e, i (i)}
        <li>
          <span class="hora">{e.em.slice(11, 16)}</span>
          <div>
            <p>{e.texto}{#if e.de !== undefined || e.para !== undefined}: {#if e.de}<s>{e.de}</s>{' para '}{/if}<b>{e.para || 'vazio'}</b>{/if}</p>
            {#if e.detalhe}<p class="detalhe">{e.detalhe}</p>{/if}
            {#if e.por || e.origem === 'avant'}<p class="quem">{e.origem === 'avant' ? 'Leitura do AVANT' : e.por}</p>{/if}
          </div>
        </li>
      {/each}
    </ol>
  </section>
{:else}
  <p class="quem">Nenhuma mudança registrada ainda.</p>
{/each}

<style>
  h3
  {
    margin: 0;
    padding-bottom: var(--space-4);
    border-bottom: 1px solid var(--color-line);
    color: var(--color-muted);
    font-family: var(--font-ui);
    font-size: var(--font-size-label);
    font-weight: 600;
  }

  ol
  {
    margin: 0 0 var(--space-16);
    padding: 0;
    list-style: none;
  }

  li
  {
    display: grid;
    grid-template-columns: var(--space-40) minmax(0, 1fr);
    gap: var(--space-8);
    padding: var(--space-8) 0;
  }

  p
  {
    margin: 0;
    color: var(--color-ink);
    font-family: var(--font-ui);
    font-size: var(--font-size-label);
    line-height: 1.5;
    overflow-wrap: anywhere;
  }

  b { font-weight: 600; }
  s { color: var(--color-muted); }
  .detalhe { white-space: pre-wrap; }

  .quem,
  .hora
  {
    color: var(--color-muted);
    font-family: var(--font-ui);
    font-size: var(--font-size-label);
    font-variant-numeric: tabular-nums;
    line-height: 1.5;
  }
</style>
