<script lang="ts">
  let {
    items,
    value = $bindable(),
    label = 'Seções',
  }: {
    items: { id: string; label: string; count?: number }[];
    value: string;
    label?: string;
  } = $props();
</script>

<div class="tabs" role="tablist" aria-label={label}>
  {#each items as item (item.id)}
    <button
      type="button"
      data-primitive
      role="tab"
      aria-selected={value === item.id}
      onclick={() => (value = item.id)}
    >
      {item.label}
      {#if item.count !== undefined}<span>{item.count}</span>{/if}
    </button>
  {/each}
</div>

<style>
  .tabs
  {
    display: flex;
    align-items: stretch;
    gap: 2px;
    border-bottom: 1px solid var(--l-divisor);
  }
  button
  {
    position: relative;
    min-height: 38px;
    padding: 0 12px;
    border: none;
    border-radius: 0;
    background: transparent;
    color: var(--color-muted);
    font-family: var(--font-ui);
    font-size: var(--font-size-ui);
    transition: color var(--motion-fast) var(--motion-ease), background var(--motion-fast) var(--motion-ease);
  }
  button::after
  {
    content: '';
    position: absolute;
    right: 12px;
    bottom: -1px;
    left: 12px;
    height: 2px;
    background: transparent;
    transition: background var(--motion-fast) var(--motion-ease);
  }
  button:hover
  {
    background: var(--s-hover);
    color: var(--t-2);
  }
  button[aria-selected='true']
  {
    color: var(--t-1);
  }
  button[aria-selected='true']::after
  {
    background: var(--marca);
  }
  span
  {
    margin-left: 6px;
    color: var(--color-muted);
    font-family: var(--fonte-mono);
    font-size: var(--font-size-2xs);
  }
</style>
