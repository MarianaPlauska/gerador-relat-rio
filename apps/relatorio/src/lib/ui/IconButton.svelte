<script lang="ts">
  import type { Snippet } from 'svelte';

  let {
    icon,
    label,
    variant = 'secondary',
    disabled = false,
    onclick,
  }: {
    icon: Snippet;
    label: string;
    variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
    disabled?: boolean;
    onclick?: (evento: MouseEvent) => void;
  } = $props();
</script>

<button
  type="button"
  class="ui-button icone"
  data-variant={variant}
  aria-label={label}
  title={label}
  {disabled}
  {onclick}
>
  {@render icon()}
</button>

<style>
  .icone
  {
    width: 36px;
    padding: 0;
  }
  .icone :global(svg)
  {
    width: 17px;
    height: 17px;
  }
</style>
