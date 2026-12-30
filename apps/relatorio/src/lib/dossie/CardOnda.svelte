<script lang="ts">
  import { ORDEM_ONDAS_EXECUTIVAS, type OndaExecutiva } from './pdfVetorial/ondas.ts';
  import { classificarComplexidade, classificarPrioridade } from './agenteDecisao.ts';
  import type { PeriodoDossie } from './periodoDossie.ts';
  import {
    ehParaTodos,
    ORDEM_SITUACOES_ITEM,
    RESPONSAVEL_TODOS,
    ROTULOS_COMPLEXIDADE,
    ROTULOS_PRIORIDADE,
    ROTULOS_SITUACAO_ITEM,
    situacaoDoItem,
    type ItemDossie,
    type NivelComplexidade,
    type NivelPrioridade,
    type SituacaoItemDossie,
  } from './typesDossie.ts';
  import { Icon } from '../ui/index.ts';
  import { motivoLimpoCard, tituloLimpoDemanda } from './guiaDossie.ts';

  let {
    item,
    periodo,
    rotulosOnda,
    fatorMargem,
    responsaveis,
    onda,
    aoMover,
    aoArrastar,
    aoTrocarResponsavel,
    aoMudarHoras,
    aoMudarPrioridade,
    aoMudarComplexidade,
    aoMudarSituacao,
  }: {
    item: ItemDossie;
    periodo: PeriodoDossie;
    rotulosOnda: Record<OndaExecutiva, string>;
    fatorMargem: number;
    onda?: OndaExecutiva;
    aoArrastar?: (item: ItemDossie | undefined) => void;
    aoMover?: (item: ItemDossie, onda: OndaExecutiva) => void;
    responsaveis: string[];
    aoTrocarResponsavel: (item: ItemDossie, nome: string) => void;
    aoMudarHoras: (item: ItemDossie, horas: number) => void;
    aoMudarPrioridade: (item: ItemDossie, prioridade: NivelPrioridade) => void;
    aoMudarComplexidade: (item: ItemDossie, complexidade: NivelComplexidade) => void;
    aoMudarSituacao: (item: ItemDossie, situacao: SituacaoItemDossie) => void;
  } = $props();

  const PRIORIDADES: NivelPrioridade[] = ['critica', 'alta', 'normal', 'baixa'];
  const COMPLEXIDADES: NivelComplexidade[] = ['alta', 'media', 'baixa'];

  let aberto = $state(false);

  const situacao = $derived(situacaoDoItem(item));
  const prio = $derived(classificarPrioridade(item));
  const comp = $derived(classificarComplexidade(item));
  const motivo = $derived(motivoLimpoCard(item.motivoAlocacao)
    ?? (item.bloqueioExterno ? 'Bloqueio externo'
      : item.compromissoDezembro ? `Compromisso ${periodo.selo}`
        : /teto|excedente/i.test(item.notaDecisao ?? '') ? 'Movido por teto P85'
          : ['critica', 'alta'].includes(prio) ? 'Prioridade' : 'Capacidade livre'));
  const fmt = (valor: number): string => valor.toLocaleString('pt-BR', { maximumFractionDigits: 1 });
  const horaDemanda = $derived(item.horasNominais ?? 0);
  const horaProjecao = $derived(Math.round(horaDemanda * fatorMargem * 10) / 10);

  const dono = $derived(ehParaTodos(item.responsavel) ? 'Todos' : item.responsavel?.split(' ')[0] || 'Sem dono');

  function confirmarHoras(texto: string): void
  {
    const valor = Number(texto.replace(',', '.'));
    if (!Number.isFinite(valor) || valor < 0.5 || valor > 80) return;
    const ajustado = Math.round(valor * 10) / 10;
    if (ajustado !== horaDemanda) aoMudarHoras(item, ajustado);
  }
</script>

<li
  class="card-onda"
  class:concluida={situacao === 'concluida'}
  data-prioridade={prio}
  draggable={aoArrastar && !aberto ? 'true' : undefined}
  ondragstart={(e) =>
  {
    e.dataTransfer?.setData('text/plain', item.codigo);
    if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move';
    aoArrastar?.(item);
  }}
  ondragend={() => aoArrastar?.(undefined)}
