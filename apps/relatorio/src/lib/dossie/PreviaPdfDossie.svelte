<script lang="ts">
  import { untrack } from 'svelte';
  import { gerarPdfDossieCliente, type OpcoesPdfDossie } from './exportarPdfDossie.ts';

  let { opcoes }: { opcoes: OpcoesPdfDossie } = $props();

  let paginas = $state<string[]>([]);
  let gerando = $state(true);
  let falha = $state('');

  async function desenharPaginas(atuais: OpcoesPdfDossie, vigente: () => boolean): Promise<void>
  {
    const [{ doc }, { getDocument, GlobalWorkerOptions }, worker] = await Promise.all([
      gerarPdfDossieCliente(atuais),
      import('pdfjs-dist/legacy/build/pdf.mjs'),
      import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'),
    ]);
    if (!vigente()) return;
    GlobalWorkerOptions.workerSrc = worker.default;
    const tarefa = getDocument({ data: new Uint8Array(doc.output('arraybuffer')) });
    try
    {
      const documento = await tarefa.promise;
      const imagens: string[] = [];
      for (let numero = 1; numero <= documento.numPages; numero++)
      {
        const pagina = await documento.getPage(numero);
        const viewport = pagina.getViewport({ scale: 2 });
        const canvas = document.createElement('canvas');
        canvas.width = viewport.width;
        canvas.height = viewport.height;
        await pagina.render({ canvas, viewport }).promise;
        if (!vigente()) return;
        imagens.push(canvas.toDataURL('image/png'));
      }
      paginas = imagens;
    }
    finally
    {
      void tarefa.destroy();
    }
  }

  $effect(() =>
  {
    const atuais = opcoes;
    let ativa = true;
    gerando = true;
    falha = '';
    // espera curta para não refazer as páginas a cada mudança em sequência
    const espera = setTimeout(() =>
    {
      desenharPaginas(atuais, () => ativa)
        .catch((e: unknown) =>
        {
          if (ativa) falha = `Falha ao gerar a prévia: ${e instanceof Error ? e.message : 'erro desconhecido'}`;
        })
        .finally(() =>
        {
          if (ativa) gerando = false;
        });
    }, untrack(() => paginas.length) ? 400 : 0);
    return () =>
    {
      ativa = false;
      clearTimeout(espera);
    };
  });
</script>

<section class="previa" aria-label="Prévia do PDF" aria-busy={gerando}>
  <p class="estado" role="status">
    {#if falha}{falha}{:else if gerando}{paginas.length ? 'Atualizando' : 'Gerando'} a prévia...{:else}{paginas.length} {paginas.length === 1 ? 'página' : 'páginas'}{/if}
  </p>
  {#if !falha}
    {#each paginas as src, indice (indice)}
      <img class:desatualizada={gerando} {src} alt={`Página ${indice + 1} de ${paginas.length}`} />
    {/each}
  {/if}
</section>

<style>
  .previa
  {
    display: grid;
    gap: var(--space-12);
    align-content: start;
    min-width: 0;
  }

  .estado
  {
    margin: 0;
    font-family: var(--font-mono);
    font-size: var(--font-size-2xs);
    color: var(--color-muted);
  }

  img
  {
    display: block;
    width: 100%;
    height: auto;
    border: 1px solid var(--color-line);
  }

  .desatualizada { opacity: 0.48; }
</style>
