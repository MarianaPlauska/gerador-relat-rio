<script lang="ts">
  import { untrack } from 'svelte';
  import { Button } from '#lib/ui/index.ts';
  import { primeiroDiaUtilDesde } from './analisePeriodo.ts';
  import { filtrarDemandas, tituloLimpoDemanda } from './guiaDossie.ts';
  import { formatarDataBrDossie } from './parserAvantExpandido.ts';
  import { mudancasDoPrazo, primeiroNome } from './pdfVetorial/ondas.ts';
  import { itemForaDaCargaAtiva, ORDEM_SITUACOES_ITEM, ROTULOS_SITUACAO_ITEM, situacaoDoItem, type DossieVivo, type ItemDossie, type MudancasItemDossie, type SituacaoItemDossie } from './typesDossie.ts';

  let {
    dossie,
    itens,
    responsaveis,
    aoMudar,
    aoLerPrint,
  }: {
    dossie: DossieVivo;
    itens: ItemDossie[];
    responsaveis: string[];
    aoMudar: (codigo: string, mudancas: MudancasItemDossie, resumo: string) => void;
    aoLerPrint: () => void;
  } = $props();

  let busca = $state('');
  let aberta = $state<string | undefined>(undefined);
  // a ordem só se refaz ao abrir ou fechar uma tarefa, para a linha não fugir enquanto a data é digitada
  let rodada = $state(0);

  const volta = $derived(primeiroDiaUtilDesde(dossie.dataReferencia, dossie));
  const semData = (item: ItemDossie) => !item.vencimento || item.vencimento < volta;
  const pendentes = $derived(itens.filter((item) => !itemForaDaCargaAtiva(item) && semData(item)).length);
  const grupos = $derived.by(() =>
  {
    void rodada;
    const termo = busca;
    return untrack(() =>
    {
      const achadas = filtrarDemandas(itens, termo).toSorted((a, b) => (a.vencimento ?? '').localeCompare(b.vencimento ?? ''));
      const ativas = achadas.filter((item) => !itemForaDaCargaAtiva(item));
      return [
        { rotulo: 'Precisam de nova data', codigos: ativas.filter(semData).map((item) => item.codigo) },
        { rotulo: 'Com data marcada', codigos: ativas.filter((item) => !semData(item)).map((item) => item.codigo) },
        { rotulo: 'Fora do plano', codigos: achadas.filter(itemForaDaCargaAtiva).map((item) => item.codigo) },
      ].filter((grupo) => grupo.codigos.length);
    });
  });

  let espera: ReturnType<typeof setTimeout> | undefined;
  let pendente: (() => void) | undefined;

  function salvarJa(): void
  {
    clearTimeout(espera);
    pendente?.();
    pendente = undefined;
  }

  function salvarDepois(acao: () => void): void
  {
    clearTimeout(espera);
    pendente = acao;
    espera = setTimeout(salvarJa, 600);
  }

  $effect(() => salvarJa);

  function alternar(codigo: string): void
  {
    salvarJa();
    aberta = aberta === codigo ? undefined : codigo;
    rodada += 1;
  }

  function mudarPrazo(codigo: string, data: string): void
  {
    if (!/^20\d{2}-/.test(data)) return;
    salvarDepois(() => aoMudar(codigo, mudancasDoPrazo(dossie.itens[codigo]!, data, dossie), `${codigo} para ${formatarDataBrDossie(data).slice(0, 5)}`));
  }

  function mudarTitulo(codigo: string, titulo: string): void
  {
    if (titulo.trim()) salvarDepois(() => aoMudar(codigo, { titulo }, `Título de ${codigo} corrigido`));
  }

  function mudarHoras(codigo: string, valor: string): void
  {
    const horas = Number(valor);
    if (horas > 0) salvarDepois(() => aoMudar(codigo, { horasNominais: horas }, `Horas de ${codigo}: ${horas}h`));
  }

  const prazo = (item: ItemDossie) => (item.vencimento ? formatarDataBrDossie(item.vencimento).slice(0, 5) : 'Sem data');
</script>

