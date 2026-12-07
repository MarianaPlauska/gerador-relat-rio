<script lang="ts">
  let {
    label,
    value = $bindable(''),
    options,
    hint = '',
    error = '',
    preview,
    disabled = false,
    compact = false,
    aomudar,
  }: {
    label: string;
    value?: string;
    options: { id: string; label: string }[];
    hint?: string;
    error?: string;
    preview?: 'hover' | 'focus';
    disabled?: boolean;
    compact?: boolean;
    aomudar?: (valor: string) => void;
  } = $props();

  const uid = $props.id();
  const ajuda = $derived(error || hint);
</script>

<label class="campo" data-density={compact ? 'compact' : 'regular'} data-error={error ? 'true' : undefined}>
  <span>{label}</span>
  <select
    id={uid}
    data-primitive
    data-preview={preview}
    {disabled}
    bind:value
    autocomplete="off"
    aria-invalid={error ? 'true' : undefined}
    aria-describedby={ajuda ? `${uid}-ajuda` : undefined}
    onchange={(evento) => aomudar?.((evento.currentTarget as HTMLSelectElement).value)}
  >
    {#each options as opcao (opcao.id)}
      <option value={opcao.id}>{opcao.label}</option>
    {/each}
  </select>
  {#if ajuda}<small id="{uid}-ajuda">{ajuda}</small>{/if}
</label>

<style>
  @layer primitives {
    .campo
    {
      display: grid;
      gap: var(--space-4);
      color: var(--color-muted);
      font-family: var(--font-ui);
      font-size: var(--font-size-label);
      font-weight: 600;
    }
    select
    {
      height: var(--size-control);
      padding: 0 var(--space-12);
      border: 1px solid var(--color-line-strong);
      border-radius: var(--radius-control);
      background: var(--color-field);
      color: var(--color-ink);
      font-family: var(--font-ui);
      font-size: var(--font-size-ui);
    }
    select:hover,
    select[data-preview='hover'] { border-color: var(--color-ink); }
    select:focus-visible,
    select[data-preview='focus']
    {
      outline: 2px solid var(--color-accent);
      outline-offset: 2px;
      border-color: var(--color-accent);
    }
    .campo[data-density='compact']
    {
      position: relative;
      gap: 0;
    }
    .campo[data-density='compact'] > span
    {
      position: absolute;
      width: 1px;
      height: 1px;
      margin: -1px;
      padding: 0;
      overflow: hidden;
      clip-path: inset(50%);
      white-space: nowrap;
      border: 0;
    }
    .campo[data-density='compact'] select
    {
      width: 100%;
      height: var(--space-32);
      font-variant-numeric: tabular-nums;
    }
    select:disabled { color: var(--color-faint); }
    .campo[data-error='true'] select { border-color: var(--erro); }
    .campo[data-error='true'] small { color: var(--erro); }
    small { color: var(--color-muted); font-size: var(--font-size-xs); font-weight: 400; }
  }
</style>
