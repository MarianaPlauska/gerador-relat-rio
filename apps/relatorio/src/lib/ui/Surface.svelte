<script lang="ts">
  import type { Snippet } from 'svelte';

  let {
    children,
    interactive = false,
  }: {
    children: Snippet;
    interactive?: boolean;
  } = $props();
</script>

<div class="ui-surface" data-interactive={interactive}>
  {@render children()}
</div>
