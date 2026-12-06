<script lang="ts">
  import type { Snippet } from 'svelte';

  let {
    label,
    hint,
    children,
  }: {
    label: string;
    hint?: string;
    children: Snippet;
  } = $props();
</script>

<label class="campo">
  <span>{label}</span>
  {@render children()}
  {#if hint}<small>{hint}</small>{/if}
</label>

<style>
  .campo
  {
    display: grid;
    gap: 6px;
    color: var(--t-2);
    font-size: var(--font-size-label);
    font-weight: 500;
  }
  small
  {
    color: var(--t-3);
    font-size: var(--font-size-xs);
    font-weight: 400;
  }
</style>
