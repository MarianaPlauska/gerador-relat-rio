<script lang="ts">
  let {
    label,
    value = $bindable(''),
    options,
    emphasis = '',
    onchange,
  }: {
    label: string;
    value?: string;
    options: { id: string; label: string }[];
    emphasis?: string;
    onchange?: (valor: string) => void;
  } = $props();
</script>

<div role="group" aria-label={label} data-emphasis={emphasis || undefined}>
  {#each options as opcao (opcao.id)}
    <button type="button" data-primitive data-emphasis={emphasis && opcao.id === emphasis ? 'true' : undefined} aria-pressed={value === opcao.id} onclick={() => { value = opcao.id; onchange?.(opcao.id); }}>{opcao.label}</button>
  {/each}
</div>

<style>
  @layer primitives {
    div
    {
      display: inline-flex;
      align-items: stretch;
      width: fit-content;
      box-sizing: border-box;
      height: var(--space-32);
      border: 1px solid var(--color-line-strong);
      border-radius: var(--radius-control);
      overflow: hidden;
    }
    button
    {
      height: 100%;
      min-height: 0;
      padding: 0 var(--space-12);
      border: 0;
      border-radius: var(--radius-none);
      background: transparent;
      color: var(--color-ink);
      font-family: var(--font-ui);
      font-size: var(--font-size-sm);
      cursor: pointer;
    }
    button + button { border-left: 1px solid var(--color-line); }
    button[aria-pressed='true']
    {
      background: var(--color-accent);
      color: var(--color-on-accent);
    }
    div[data-emphasis] button[aria-pressed='true']
    {
      background: var(--color-hover);
      color: var(--color-ink);
    }
    div[data-emphasis] button[aria-pressed='true'][data-emphasis='true']
    {
      background: var(--color-accent);
      color: var(--color-on-accent);
    }
    button:focus-visible { outline: 2px solid var(--color-accent); outline-offset: -2px; }
    button:disabled { color: var(--color-faint); }
  }
</style>
