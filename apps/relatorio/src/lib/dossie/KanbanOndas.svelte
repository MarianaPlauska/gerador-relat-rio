<script lang="ts">
  import { resumirOndas, ROTULOS_ONDA_EXECUTIVA, ORDEM_ONDAS_EXECUTIVAS, type OndaExecutiva } from './pdfVetorial/ondas.ts';
  import { classificarComplexidade, classificarPrioridade } from './agenteDecisao.ts';
  import {
    ORDEM_SITUACOES_ITEM,
    ROTULOS_COMPLEXIDADE,
    ROTULOS_PRIORIDADE,
    ROTULOS_SITUACAO_ITEM,
    situacaoDoItem,
    type DossieVivo,
    type ItemDossie,
    type NivelComplexidade,
    type NivelPrioridade,
    type SituacaoItemDossie,
  } from './typesDossie.ts';
  import { Icon, IconButton } from '../ui/index.ts';
  import { motivoLimpoCard, tituloLimpoDemanda } from './guiaDossie.ts';

  let {
    dossie,
    responsaveis,
    aoMover,
    aoTrocarResponsavel,
    aoMudarHoras,
    aoMudarPrioridade,
    aoMudarComplexidade,
    aoMudarSituacao,
    consulta = '',
  }: {
    dossie: DossieVivo;
    responsaveis: string[];
    aoMover: (item: ItemDossie, onda: OndaExecutiva) => void;
    aoTrocarResponsavel: (item: ItemDossie, nome: string) => void;
    aoMudarHoras: (item: ItemDossie, horas: number) => void;
    aoMudarPrioridade: (item: ItemDossie, prioridade: NivelPrioridade) => void;
    aoMudarComplexidade: (item: ItemDossie, complexidade: NivelComplexidade) => void;
    aoMudarSituacao: (item: ItemDossie, situacao: SituacaoItemDossie) => void;
    consulta?: string;
  } = $props();

  const PRIORIDADES: NivelPrioridade[] = ['critica', 'alta', 'normal', 'baixa'];
  const COMPLEXIDADES: NivelComplexidade[] = ['alta', 'media', 'baixa'];

  let abertos = $state<Record<string, boolean>>({});
  let editandoHoras = $state<string | undefined>(undefined);
  let rascunhoHoras = $state('');

  const resumo = $derived(resumirOndas(dossie));
  const motivo = (item: ItemDossie): string => motivoLimpoCard(item.motivoAlocacao)
    ?? (item.bloqueioExterno ? 'Bloqueio externo'
      : item.compromissoDezembro ? 'Compromisso DEZ/26'
        : /teto|excedente/i.test(item.notaDecisao ?? '') ? 'Movido por teto P85'
          : ['critica', 'alta'].includes(classificarPrioridade(item)) ? 'Prioridade' : 'Capacidade livre');
  const fmt = (valor: number): string => valor.toLocaleString('pt-BR', { maximumFractionDigits: 1 });
  const horaDemanda = (item: ItemDossie): number => item.horasNominais ?? 0;
  const horaProjecao = (item: ItemDossie): number => Math.round(horaDemanda(item) * dossie.parametros.fatorMargem * 10) / 10;
  const termo = $derived(consulta.trim().toLocaleLowerCase('pt-BR'));
  const visivel = (item: ItemDossie): boolean => !termo || `${item.codigo} ${item.titulo} ${item.modulo} ${item.notaDecisao ?? ''}`.toLocaleLowerCase('pt-BR').includes(termo);

  function iniciarEdicaoHoras(item: ItemDossie): void
  {
    editandoHoras = item.codigo;
    rascunhoHoras = String(horaDemanda(item) || 1);
  }

  function confirmarHoras(item: ItemDossie): void
  {
    const valor = Number(String(rascunhoHoras).replace(',', '.'));
    editandoHoras = undefined;
    if (!Number.isFinite(valor) || valor < 0.5 || valor > 80) return;
    const ajustado = Math.round(valor * 10) / 10;
    if (ajustado === horaDemanda(item)) return;
    aoMudarHoras(item, ajustado);
  }

  function focarAoMontar(node: HTMLInputElement): void
  {
    node.focus();
    node.select();
  }
