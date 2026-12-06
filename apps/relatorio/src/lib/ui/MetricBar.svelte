<script lang="ts">
  let { label, used, capacity }: { label: string; used: number; capacity: number } = $props();

  const razao = $derived(capacity > 0 ? used / capacity : 0);
  const sobrecarga = $derived(razao > 1);
  const noBuffer = $derived(razao >= 0.7 && razao <= 1);
  const largura = $derived(`${Math.min(100, razao * 100)}%`);
  const horas = (n: number) => n.toLocaleString('pt-BR', { maximumFractionDigits: 1 });
</script>

<div class="barra" data-state={sobrecarga ? 'over' : noBuffer ? 'buffer' : 'ok'}>
  <p>
    <span>{label}</span>
    <strong>{horas(used)}h / {horas(capacity)}h</strong>
  </p>
  <!-- eslint-disable-next-line svelte/no-inline-styles -- a largura é a fração medida da carga -->
  <div class="trilho" style:--largura={largura}>
    <i></i>
    <b></b>
  </div>
  {#if sobrecarga}<small>Sobrecarga {Math.round(razao * 100)}%</small>{/if}
</div>

<style>
  @layer primitives {
    .barra { display: grid; gap: var(--space-4); }
    p, small
    {
      display: flex;
      justify-content: space-between;
      margin: 0;
      color: var(--color-ink);
      font-family: var(--font-ui);
      font-size: var(--font-size-ui);
      font-variant-numeric: tabular-nums;
    }
    small
    {
      color: var(--erro);
      font-family: var(--font-mono);
      font-size: var(--font-size-2xs);
      font-variant-numeric: tabular-nums;
    }
    .trilho
    {
      position: relative;
      height: var(--size-load);
      border-radius: var(--radius-none);
      background: var(--color-hover);
      overflow: hidden;
    }
    i
    {
      display: block;
      width: var(--largura);
      height: 100%;
      border-radius: var(--radius-none);
      background: var(--brand-accent);
    }
    .barra[data-state='over'] i { background: var(--erro); }
    .barra[data-state='buffer'] i { background: var(--alerta); }
    b
    {
      position: absolute;
      top: 0;
      bottom: 0;
      left: 70%;
      width: var(--size-filete);
      background: var(--color-ink);
    }
  }
</style>
