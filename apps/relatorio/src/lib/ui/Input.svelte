<script lang="ts">
  import type { Snippet } from 'svelte';

  let {
    label,
    value = $bindable(''),
    hint = '',
    error = '',
    preview,
    disabled = false,
    type = 'text',
    min,
    max,
    step,
    aodigitar,
    name,
    autocomplete = 'off',
    required = false,
    placeholder,
    minlength,
    labelAction,
    trailing,
  }: {
    label: string;
    value?: string;
    hint?: string;
    error?: string;
    preview?: 'hover' | 'focus';
    disabled?: boolean;
    type?: 'text' | 'email' | 'password' | 'search' | 'date' | 'number';
    min?: number | string;
    max?: number | string;
    step?: number | string;
    aodigitar?: (valor: string) => void;
    name?: string;
    autocomplete?: 'off' | 'on' | 'name' | 'email' | 'username' | 'current-password' | 'new-password';
    required?: boolean;
    placeholder?: string;
    minlength?: number;
    labelAction?: Snippet;
    trailing?: Snippet;
  } = $props();

  const uid = $props.id();
  const ajuda = $derived(error || hint);
</script>

<label class="campo" data-error={error ? 'true' : undefined} data-trailing={trailing ? 'true' : undefined}>
  <span class="rotulo">
    <span>{label}</span>
    {#if labelAction}<span class="ao-lado">{@render labelAction()}</span>{/if}
  </span>
  <span class="controle">
  <input
    id={uid}
    data-primitive
    data-preview={preview}
    {type}
    {min}
    {max}
    {step}
    {name}
    {autocomplete}
    {required}
    {placeholder}
    {minlength}
    {disabled}
    bind:value
    oninput={(evento) => aodigitar?.(evento.currentTarget.value)}
    aria-invalid={error ? 'true' : undefined}
    aria-describedby={ajuda ? `${uid}-ajuda` : undefined}
  />
  {#if trailing}<span class="trilho">{@render trailing()}</span>{/if}
  </span>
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
    .rotulo
    {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--space-8);
    }
    .controle
    {
      position: relative;
      display: block;
      min-width: 0;
    }
    .trilho
    {
      position: absolute;
      top: 0;
      right: var(--space-4);
      bottom: 0;
      display: flex;
      align-items: center;
    }
    input
    {
      width: 100%;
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
    .campo[data-trailing='true'] input
    {
      padding-right: calc(var(--space-64) + var(--space-24));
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
