<script lang="ts">
  import { resumirOndas, ROTULOS_ONDA_EXECUTIVA, ORDEM_ONDAS_EXECUTIVAS, type OndaExecutiva } from './pdfVetorial/ondas.ts';
  import { classificarPrioridade } from './agenteDecisao.ts';
  import { ROTULOS_PRIORIDADE, type DossieVivo, type ItemDossie } from './typesDossie.ts';
  import { Icon, IconButton } from '../ui/index.ts';
  import { iconeConclusao, motivoLimpoCard, tituloLimpoDemanda } from './guiaDossie.ts';

  let { dossie, responsaveis, aoMover, aoTrocarResponsavel, aoConcluir, consulta = '' }: {
    dossie: DossieVivo;
    responsaveis: string[];
    aoMover: (item: ItemDossie, onda: OndaExecutiva) => void;
    aoTrocarResponsavel: (item: ItemDossie, nome: string) => void;
    aoConcluir: (item: ItemDossie) => void;
    consulta?: string;
  } = $props();

  let abertos = $state<Record<string, boolean>>({});

  const resumo = $derived(resumirOndas(dossie));
  const motivo = (item: ItemDossie): string => motivoLimpoCard(item.motivoAlocacao)
    ?? (item.bloqueioExterno ? 'Bloqueio externo'
      : item.compromissoDezembro ? 'Compromisso DEZ/26'
        : /teto|excedente/i.test(item.notaDecisao ?? '') ? 'Movido por teto P85'
          : ['critica', 'alta'].includes(classificarPrioridade(item)) ? 'Prioridade' : 'Capacidade livre');
  const fmt = (valor: number): string => valor.toLocaleString('pt-BR', { maximumFractionDigits: 1 });
  const horaDemanda = (item: ItemDossie): number => item.horasNominais ?? 0;
  const horaProjecao = (item: ItemDossie): number => Math.round(horaDemanda(item) * dossie.parametros.fatorMargem * 10) / 10;
  const prioridade = (item: ItemDossie): string => ROTULOS_PRIORIDADE[classificarPrioridade(item)];
  const termo = $derived(consulta.trim().toLocaleLowerCase('pt-BR'));
  const visivel = (item: ItemDossie): boolean => !termo || `${item.codigo} ${item.titulo} ${item.modulo} ${item.notaDecisao ?? ''}`.toLocaleLowerCase('pt-BR').includes(termo);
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
          <li class="card-onda" class:concluida={item.concluida}>
            <div class="linha-card">
              <strong class="codigo">{item.codigo}</strong>
              <button type="button" class="titulo-card" class:aberto={abertos[item.codigo]} aria-expanded={abertos[item.codigo] ? 'true' : 'false'} onclick={() => (abertos[item.codigo] = !abertos[item.codigo])}>{tituloLimpoDemanda(item.titulo)}</button>
              <span class="horas" title={item.concluida ? 'Concluída' : `${fmt(horaDemanda(item))}h na demanda · ${fmt(horaProjecao(item))}h na projeção de capacidade`}>{item.concluida ? '0h' : `${fmt(horaDemanda(item))}h`}</span>
            </div>
            {#if abertos[item.codigo]}
              <p class="descricao">{tituloLimpoDemanda(item.titulo)}{item.modulo ? ` · ${item.modulo}` : ''}</p>
            {/if}
            <div class="linha-motivo">
              <span>{motivo(item)}</span>
              <span class="prioridade">{prioridade(item)}</span>
            </div>
            <div class="controles-card">
              <IconButton label={item.concluida ? `Reabrir ${item.codigo}` : `Concluir ${item.codigo}`} size="compact" variant="ghost" onclick={() => aoConcluir(item)}>
                {#snippet icon()}<Icon name={iconeConclusao(Boolean(item.concluida))} />{/snippet}
              </IconButton>
              <IconButton label={`Mover ${item.codigo} uma onda antes`} size="compact" variant="ghost" disabled={idx <= 0} onclick={() => aoMover(item, ORDEM_ONDAS_EXECUTIVAS[Math.max(0, idx - 1)]!)}>
                {#snippet icon()}<Icon name="arrowLeft" />{/snippet}
              </IconButton>
              <IconButton label={`Mover ${item.codigo} uma onda depois`} size="compact" variant="ghost" disabled={idx >= ORDEM_ONDAS_EXECUTIVAS.length - 1} onclick={() => aoMover(item, ORDEM_ONDAS_EXECUTIVAS[Math.min(ORDEM_ONDAS_EXECUTIVAS.length - 1, idx + 1)]!)}>
                {#snippet icon()}<Icon name="arrowRight" />{/snippet}
              </IconButton>
              <select aria-label={`Responsável de ${item.codigo}`} value={item.responsavel} onchange={(e) => aoTrocarResponsavel(item, (e.currentTarget as HTMLSelectElement).value)}>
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
    min-width: 0;
    padding: var(--space-4) var(--space-8);
    border-bottom: 1px solid var(--color-line);
    overflow: hidden;
  }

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

  .codigo,
  .horas,
  .prioridade
  {
    flex: none;
    font-family: var(--font-mono);
    font-size: var(--font-size-2xs);
    font-weight: 500;
    color: var(--color-muted);
  }

  .codigo
  {
    font-weight: 600;
    color: var(--color-ink);
  }

  .titulo-card
  {
    overflow: hidden;
    min-width: 0;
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

  .descricao
  {
    margin: var(--space-8) 0 0;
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

  .horas { margin-left: auto; }

  .linha-motivo
  {
    justify-content: space-between;
    padding-left: var(--space-4);
    font-family: var(--font-ui);
    font-size: var(--font-size-2xs);
    color: var(--color-muted);
  }

  .controles-card select
  {
    min-width: 0;
    height: var(--space-32);
    margin-left: auto;
    padding: 0 var(--space-4);
    border: 1px solid var(--color-line);
    border-radius: var(--radius-control);
    background: var(--color-field);
    color: var(--color-ink);
    font-family: var(--font-ui);
    font-size: var(--font-size-2xs);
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
    .controles-card :global(button)
    {
      min-width: 36px;
      min-height: 36px;
    }
  }

  @media (width <= 640px)
  {
    .kanban-ondas { grid-template-columns: 1fr; }
    .cabecalho-onda p { white-space: normal; }
  }
</style>
