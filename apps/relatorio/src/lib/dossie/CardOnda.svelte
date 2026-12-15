<script lang="ts">
  import { ORDEM_ONDAS_EXECUTIVAS, type OndaExecutiva } from './pdfVetorial/ondas.ts';
  import { classificarComplexidade, classificarPrioridade } from './agenteDecisao.ts';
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
  import { Icon, IconButton } from '../ui/index.ts';
  import { motivoLimpoCard, tituloLimpoDemanda } from './guiaDossie.ts';

  let {
    item,
    fatorMargem,
    responsaveis,
    idx = 0,
    aoMover,
    aoTrocarResponsavel,
    aoMudarHoras,
    aoMudarPrioridade,
    aoMudarComplexidade,
    aoMudarSituacao,
  }: {
    item: ItemDossie;
    fatorMargem: number;
    idx?: number;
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
  let editandoHoras = $state(false);
  let rascunhoHoras = $state('');

  const situacao = $derived(situacaoDoItem(item));
  const prio = $derived(classificarPrioridade(item));
  const comp = $derived(classificarComplexidade(item));
  const motivo = $derived(motivoLimpoCard(item.motivoAlocacao)
    ?? (item.bloqueioExterno ? 'Bloqueio externo'
      : item.compromissoDezembro ? 'Compromisso DEZ/26'
        : /teto|excedente/i.test(item.notaDecisao ?? '') ? 'Movido por teto P85'
          : ['critica', 'alta'].includes(prio) ? 'Prioridade' : 'Capacidade livre'));
  const fmt = (valor: number): string => valor.toLocaleString('pt-BR', { maximumFractionDigits: 1 });
  const horaDemanda = $derived(item.horasNominais ?? 0);
  const horaProjecao = $derived(Math.round(horaDemanda * fatorMargem * 10) / 10);

  function iniciarEdicaoHoras(): void
  {
    editandoHoras = true;
    rascunhoHoras = String(horaDemanda || 1);
  }

  function confirmarHoras(): void
  {
    const valor = Number(String(rascunhoHoras).replace(',', '.'));
    editandoHoras = false;
    if (!Number.isFinite(valor) || valor < 0.5 || valor > 80) return;
    const ajustado = Math.round(valor * 10) / 10;
    if (ajustado === horaDemanda) return;
    aoMudarHoras(item, ajustado);
  }

  function focarAoMontar(node: HTMLInputElement): void
  {
    node.focus();
    node.select();
  }
</script>

<li class="card-onda" class:concluida={situacao === 'concluida'} data-prioridade={prio}>
  <div class="linha-card">
    <strong class="codigo">{item.codigo}</strong>
    <button
      type="button"
      class="titulo-card"
      class:aberto
      aria-expanded={aberto ? 'true' : 'false'}
      onclick={() => (aberto = !aberto)}
    >
      {tituloLimpoDemanda(item.titulo)}
    </button>
    {#if editandoHoras}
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
        onblur={() => confirmarHoras()}
        onkeydown={(e) =>
        {
          if (e.key === 'Enter') confirmarHoras();
          else if (e.key === 'Escape') editandoHoras = false;
        }}
      />
    {:else}
      <button
        type="button"
        class="btn-horas"
        aria-label={`Editar horas de ${item.codigo}: ${fmt(horaDemanda)} horas`}
        title={situacao === 'concluida' ? 'Concluída (clique para ajustar horas)' : `${fmt(horaDemanda)}h na demanda · ${fmt(horaProjecao)}h projetadas (clique para editar)`}
        onclick={() => iniciarEdicaoHoras()}
      >
        {situacao === 'concluida' ? '0h' : `${fmt(horaDemanda)}h`}
      </button>
    {/if}
  </div>
  {#if aberto}
    <p class="descricao">{tituloLimpoDemanda(item.titulo)}{item.modulo ? ` · ${item.modulo}` : ''}</p>
  {/if}
  <div class="campos-card">
    <span class="texto-motivo" title={motivo}>{motivo}</span>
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
    <div class="setas-card">
      {#if aoMover}
        <IconButton label={`Mover ${item.codigo} uma onda antes`} size="compact" variant="ghost" disabled={idx <= 0} onclick={() => aoMover(item, ORDEM_ONDAS_EXECUTIVAS[Math.max(0, idx - 1)]!)}>
          {#snippet icon()}<Icon name="arrowLeft" />{/snippet}
        </IconButton>
        <IconButton label={`Mover ${item.codigo} uma onda depois`} size="compact" variant="ghost" disabled={idx >= ORDEM_ONDAS_EXECUTIVAS.length - 1} onclick={() => aoMover(item, ORDEM_ONDAS_EXECUTIVAS[Math.min(ORDEM_ONDAS_EXECUTIVAS.length - 1, idx + 1)]!)}>
          {#snippet icon()}<Icon name="arrowRight" />{/snippet}
        </IconButton>
      {/if}
    </div>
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
      class="select-controle"
      aria-label={`Responsável de ${item.codigo}`}
      value={ehParaTodos(item.responsavel) ? RESPONSAVEL_TODOS : item.responsavel}
      onchange={(e) => aoTrocarResponsavel(item, (e.currentTarget as HTMLSelectElement).value)}
    >
      <option value="">Sem dono</option>
      <option value={RESPONSAVEL_TODOS}>Todos</option>
      {#each responsaveis as nome (nome)}<option value={nome}>{nome.split(' ')[0]}</option>{/each}
    </select>
  </div>
</li>

<style>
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
    container-type: inline-size;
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
  .setas-card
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
    margin-right: calc(-1 * var(--space-4));
    min-width: var(--size-control);
    min-height: var(--size-control);
    padding: 0 var(--space-4);
    text-align: right;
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
  .card-onda.concluida .texto-motivo,
  .card-onda.concluida .select-meta
  {
    opacity: 0.48;
  }

  .card-onda.concluida .codigo,
  .card-onda.concluida .titulo-card,
  .card-onda.concluida .descricao
  {
    text-decoration: line-through;
  }

  .campos-card
  {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    align-items: center;
    gap: var(--space-4);
  }

  .texto-motivo
  {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-family: var(--font-ui);
    font-size: var(--font-size-2xs);
    color: var(--color-muted);
  }

  .select-meta,
  .select-controle
  {
    width: 100%;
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

  .setas-card :global(button)
  {
    min-width: var(--size-control);
    min-height: var(--size-control);
  }

  @container (width < 280px)
  {
    .campos-card { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    .texto-motivo,
    .setas-card { grid-column: 1 / -1; }
    .setas-card:empty { display: none; }
  }
</style>
