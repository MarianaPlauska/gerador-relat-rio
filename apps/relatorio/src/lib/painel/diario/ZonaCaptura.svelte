<script lang="ts">
  import { Button } from '#lib/ui/index.ts';

  let {
    progresso = null,
    aoArquivos,
    aoColar,
    aoTexto,
  }: {
    progresso?: number | null;
    aoArquivos: (arquivos: File[]) => void;
    aoColar: (evento: ClipboardEvent) => void;
    aoTexto: (texto: string) => void;
  } = $props();

  let texto = $state('');
</script>

<div class="zona">
  <label class="envio">
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15.5V4.5M7.5 9 12 4.5 16.5 9M4.5 15.5v3a1 1 0 0 0 1 1h13a1 1 0 0 0 1-1v-3" /></svg>
    <span class="texto">
      <strong>Enviar CSV ou prints</strong>
      <span>Clique para escolher ou arraste para a tela.</span>
    </span>
    <input type="file" accept=".csv,text/csv,image/*" multiple class="arquivo" onchange={(evento) => {
      const input = evento.currentTarget;
      const arquivos = [...(input.files ?? [])];
      input.value = '';
      if (arquivos.length) aoArquivos(arquivos);
    }} />
  </label>
  <div class="colar">
    <label for="colar-painel"><strong>Colar aqui com Ctrl+V</strong></label>
    <textarea id="colar-painel" rows="2" placeholder="No painel: Ctrl+A e Ctrl+C. Aqui: Ctrl+V. Print também serve." bind:value={texto} onpaste={aoColar}></textarea>
    {#if texto.trim()}
      <Button variant="secondary" onclick={() => { aoTexto(texto); texto = ''; }}>Ler este texto</Button>
    {/if}
  </div>
</div>
{#if progresso !== null}<progress value={progresso} aria-label="Lendo o arquivo"></progress>{/if}

<style>
  .zona
  {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    border: 1px dashed var(--color-line-strong);
    border-radius: var(--radius-panel);
  }
  .envio
  {
    position: relative;
    display: flex;
    align-items: center;
    gap: var(--space-16);
    min-height: 104px;
    padding: var(--space-16) var(--space-24);
    border-right: 1px dashed var(--color-line-strong);
    color: var(--color-ink);
    cursor: pointer;
  }
  .envio:hover { background: var(--color-hover); }
  .envio:focus-within { outline: 2px solid var(--color-accent); outline-offset: -2px; }
  .colar
  {
    display: grid;
    align-content: center;
    justify-items: start;
    gap: var(--space-8);
    padding: var(--space-12) var(--space-24);
  }
  .colar label { margin: 0; color: var(--color-ink); }
  textarea
  {
    box-sizing: border-box;
    width: 100%;
    min-height: var(--space-48);
    resize: vertical;
  }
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

  @media (width <= 640px)
  {
    .zona { grid-template-columns: minmax(0, 1fr); }
    .envio
    {
      min-height: 88px;
      border-right: 0;
      border-bottom: 1px dashed var(--color-line-strong);
    }
    .envio, .colar { padding: var(--space-12) var(--space-16); }
  }
</style>
