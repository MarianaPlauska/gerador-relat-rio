<script lang="ts">
  let {
    label,
    value = $bindable(''),
    hint = '',
    error = '',
    preview,
    disabled = false,
    type = 'text',
  }: {
    label: string;
    value?: string;
    hint?: string;
    error?: string;
    preview?: 'hover' | 'focus';
    disabled?: boolean;
    type?: 'text' | 'email' | 'password' | 'search';
  } = $props();

  const uid = $props.id();
  const ajuda = $derived(error || hint);
</script>

<label class="campo" data-error={error ? 'true' : undefined}>
  <span>{label}</span>
  <input
    id={uid}
    data-primitive
    data-preview={preview}
    {type}
    {disabled}
    bind:value
    autocomplete="off"
    aria-invalid={error ? 'true' : undefined}
    aria-describedby={ajuda ? `${uid}-ajuda` : undefined}
  />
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
    input
    {
      height: var(--size-control);
      padding: 0 var(--space-12);
      border: 1px solid var(--color-line-strong);
      border-radius: var(--radius-control);
      background: var(--color-field);
      color: var(--color-ink);
      font-family: var(--font-ui);
      font-size: var(--font-size-ui);
      font-variant-numeric: tabular-nums;
    }
    input:hover,
    input[data-preview='hover'] { border-color: var(--color-ink); }
    input:focus-visible,
    input[data-preview='focus']
    {
      outline: 2px solid var(--color-accent);
      outline-offset: 2px;
      border-color: var(--color-accent);
    }
    input:disabled { color: var(--color-faint); background: var(--color-canvas); }
    input:-webkit-autofill
    {
      -webkit-text-fill-color: var(--color-ink);
      caret-color: var(--color-ink);
      box-shadow: var(--shadow-autofill);
    }
    .campo[data-error='true'] input { border-color: var(--erro); }
    .campo[data-error='true'] small { color: var(--erro); }
    small
    {
      color: var(--color-muted);
      font-size: var(--font-size-xs);
      font-weight: 400;
    }
  }
</style>