<div class="ajustes">
  <p class="situacao" role="status">{pendentes ? `${pendentes} ${pendentes === 1 ? 'tarefa está' : 'tarefas estão'} com data que já passou.` : 'Todas as tarefas têm data à frente.'}</p>
  <Button variant="secondary" onclick={aoLerPrint}>Ler print do AVANT (ou Ctrl+V)</Button>
  <input type="search" aria-label="Buscar tarefa" placeholder="Buscar por código ou título" bind:value={busca} />

  {#each grupos as grupo (grupo.rotulo)}
    <section aria-label={grupo.rotulo}>
      <h3>{grupo.rotulo}</h3>
      <ul>
        {#each grupo.codigos as codigo (codigo)}
          {@const item = dossie.itens[codigo]}
          {#if item}
            <li>
              <button type="button" data-primitive class="linha" aria-expanded={aberta === codigo} onclick={() => alternar(codigo)}>
                <span class="nome" class:riscado={itemForaDaCargaAtiva(item)}>{tituloLimpoDemanda(item.titulo)}</span>
                <span class="prazo" class:vencido={!itemForaDaCargaAtiva(item) && semData(item)}>{prazo(item)}</span>
                <span class="quem">{codigo}, {item.responsavel.trim() ? primeiroNome(item.responsavel) : 'sem responsável'}{itemForaDaCargaAtiva(item) ? `, ${ROTULOS_SITUACAO_ITEM[situacaoDoItem(item)].toLowerCase()}` : ''}</span>
              </button>
              {#if aberta === codigo}
                <div class="campos">
                  <label>Prazo
                    <input type="date" value={item.vencimento ?? ''} onchange={(e) => mudarPrazo(codigo, e.currentTarget.value)} onblur={salvarJa} />
                  </label>
                  <label>Responsável
                    <select value={item.responsavel} onchange={(e) => aoMudar(codigo, { responsavel: e.currentTarget.value }, `${codigo} com ${primeiroNome(e.currentTarget.value)}`)}>
                      {#if !responsaveis.includes(item.responsavel)}<option value={item.responsavel}>{item.responsavel || 'Sem responsável'}</option>{/if}
                      {#each responsaveis as nome (nome)}<option value={nome}>{nome}</option>{/each}
                    </select>
                  </label>
                  <label>Situação
                    <select
                      value={situacaoDoItem(item)}
                      onchange={(e) =>
                      {
                        const situacao = e.currentTarget.value as SituacaoItemDossie;
                        aoMudar(codigo, { situacao, concluida: situacao === 'concluida' }, `${codigo}: ${ROTULOS_SITUACAO_ITEM[situacao].toLowerCase()}`);
                      }}
                    >
                      {#each ORDEM_SITUACOES_ITEM as situacao (situacao)}<option value={situacao}>{ROTULOS_SITUACAO_ITEM[situacao]}</option>{/each}
                    </select>
                  </label>
                  <label>Horas
                    <input type="number" min="0.5" step="0.5" value={item.horasNominais ?? ''} oninput={(e) => mudarHoras(codigo, e.currentTarget.value)} onblur={salvarJa} />
                  </label>
                  <label class="largo">Título
                    <input type="text" value={item.titulo} oninput={(e) => mudarTitulo(codigo, e.currentTarget.value)} onblur={salvarJa} />
                  </label>
                </div>
              {/if}
            </li>
          {/if}
        {/each}
      </ul>
    </section>
  {:else}
    <p class="situacao">Nenhuma tarefa com esse texto.</p>
  {/each}
</div>

<style>
  .ajustes
  {
    display: grid;
    gap: var(--space-12);
    align-content: start;
  }

  .situacao
  {
    margin: 0;
    color: var(--color-ink);
    font-size: var(--font-size-label);
  }

  input,
  select
  {
    box-sizing: border-box;
    width: 100%;
    min-width: 0;
    min-height: var(--size-control);
  }

  h3
  {
    margin: 0;
    padding-bottom: var(--space-4);
    border-bottom: 1px solid var(--color-line-strong);
    color: var(--color-muted);
    font-family: var(--font-ui);
    font-size: var(--font-size-label);
    font-weight: 600;
  }

  ul
  {
    margin: 0;
    padding: 0;
    list-style: none;
  }

  li { border-bottom: 1px solid var(--color-line); }

  .linha
  {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    gap: 0 var(--space-12);
    width: 100%;
    min-height: var(--space-40);
    padding: var(--space-8) 0;
    border: 0;
    background: transparent;
    color: var(--color-ink);
    font-family: var(--font-ui);
    font-size: var(--font-size-label);
    text-align: left;
    cursor: pointer;
  }

  .linha:hover { background: var(--color-hover); }

  .linha:focus-visible
  {
    outline: 2px solid var(--color-accent);
    outline-offset: -2px;
  }

  .nome
  {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .linha[aria-expanded='true'] .nome { white-space: normal; }

  .riscado
  {
    color: var(--color-muted);
    text-decoration: line-through;
  }

  .prazo { font-variant-numeric: tabular-nums; }

  .vencido
  {
    color: var(--color-danger);
    font-weight: 600;
  }

  .quem
  {
    grid-column: 1 / -1;
    color: var(--color-muted);
  }

  .campos
  {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: var(--space-8);
    padding: var(--space-4) 0 var(--space-16);
  }

  .campos label
  {
    display: grid;
    gap: var(--space-4);
    min-width: 0;
  }

  .largo { grid-column: 1 / -1; }

  @media (width <= 640px)
  {
    input,
    select { min-height: var(--space-40); }
  }
</style>