</script>

<section class="kanban-ondas" aria-label="Alocação por janela de entrega">
  {#each resumo as coluna (coluna.onda)}
    {@const idx = ORDEM_ONDAS_EXECUTIVAS.indexOf(coluna.onda)}
    <section class="coluna-onda" aria-label={ROTULOS_ONDA_EXECUTIVA[coluna.onda]}>
      <header class="cabecalho-onda">
        <h2>{ROTULOS_ONDA_EXECUTIVA[coluna.onda]}</h2>
        <p>{coluna.janela.diasUteis} d.u. · {coluna.ocupacaoPct}% · teto {coluna.tetoSeguro}</p>
      </header>
      <ul class="lista-cards">
        {#each coluna.itens.filter(visivel) as item (item.codigo)}
          {@const situacao = situacaoDoItem(item)}
          {@const prio = classificarPrioridade(item)}
          {@const comp = classificarComplexidade(item)}
          <li class="card-onda" class:concluida={situacao === 'concluida'} data-prioridade={prio}>
            <div class="linha-card">
              <strong class="codigo">{item.codigo}</strong>
              <button
                type="button"
                class="titulo-card"
                class:aberto={abertos[item.codigo]}
                aria-expanded={abertos[item.codigo] ? 'true' : 'false'}
                onclick={() => (abertos[item.codigo] = !abertos[item.codigo])}
              >
                {tituloLimpoDemanda(item.titulo)}
              </button>
              {#if editandoHoras === item.codigo}
                <input
                  use:focarAoMontar
                  class="input-horas"
                  type="number"
                  min="0.5"
                  max="80"
                  step="0.5"
                  aria-label={`Horas nominais de ${item.codigo}`}
                  value={rascunhoHoras}
                  oninput={(e) => (rascunhoHoras = (e.currentTarget as HTMLInputElement).value)}
                  onblur={() => confirmarHoras(item)}
                  onkeydown={(e) =>
                  {
                    if (e.key === 'Enter') confirmarHoras(item);
                    else if (e.key === 'Escape') editandoHoras = undefined;
                  }}
                />
              {:else}
                <button
                  type="button"
                  class="btn-horas"
                  aria-label={`Editar horas de ${item.codigo}: ${fmt(horaDemanda(item))} horas`}
                  title={situacao === 'concluida' ? 'Concluída (clique para ajustar horas)' : `${fmt(horaDemanda(item))}h na demanda · ${fmt(horaProjecao(item))}h projetadas (clique para editar)`}
                  onclick={() => iniciarEdicaoHoras(item)}
                >
                  {situacao === 'concluida' ? '0h' : `${fmt(horaDemanda(item))}h`}
                </button>
              {/if}
            </div>
            {#if abertos[item.codigo]}
              <p class="descricao">{tituloLimpoDemanda(item.titulo)}{item.modulo ? ` · ${item.modulo}` : ''}</p>
            {/if}
            <div class="linha-motivo">
              <span class="texto-motivo">{motivo(item)}</span>
              <div class="classificadores">
                <select
                  class="select-meta select-prioridade"
                  data-prioridade={prio}
                  aria-label={`Prioridade de ${item.codigo}`}
                  title="Prioridade da demanda"
                  value={prio}
                  onchange={(e) => aoMudarPrioridade(item, (e.currentTarget as HTMLSelectElement).value as NivelPrioridade)}
                >
                  {#each PRIORIDADES as nivel (nivel)}
                    <option value={nivel}>{ROTULOS_PRIORIDADE[nivel]}</option>
                  {/each}
                </select>
                <select
                  class="select-meta select-complexidade"
                  aria-label={`Complexidade de ${item.codigo}`}
                  title="Complexidade da demanda"
                  value={comp}
                  onchange={(e) => aoMudarComplexidade(item, (e.currentTarget as HTMLSelectElement).value as NivelComplexidade)}
                >
                  {#each COMPLEXIDADES as nivel (nivel)}
                    <option value={nivel}>Comp. {ROTULOS_COMPLEXIDADE[nivel]}</option>
                  {/each}
                </select>
              </div>
            </div>
            <div class="controles-card">
              <IconButton label={`Mover ${item.codigo} uma onda antes`} size="compact" variant="ghost" disabled={idx <= 0} onclick={() => aoMover(item, ORDEM_ONDAS_EXECUTIVAS[Math.max(0, idx - 1)]!)}>
                {#snippet icon()}<Icon name="arrowLeft" />{/snippet}
              </IconButton>
              <IconButton label={`Mover ${item.codigo} uma onda depois`} size="compact" variant="ghost" disabled={idx >= ORDEM_ONDAS_EXECUTIVAS.length - 1} onclick={() => aoMover(item, ORDEM_ONDAS_EXECUTIVAS[Math.min(ORDEM_ONDAS_EXECUTIVAS.length - 1, idx + 1)]!)}>
                {#snippet icon()}<Icon name="arrowRight" />{/snippet}
              </IconButton>
              <select
                class="select-controle"
                aria-label={`Situação de ${item.codigo}`}
                value={situacao}
                onchange={(e) => aoMudarSituacao(item, (e.currentTarget as HTMLSelectElement).value as SituacaoItemDossie)}
              >
                {#each ORDEM_SITUACOES_ITEM as est (est)}
                  <option value={est}>{ROTULOS_SITUACAO_ITEM[est]}</option>
                {/each}
              </select>
              <select
                class="select-controle select-dono"
                aria-label={`Responsável de ${item.codigo}`}
                value={item.responsavel}
                onchange={(e) => aoTrocarResponsavel(item, (e.currentTarget as HTMLSelectElement).value)}
              >
                <option value="">Sem dono</option>
                {#each responsaveis as nome (nome)}<option value={nome}>{nome.split(' ')[0]}</option>{/each}
              </select>
            </div>
          </li>
        {:else}
          <li class="vazio">Sem demandas.</li>
        {/each}
      </ul>
    </section>
  {/each}
</section>

<style>
  .kanban-ondas
  {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: var(--space-12);
    width: 100%;
    min-width: 0;
  }

  .coluna-onda
  {
    min-width: 0;
    border-left: 1px solid var(--color-line);
  }

  .cabecalho-onda
  {
    padding: 0 var(--space-8) var(--space-8);
    border-bottom: 1px solid var(--color-line-strong);
  }

  .cabecalho-onda h2
  {
    margin: 0;
    font-family: var(--font-display);
    font-size: var(--font-size-md);
    font-weight: 600;
    color: var(--color-ink);
  }

  .cabecalho-onda p
  {
    margin: var(--space-4) 0 0;
    font-family: var(--font-mono);
    font-size: var(--font-size-2xs);
    font-variant-numeric: tabular-nums;
    color: var(--color-muted);
    white-space: nowrap;
  }

  .lista-cards
  {
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
    margin: 0;
    padding: var(--space-4);
    list-style: none;
  }

  .card-onda
  {
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
    min-width: 0;
    padding: var(--space-8) var(--space-8);
    border-left: var(--size-filete) solid var(--color-line);
    border-bottom: 1px solid var(--color-line);
    overflow: hidden;
  }

  .card-onda[data-prioridade='critica'] { border-left-color: var(--color-danger); }
  .card-onda[data-prioridade='alta'] { border-left-color: var(--color-warn); }
  .card-onda[data-prioridade='normal'] { border-left-color: var(--color-accent); }
  .card-onda[data-prioridade='baixa'] { border-left-color: var(--color-line); }

  .card-onda.concluida
  {
    background: var(--color-hover);
  }

  .linha-card,
  .linha-motivo,
  .controles-card
  {
    display: flex;
    align-items: center;
    gap: var(--space-4);
    min-width: 0;
  }

  .codigo
  {
    flex: none;
    font-family: var(--font-mono);
    font-size: var(--font-size-2xs);
    font-weight: 600;
    color: var(--color-ink);
  }

  .titulo-card
  {
    flex: 1 1 auto;
    overflow: hidden;
    min-width: 0;
    min-height: var(--size-control);
    padding: 0;
    border: 0;
    background: transparent;
    font-family: var(--font-ui);
    font-size: var(--font-size-xs);
    color: var(--color-muted);
    text-align: left;
    text-overflow: ellipsis;
    white-space: nowrap;
    cursor: pointer;
  }

  .titulo-card.aberto,
  .descricao
  {
    overflow: visible;
    white-space: normal;
    text-overflow: unset;
  }

  .btn-horas
  {
    flex: none;
    margin-left: auto;
    min-width: var(--size-control);
    min-height: var(--size-control);
    padding: 0 var(--space-8);
    border: 1px solid transparent;
    border-radius: var(--radius-control);
    background: transparent;
    color: var(--color-ink);
    font-family: var(--font-mono);
    font-size: var(--font-size-xs);
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    cursor: pointer;
  }

  .btn-horas:hover
  {
    border-color: var(--color-line-strong);
    background: var(--color-field);
  }

  .btn-horas:focus-visible,
  .input-horas:focus-visible,
  .select-meta:focus-visible,
  .select-controle:focus-visible
  {
    outline: none;
    box-shadow: var(--shadow-focus);
  }

  .input-horas
  {
    flex: none;
    margin-left: auto;
    width: 64px;
    min-height: var(--size-control);
    padding: 0 var(--space-4);
    border: 1px solid var(--color-accent);
    border-radius: var(--radius-control);
    background: var(--color-field);
    color: var(--color-ink);
    font-family: var(--font-mono);
    font-size: var(--font-size-xs);
    font-variant-numeric: tabular-nums;
    text-align: right;
  }

  .descricao
  {
    margin: 0;
    padding: var(--space-4) 0;
    max-width: 100%;
    font-family: var(--font-ui);
    font-size: var(--font-size-xs);
    line-height: 1.45;
    color: var(--color-ink);
    overflow-wrap: anywhere;
  }

  .card-onda.concluida .linha-card,
  .card-onda.concluida .descricao,
  .card-onda.concluida .linha-motivo
  {
    opacity: 0.48;
  }

  .card-onda.concluida .codigo,
  .card-onda.concluida .titulo-card,
  .card-onda.concluida .descricao
  {
    text-decoration: line-through;
  }

  .linha-motivo
  {
    flex-wrap: wrap;
    justify-content: space-between;
    font-family: var(--font-ui);
    font-size: var(--font-size-2xs);
    color: var(--color-muted);
  }

  .texto-motivo
  {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    min-width: 0;
    flex: 1 1 80px;
  }

  .classificadores
  {
    display: inline-flex;
    align-items: center;
    gap: var(--space-4);
    flex: none;
  }

  .select-meta,
  .select-controle
  {
    min-width: 0;
    min-height: var(--size-control);
    padding: 0 var(--space-4);
    border: 1px solid var(--color-line);
    border-radius: var(--radius-control);
    background: var(--color-field);
    color: var(--color-ink);
    font-family: var(--font-ui);
    font-size: var(--font-size-2xs);
    cursor: pointer;
  }

  .select-prioridade
  {
    font-family: var(--font-mono);
    font-weight: 600;
  }

  .select-prioridade[data-prioridade='critica']
  {
    color: var(--color-danger);
    border-color: var(--color-danger);
  }

  .select-prioridade[data-prioridade='alta']
  {
    color: var(--color-warn);
    border-color: var(--color-warn);
  }

  .select-prioridade[data-prioridade='normal']
  {
    color: var(--color-accent);
  }

  .select-prioridade[data-prioridade='baixa']
  {
    color: var(--color-muted);
  }

  .select-complexidade
  {
    color: var(--color-muted);
  }

  .controles-card
  {
    flex-wrap: wrap;
  }

  .controles-card :global(button)
  {
    min-width: var(--size-control);
    min-height: var(--size-control);
  }

  .select-dono
  {
    margin-left: auto;
  }

  .vazio
  {
    padding: var(--space-8);
    font-family: var(--font-ui);
    font-size: var(--font-size-xs);
    color: var(--color-faint);
  }

  @media (width <= 1024px)
  {
    .kanban-ondas { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  }

  @media (width <= 640px)
  {
    .kanban-ondas { grid-template-columns: 1fr; }
    .cabecalho-onda p { white-space: normal; }
  }
</style>
