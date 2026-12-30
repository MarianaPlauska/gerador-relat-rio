<script lang="ts">
  let { projeto, comBusca = false }: { projeto: string; comBusca?: boolean } = $props();
</script>

<p>{comBusca ? 'Nenhum registro com esse termo.' : `Nenhum registro no projeto ${projeto}. Envie o CSV ou os prints do painel para criar o primeiro.`}</p>

<style>
  p
  {
    margin: 0;
    padding: var(--space-16) 0;
    border-top: 1px solid var(--color-line);
    color: var(--color-muted);
    font-size: var(--font-size-ui);
  }
</style>
