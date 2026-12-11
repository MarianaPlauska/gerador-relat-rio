<script lang="ts">
  let {
    progresso = null,
    aoImagens,
    aoCsv,
  }: {
    progresso?: number | null;
    aoImagens: (arquivos: File[]) => void;
    aoCsv: (arquivo: File) => void | Promise<void>;
  } = $props();

  let sobre = $state(false);
</script>

<section class="captura">
  <header>
    <div>
      <span class="etiqueta">Entrada</span>
      <h2>Novo registro</h2>
    </div>
    <span class="atalho">Cole com <kbd>Ctrl</kbd> <kbd>V</kbd> em qualquer lugar</span>
  </header>

  <div class="zona" class:sobre>
    <label class="escolha">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 3.5h6.2L18 8.2V20a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4.5a1 1 0 0 1 1-1Zm6 0v5h5M8.5 13h7M8.5 16.5h5" /></svg>
      <strong>CSV do painel</strong>
      <span>Lista de demandas exportada</span>
      <input type="file" accept=".csv,text/csv" hidden onchange={async (evento) => {
        const input = evento.currentTarget;
        const arquivo = input.files?.[0];
        input.value = '';
        if (arquivo) await aoCsv(arquivo);
      }} />
    </label>
    <label class="escolha" onmouseenter={() => (sobre = true)} onmouseleave={() => (sobre = false)}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4.5 16.5 9.2 11.8l3 3 2.2-2.2 4.1 4.1M6 5.5h12a1.5 1.5 0 0 1 1.5 1.5v11A1.5 1.5 0 0 1 18 19.5H6A1.5 1.5 0 0 1 4.5 18V7A1.5 1.5 0 0 1 6 5.5Zm8.2 4.2a1.2 1.2 0 1 0 0-2.4 1.2 1.2 0 0 0 0 2.4Z" /></svg>
      <strong>Prints</strong>
      <span>Uma ou várias imagens</span>
      <input type="file" accept="image/*" multiple hidden onchange={(evento) => {
        const input = evento.currentTarget;
        const arquivos = [...(input.files ?? [])];
        input.value = '';
        if (arquivos.length) aoImagens(arquivos);
      }} />
    </label>
  </div>
  <p class="dica">Arraste o arquivo sobre a tela, ou cole com Ctrl+V. Texto copiado do painel também entra.</p>
  {#if progresso !== null}<progress value={progresso} aria-label="Processando captura"></progress>{/if}
</section>

<style>
  .captura { display: grid; gap: 12px; }
  header { display: flex; align-items: end; justify-content: space-between; gap: 12px; }
  h2 { margin: 2px 0 0; font-family: var(--fonte-display); font-size: var(--font-size-lg); letter-spacing: -0.025em; }
  .etiqueta { color: var(--t-3); font-family: var(--fonte-mono); font-size: var(--font-size-2xs); }
  .atalho { color: var(--t-3); font-size: var(--font-size-sm); }
  kbd
  {
    padding: 1px 5px;
    border: 1px solid var(--l-controle);
    border-radius: var(--radius-control);
    background: var(--s-elevada);
    font-family: var(--fonte-mono);
    font-size: var(--font-size-2xs);
  }
  .zona
  {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 10px;
  }
  .escolha
  {
    min-height: 148px;
    display: grid;
    align-content: center;
    justify-items: start;
    gap: 4px;
    padding: 18px;
    border: 1px solid var(--l-controle);
    border-radius: var(--raio);
    background: var(--s-campo);
    cursor: pointer;
    transition: border-color var(--motion-fast) var(--motion-ease), background var(--motion-fast) var(--motion-ease), transform var(--motion-fast) var(--motion-ease);
  }
  .escolha:hover, .zona.sobre .escolha:hover
  {
    border-color: var(--marca);
    background: var(--marca-suave);
    transform: translateY(-1px);
  }
  svg { width: 22px; height: 22px; margin-bottom: 6px; fill: none; stroke: var(--t-2); stroke-width: 1.5; stroke-linecap: round; stroke-linejoin: round; }
  strong { font-size: var(--font-size-md); font-weight: 600; color: var(--t-1); }
  .escolha span, .dica { color: var(--t-3); font-size: var(--font-size-ui); }
  .dica { margin: 0; }
  progress { width: 160px; }
  @media (width <= 640px)
  {
    .zona { grid-template-columns: 1fr; }
    .atalho { display: none; }
  }
</style>
