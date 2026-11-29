<script lang="ts">
  import type { Snippet } from 'svelte';

  let {
    children,
    variant = 'secondary',
    type = 'button',
    disabled = false,
    title,
    ariaLabel,
    onclick,
  }: {
    children: Snippet;
    variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
    type?: 'button' | 'submit' | 'reset';
    disabled?: boolean;
    title?: string;
    ariaLabel?: string;
    onclick?: (evento: MouseEvent) => void;
  } = $props();
</script>

<button
  class="ui-button"
  data-variant={variant}
  {type}
  {disabled}
  {title}
  aria-label={ariaLabel}
  {onclick}
>
  {@render children()}
</button>
