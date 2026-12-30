<script lang="ts">
  let { progresso = null, aoArquivos }: { progresso?: number | null; aoArquivos: (arquivos: File[]) => void } = $props();
</script>

<label class="envio">
  <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15.5V4.5M7.5 9 12 4.5 16.5 9M4.5 15.5v3a1 1 0 0 0 1 1h13a1 1 0 0 0 1-1v-3" /></svg>
  <span class="texto">
    <strong>Enviar CSV ou prints do painel</strong>
    <span>Clique para escolher, arraste para a tela ou cole com Ctrl+V.</span>
  </span>
  <input type="file" accept=".csv,text/csv,image/*" multiple class="arquivo" onchange={(evento) => {
    const input = evento.currentTarget;
    const arquivos = [...(input.files ?? [])];
    input.value = '';
    if (arquivos.length) aoArquivos(arquivos);
  }} />
</label>
{#if progresso !== null}<progress value={progresso} aria-label="Lendo o arquivo"></progress>{/if}

<style>
  .envio
  {
    position: relative;
    display: flex;
    align-items: center;
    gap: var(--space-16);
    min-height: 88px;
    padding: var(--space-16) var(--space-24);
    border: 1px dashed var(--color-line-strong);
    border-radius: var(--radius-panel);
    color: var(--color-ink);
    cursor: pointer;
  }
  .envio:hover { border-color: var(--color-accent); background: var(--color-hover); }
  .envio:focus-within { outline: 2px solid var(--color-accent); outline-offset: 2px; }
  svg
  {
    flex: none;
    width: var(--space-24);
    height: var(--space-24);
    fill: none;
    stroke: var(--color-muted);
    stroke-width: 1.5;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  .texto { display: grid; gap: var(--space-4); }
  strong { font-size: var(--font-size-md); font-weight: 600; }
  .texto span { color: var(--color-muted); font-size: var(--font-size-ui); }
  .arquivo { position: absolute; width: 1px; height: 1px; padding: 0; border: 0; opacity: 0; }
  progress { width: 100%; }
</style>
