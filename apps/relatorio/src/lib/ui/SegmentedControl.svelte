<script lang="ts">
  let {
    label,
    value = $bindable(''),
    options,
  }: {
    label: string;
    value?: string;
    options: { id: string; label: string }[];
  } = $props();
</script>

<div role="group" aria-label={label}>
  {#each options as opcao (opcao.id)}
    <button type="button" aria-pressed={value === opcao.id} onclick={() => (value = opcao.id)}>{opcao.label}</button>
  {/each}
</div>

<style>
  @layer primitives {
    div
    {
      display: inline-flex;
      border: 1px solid var(--color-line-strong);
      border-radius: var(--radius-control);
      overflow: hidden;
    }
    button
    {
      height: var(--space-32);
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
    button:focus-visible { outline: 2px solid var(--color-accent); outline-offset: -2px; }
    button:disabled { color: var(--color-faint); }
  }
</style>
