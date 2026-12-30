<script lang="ts">
  import { Button, SideDrawer } from '#lib/ui/index.ts';
  import { lerPrintsDoAvant, type LeituraDosPrints, type MudancaDoPrint } from './printAvant.ts';
  import type { DossieVivo } from './typesDossie.ts';

  let {
    dossie,
    aoAplicar,
    aoFechar,
  }: {
    dossie: DossieVivo;
    aoAplicar: (mudancas: MudancaDoPrint[]) => void;
    aoFechar?: () => void;
  } = $props();

  let aberto = $state(false);
  let textos: string[] = [];
  let leitura = $state.raw<LeituraDosPrints | undefined>(undefined);
  let marcadas = $state<Record<string, boolean>>({});
  let situacao = $state('');
  let falha = $state('');
  let input = $state<HTMLInputElement | undefined>(undefined);

  const escolhidas = $derived((leitura?.mudancas ?? []).filter((m) => marcadas[m.id]));
  const grupos = $derived(Object.values(Object.groupBy(leitura?.mudancas ?? [], (m) => m.codigo)) as MudancaDoPrint[][]);

  export async function receber(imagens: Blob[], texto?: string): Promise<void>
  {
    if (situacao) return;
    if (!aberto)
    {
      textos = [];
      leitura = undefined;
      marcadas = {};
    }
    aberto = true;
    falha = '';
    if (texto) textos.push(texto);
    try
    {
      const prefixo = (dossie.projeto.split('/')[0] || 'DEV').toUpperCase();
      for (const [i, imagem] of imagens.entries())
      {
        const nome = imagens.length > 1 ? `print ${i + 1} de ${imagens.length}` : 'print';
        situacao = `Lendo ${nome}...`;
        const { lerImagem } = await import('#lib/ocr.ts');
        textos.push(await lerImagem(imagem, (p) => (situacao = `Lendo ${nome}: ${Math.round(p * 100)}%`), prefixo));
      }
    }
    catch (e)
    {
      falha = `Não consegui ler a imagem: ${e instanceof Error ? e.message : String(e)}`;
    }
    situacao = '';
    leitura = lerPrintsDoAvant(textos, $state.snapshot(dossie) as DossieVivo);
    marcadas = Object.fromEntries(leitura.mudancas.map((m) => [m.id, marcadas[m.id] ?? m.marcada]));
  }

  $effect(() =>
  {
    if (aberto) return () => aoFechar?.();
  });

  function aplicar(): void
  {
    aoAplicar(escolhidas);
    aberto = false;
  }
</script>

<SideDrawer bind:open={aberto} title="Conferir o que veio do print">
  <div class="conferir">
    {#if situacao}
      <p role="status">{situacao}</p>
    {/if}
    {#if falha}<p class="aviso" role="alert">{falha}</p>{/if}

    {#if leitura && !situacao}
      {#if leitura.semCodigo}
        <p class="aviso">{leitura.semCodigo === 1 ? '1 print não mostra' : `${leitura.semCodigo} prints não mostram`} o código da tarefa. Envie junto o print do topo da tarefa.</p>
      {/if}
      {#if leitura.lidas}
        <p role="status">{leitura.lidas === 1 ? '1 tarefa lida' : `${leitura.lidas} tarefas lidas`}{leitura.mudancas.length ? '. Desmarque o que estiver errado.' : ', tudo igual ao dossiê.'}</p>
      {/if}

      {#each grupos as grupo (grupo[0]!.codigo)}
        <fieldset>
          <legend>{grupo[0]!.tarefa} <span>{grupo[0]!.codigo}</span></legend>
          {#each grupo as mudanca (mudanca.id)}
            <label>
              <input type="checkbox" bind:checked={marcadas[mudanca.id]} />
              <span>{mudanca.rotulo}: {#if mudanca.antes}<s>{mudanca.antes}</s> para{' '}{/if}<strong>{mudanca.depois}</strong>{#if mudanca.aviso}<em>{mudanca.aviso}</em>{/if}</span>
            </label>
          {/each}
        </fieldset>
      {/each}

      {#if leitura.soTempoCorrido}
        <p class="nota">O Tempo do AVANT conta desde a abertura, com noite e fim de semana. Por isso não entrou como hora de trabalho.</p>
      {/if}
    {/if}

    <input bind:this={input} type="file" accept="image/*" multiple hidden aria-label="Escolher prints" onchange={(e) => { const arquivos = [...(e.currentTarget.files ?? [])]; e.currentTarget.value = ''; if (arquivos.length) void receber(arquivos); }} />
    <div class="rodape">
      <Button variant="ghost" disabled={Boolean(situacao)} onclick={() => input?.click()}>Outro print</Button>
      <Button variant="primary" disabled={Boolean(situacao) || !escolhidas.length} onclick={aplicar}>{escolhidas.length === 1 ? 'Aplicar 1 mudança' : `Aplicar ${escolhidas.length} mudanças`}</Button>
    </div>
  </div>
</SideDrawer>

<style>
  .conferir
  {
    display: grid;
    gap: var(--space-16);
    align-content: start;
  }

  p { margin: 0; }

  .aviso,
  em
  {
    color: var(--color-danger);
    font-style: normal;
  }

  .nota,
  legend span,
  s { color: var(--color-muted); }

  .nota { font-size: var(--font-size-label); }

  fieldset
  {
    display: grid;
    min-width: 0;
    margin: 0;
    padding: 0 0 var(--space-8);
    border: 0;
    border-bottom: 1px solid var(--color-line);
  }

  legend
  {
    padding: 0;
    font-weight: 600;
    overflow-wrap: anywhere;
  }

  legend span { font-weight: 400; }

  label
  {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    align-items: center;
    gap: var(--space-8);
    min-height: var(--space-40);
    font-variant-numeric: tabular-nums;
    cursor: pointer;
  }

  em { display: block; }

  .rodape
  {
    display: flex;
    flex-wrap: wrap;
    justify-content: flex-end;
    gap: var(--space-8);
  }

  @media (width <= 640px)
  {
    .rodape :global(button) { min-height: var(--space-40); }
  }
</style>
