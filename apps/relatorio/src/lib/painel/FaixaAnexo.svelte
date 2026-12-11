<script lang="ts">
  let {
    rotulo = 'Anexar print ou colar',
    aceitar = 'image/*',
    multiplo = false,
    progresso = null,
    prints = [],
    aoArquivos,
    aoAmpliar,
    aoRemover,
  }: {
    rotulo?: string;
    aceitar?: string;
    multiplo?: boolean;
    progresso?: number | null;
    prints?: { id: string; nome: string; imagemDataUrl?: string | undefined; trouxe?: string | undefined }[];
    aoArquivos: (arquivos: File[]) => void;
    aoAmpliar?: (id: string) => void;
    aoRemover: (id: string) => void;
  } = $props();
</script>

<div class="anexo">
  <label class="faixa">
    <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M7.2 10.8 12.6 5.4a2.2 2.2 0 0 1 3.1 3.1l-6.5 6.5a3.4 3.4 0 0 1-4.8-4.8l6.2-6.2" /></svg>
    <span>{rotulo}</span>
    <kbd>Ctrl+V</kbd>
    <input
      type="file"
      accept={aceitar}
      multiple={multiplo}
      hidden
      onchange={(evento) => {
        const input = evento.currentTarget;
        const arquivos = [...(input.files ?? [])];
        input.value = '';
        if (arquivos.length) aoArquivos(arquivos);
      }}
    />
  </label>
  {#if progresso !== null}<progress value={progresso} aria-label="Lendo print"></progress>{/if}
  {#if prints.length}
    <ul>
      {#each prints as print (print.id)}
        <li>
          {#if print.imagemDataUrl}
            {#if aoAmpliar}
              <button type="button" class="thumb" onclick={() => aoAmpliar(print.id)} aria-label="Ampliar {print.nome}">
                <img src={print.imagemDataUrl} alt={print.nome} />
              </button>
            {:else}
              <img src={print.imagemDataUrl} alt={print.nome} />
            {/if}
          {/if}
          <span>{print.trouxe ? print.trouxe : print.nome.split(' · ')[0]}</span>
          <button type="button" class="tirar" aria-label="Remover {print.nome}" onclick={() => aoRemover(print.id)}>×</button>
        </li>
      {/each}
    </ul>
  {/if}
</div>

<style>
  .anexo { display: grid; gap: 8px; }
  .faixa
  {
    height: 44px;
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 0 10px 0 12px;
    border: 1px solid var(--l-controle);
    border-radius: var(--raio-controle);
    background: var(--s-campo);
    color: var(--t-2);
    font-size: var(--font-size-label);
    font-weight: 500;
    cursor: pointer;
    transition: border-color var(--motion-fast) var(--motion-ease), background var(--motion-fast) var(--motion-ease);
  }
  .faixa:hover { border-color: var(--l-forte); background: var(--s-hover); color: var(--t-1); }
  svg { width: 16px; height: 16px; flex: none; fill: none; stroke: currentColor; stroke-width: 1.5; stroke-linecap: round; }
  span { flex: 1; min-width: 0; }
  kbd
  {
    padding: 2px 6px;
    border: 1px solid var(--l-divisor);
    border-radius: var(--radius-control);
    background: var(--s-elevada);
    color: var(--t-3);
    font-family: var(--fonte-mono);
    font-size: var(--font-size-2xs);
    font-weight: 500;
  }
  progress { width: 100%; height: 4px; }
  ul { list-style: none; display: flex; flex-wrap: wrap; gap: 8px; margin: 0; padding: 0; }
  li
  {
    display: flex;
    align-items: center;
    gap: 6px;
    max-width: 100%;
    padding: 4px;
    border: 1px solid var(--l-divisor);
    border-radius: var(--raio);
    background: var(--s-painel);
    color: var(--t-2);
    font-size: var(--font-size-xs);
    font-weight: 400;
  }
  .thumb { padding: 0; border: 0; background: transparent; }
  img { width: 56px; height: 40px; object-fit: cover; border-radius: var(--radius-control); display: block; }
  .tirar
  {
    width: 22px;
    height: 22px;
    padding: 0;
    border: 0;
    border-radius: var(--radius-control);
    background: transparent;
    color: var(--t-3);
    font-size: var(--font-size-md);
    line-height: 1;
  }
  .tirar:hover { color: var(--erro); background: var(--erro-fundo); }
</style>
