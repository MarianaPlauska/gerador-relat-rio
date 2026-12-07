<script lang="ts">
  import type { Snippet } from 'svelte';
  import StatusLozenge from './StatusLozenge.svelte';

  export type Coluna = {
    id: string;
    label: string;
    kind?: 'text' | 'code' | 'date' | 'metric';
  };

  export type LinhaTabela = {
    id: string;
    cells: Record<string, string>;
    deviation?: boolean;
    selected?: boolean;
    tone?: 'warn';
    badge?: {
      column: string;
      label: string;
      tone?: 'neutral' | 'brand' | 'warn' | 'danger' | 'info';
    };
  };

  let {
    columns,
    rows,
    density = 'compact',
    caption = 'Tabela',
    empty,
    onrowclick,
  }: {
    columns: Coluna[];
    rows: LinhaTabela[];
    density?: 'compact' | 'comfortable';
    caption?: string;
    empty?: Snippet;
    onrowclick?: (id: string) => void;
  } = $props();

  function teclado(evento: KeyboardEvent, id: string)
  {
    if (!onrowclick || (evento.key !== 'Enter' && evento.key !== ' ')) return;
    evento.preventDefault();
    onrowclick(id);
  }
</script>

<div class="moldura" data-density={density}>
  <table>
    <caption>{caption}</caption>
    <thead>
      <tr>
        {#each columns as coluna (coluna.id)}
          <th scope="col">{coluna.label}</th>
        {/each}
      </tr>
    </thead>
    <tbody>
      {#each rows as linha (linha.id)}
        <tr
          data-deviation={linha.deviation ? 'true' : undefined}
          data-tone={linha.tone}
          data-selected={linha.selected ? 'true' : undefined}
          data-clickable={onrowclick ? 'true' : undefined}
          tabindex="0"
          onclick={() => onrowclick?.(linha.id)}
          onkeydown={(evento) => teclado(evento, linha.id)}
        >
          {#each columns as coluna (coluna.id)}
            <td data-kind={coluna.kind ?? 'text'}>
              {#if linha.badge && linha.badge.column === coluna.id}
                <span class="celula-selo">
                  <StatusLozenge tone={linha.badge.tone ?? 'warn'}>{linha.badge.label}</StatusLozenge>
                  {#if linha.cells[coluna.id]}<span>{linha.cells[coluna.id]}</span>{/if}
                </span>
              {:else}
                {linha.cells[coluna.id] ?? ''}
              {/if}
            </td>
          {/each}
        </tr>
      {:else}
        <tr class="vazio">
          <td colspan={columns.length}>{#if empty}{@render empty()}{/if}</td>
        </tr>
      {/each}
    </tbody>
  </table>
</div>

<style>
  @layer primitives {
    .moldura { overflow: auto; border: 1px solid var(--color-line); border-radius: var(--radius-panel); }
    table { width: 100%; border-collapse: collapse; background: var(--color-surface); }
    caption
    {
      padding: var(--space-8) var(--space-12);
      text-align: left;
      color: var(--color-muted);
      font-family: var(--font-ui);
      font-size: var(--font-size-xs);
    }
    th, td
    {
      padding: 0 var(--space-12);
      border-bottom: 1px solid var(--color-line);
      border-radius: var(--radius-none);
      text-align: left;
      vertical-align: middle;
      color: var(--color-ink);
      font-family: var(--font-ui);
      font-size: var(--font-size-ui);
      font-variant-numeric: tabular-nums;
    }
    th
    {
      position: sticky;
      top: 0;
      z-index: var(--z-overlay);
      height: var(--space-32);
      background: var(--color-canvas);
      color: var(--color-muted);
      font-size: var(--font-size-2xs);
      font-weight: 600;
    }
    .moldura[data-density='compact'] td { height: var(--space-40); }
    .moldura[data-density='comfortable'] td { height: var(--space-48); }
    td[data-kind='code'],
    td[data-kind='date']
    {
      font-family: var(--font-mono);
      font-size: var(--font-size-2xs);
      white-space: nowrap;
    }
    td[data-kind='text'] { white-space: normal; overflow-wrap: anywhere; }
    .celula-selo
    {
      display: inline-flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-8);
    }
    tr[data-deviation='true'] { box-shadow: var(--shadow-deviation); }
    tr[data-tone='warn']
    {
      background: var(--alerta-fundo);
      box-shadow: var(--shadow-warn-row);
    }
    tr[data-selected='true'] { background: var(--color-hover); }
    tr[data-clickable='true'] { cursor: pointer; }
    tr[data-clickable='true']:hover { background: var(--color-hover); }
    tr[data-tone='warn'][data-clickable='true']:hover { background: var(--alerta-fundo); }
    tr:focus-visible
    {
      outline: 2px solid var(--color-accent);
      outline-offset: -2px;
    }
    .vazio td { height: auto; padding: var(--space-16); }
  }
</style>