>
  <button
    type="button"
    class="titulo-card"
    class:aberto
    aria-expanded={aberto ? 'true' : 'false'}
    onclick={() => (aberto = !aberto)}
  >
    <span>{tituloLimpoDemanda(item.titulo)}</span>
    <Icon name="chevron" />
  </button>
  <p class="apoio">
    <span class="codigo">{item.codigo}</span>
    <span>{dono}</span>
    <span>{situacao === 'concluida' ? 'Concluída' : `${fmt(horaDemanda)}h`}</span>
    {#if situacao !== 'concluida' && ['critica', 'alta'].includes(prio)}<span class="prioridade">{ROTULOS_PRIORIDADE[prio]}</span>{/if}
  </p>
  {#if aoMover}
    <label class="mover">
      <span>Janela</span>
      <select
        aria-label={`Janela de ${item.codigo}`}
        value={onda}
        onchange={(e) => aoMover(item, (e.currentTarget as HTMLSelectElement).value as OndaExecutiva)}
      >
        {#each ORDEM_ONDAS_EXECUTIVAS as opcao (opcao)}
          <option value={opcao}>{rotulosOnda[opcao]}</option>
        {/each}
      </select>
    </label>
  {/if}
  {#if aberto}
    <div class="detalhes">
      <p class="descricao">{motivo}{item.modulo ? ` · ${item.modulo}` : ''}{situacao === 'concluida' ? '' : ` · ${fmt(horaProjecao)}h com margem`}</p>
      <label class="inteiro">Responsável
        <select
          aria-label={`Responsável de ${item.codigo}`}
          value={ehParaTodos(item.responsavel) ? RESPONSAVEL_TODOS : item.responsavel}
          onchange={(e) => aoTrocarResponsavel(item, (e.currentTarget as HTMLSelectElement).value)}
        >
          <option value="">Sem dono</option>
          <option value={RESPONSAVEL_TODOS}>Todos</option>
          {#each responsaveis as nome (nome)}<option value={nome}>{nome}</option>{/each}
        </select>
      </label>
      <label>Horas
        <input
          type="number"
          min="0.5"
          max="80"
          step="0.5"
          aria-label={`Horas nominais de ${item.codigo}`}
          value={horaDemanda || ''}
          onchange={(e) => confirmarHoras((e.currentTarget as HTMLInputElement).value)}
        />
      </label>
      <label>Situação
        <select
          aria-label={`Situação de ${item.codigo}`}
          value={situacao}
          onchange={(e) => aoMudarSituacao(item, (e.currentTarget as HTMLSelectElement).value as SituacaoItemDossie)}
        >
          {#each ORDEM_SITUACOES_ITEM as est (est)}
            <option value={est}>{ROTULOS_SITUACAO_ITEM[est]}</option>
          {/each}
        </select>
      </label>
      <label>Prioridade
        <select
          aria-label={`Prioridade de ${item.codigo}`}
          value={prio}
          onchange={(e) => aoMudarPrioridade(item, (e.currentTarget as HTMLSelectElement).value as NivelPrioridade)}
        >
          {#each PRIORIDADES as nivel (nivel)}
            <option value={nivel}>{ROTULOS_PRIORIDADE[nivel]}</option>
          {/each}
        </select>
      </label>
      <label>Complexidade
        <select
          aria-label={`Complexidade de ${item.codigo}`}
          value={comp}
          onchange={(e) => aoMudarComplexidade(item, (e.currentTarget as HTMLSelectElement).value as NivelComplexidade)}
        >
          {#each COMPLEXIDADES as nivel (nivel)}
            <option value={nivel}>{ROTULOS_COMPLEXIDADE[nivel]}</option>
          {/each}
        </select>
      </label>
    </div>
  {/if}
</li>

<style>
  .card-onda
  {
    display: grid;
    gap: var(--space-4);
    min-width: 0;
    padding: var(--space-8);
    border-left: var(--size-filete) solid var(--color-line);
    border-bottom: 1px solid var(--color-line);
    font-family: var(--font-ui);
    font-size: var(--font-size-label);
  }

  .card-onda[draggable='true'] { cursor: grab; }
  .card-onda[data-prioridade='critica'] { border-left-color: var(--color-danger); }
  .card-onda[data-prioridade='alta'] { border-left-color: var(--color-warn); }
  .card-onda[data-prioridade='normal'] { border-left-color: var(--color-accent); }

  .titulo-card
  {
    display: grid;
    grid-template-columns: minmax(0, 1fr) var(--space-16);
    align-items: start;
    gap: var(--space-8);
    width: 100%;
    min-height: 36px;
    padding: var(--space-4) 0;
    border: 0;
    background: transparent;
    color: var(--color-ink);
    font-family: var(--font-ui);
    font-size: var(--font-size-label);
    font-weight: 600;
    line-height: 1.35;
    text-align: left;
    cursor: pointer;
  }

  .titulo-card span
  {
    display: -webkit-box;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
    overflow-wrap: anywhere;
  }

  .titulo-card.aberto span { display: block; }
  .titulo-card :global(svg) { color: var(--color-muted); }
  .titulo-card.aberto :global(svg) { transform: rotate(180deg); }

  .apoio
  {
    display: flex;
    flex-wrap: wrap;
    gap: 0 var(--space-12);
    margin: 0;
    color: var(--color-muted);
    font-variant-numeric: tabular-nums;
  }

  .codigo { font-family: var(--font-mono); font-size: var(--font-size-sm); }
  .prioridade { color: var(--color-warn); }
  .card-onda[data-prioridade='critica'] .prioridade { color: var(--color-danger); }

  .mover
  {
    display: grid;
    grid-template-columns: max-content minmax(0, 1fr);
    align-items: center;
    gap: var(--space-8);
    color: var(--color-muted);
  }

  .detalhes
  {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(112px, 1fr));
    gap: var(--space-8);
    padding: var(--space-8) 0;
    border-top: 1px solid var(--color-line);
  }

  .detalhes label { display: grid; gap: var(--space-4); min-width: 0; color: var(--color-muted); }
  .inteiro { grid-column: 1 / -1; }
  .descricao { grid-column: 1 / -1; margin: 0; line-height: 1.45; overflow-wrap: anywhere; }

  select,
  input
  {
    box-sizing: border-box;
    width: 100%;
    min-width: 0;
    min-height: 36px;
    padding: 0 var(--space-8);
    border: 1px solid var(--color-line);
    border-radius: var(--radius-control);
    background: var(--color-field);
    color: var(--color-ink);
    font-family: var(--font-ui);
    font-size: var(--font-size-label);
    font-variant-numeric: tabular-nums;
  }

  select:focus-visible,
  input:focus-visible,
  .titulo-card:focus-visible
  {
    outline: none;
    box-shadow: var(--shadow-focus);
  }

  .card-onda.concluida .titulo-card span,
  .card-onda.concluida .codigo
  {
    color: var(--color-muted);
    text-decoration: line-through;
  }

  @media (width <= 640px)
  {
    select,
    input,
    .titulo-card { min-height: 40px; }
  }
</style>
