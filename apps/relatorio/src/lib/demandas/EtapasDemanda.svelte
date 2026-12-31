<script lang="ts">
  import type { CardSnapshot } from '@supervisao/core';
  import { Button, Icon, IconButton, Input, Select } from '#lib/ui/index.ts';
  import type { DadosOrbis } from './crudDemandas.ts';
  import { comecarEtapa, concluirEtapa, diasRodando, editarEtapas, etapasDe, horasDaEtapa, horasReais, novaEtapa, pausarEtapa, reabrirEtapa, SEM_DATA, situacaoDaEtapa, type EtapaOrbis } from './etapas.ts';

  let {
    dados,
    card,
    projeto,
    agora,
    medidas,
    pessoas,
    leitura,
    gravar,
    concluir,
  }: {
    dados: DadosOrbis;
    card: CardSnapshot;
    projeto: string;
    agora: string;
    medidas: Map<string, number>;
    pessoas: { id: string; label: string }[];
    leitura: boolean;
    gravar: (mudar: (dados: DadosOrbis, por: string, em: string) => void) => void;
    concluir?: (() => void) | undefined;
  } = $props();

  let editando = $state('');
  let nome = $state('');
  let pessoa = $state('');
  let horas = $state('');
  let nova = $state('');

  const etapas = $derived(etapasDe(dados, card));
  const total = $derived(horasReais(dados, card.codigo, medidas));
  const prontas = $derived(etapas.every((e) => situacaoDaEtapa(e) === 'feita'));
  const horasBr = (n: number) => `${n.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}h`;
  const quando = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}${iso.length > 10 ? ` às ${iso.slice(11, 16)}` : ''}`;

  function estado(e: EtapaOrbis): string
  {
    const s = situacaoDaEtapa(e);
    if (s === 'feita') return e.feitaEm === SEM_DATA ? 'Feita antes de medir aqui' : `Feita em ${quando(e.feitaEm!)}`;
    if (s === 'rodando') return `Rodando desde ${quando(e.trechos.at(-1)!.de)}`;
    return s === 'pausada' ? 'Pausada' : 'A fazer';
  }

  const mexer = (fazer: typeof comecarEtapa, id: string) => gravar((d, por, em) => fazer(d, projeto, card.codigo, id, por, em));
  const mudarLista = (mudar: (lista: EtapaOrbis[]) => EtapaOrbis[]) => gravar((d, por, em) => editarEtapas(d, projeto, card.codigo, mudar, por, em));

  function abrir(e: EtapaOrbis)
  {
    if (editando === e.id)
    {
      editando = '';
      return;
    }
    editando = e.id;
    nome = e.nome;
    pessoa = e.pessoa ?? '';
    horas = e.horasCorrigidas !== undefined ? String(e.horasCorrigidas) : '';
  }

  function salvarEdicao(evento: SubmitEvent)
  {
    evento.preventDefault();
    const digitado = String(horas ?? '').trim();
    const n = Number(digitado.replace(',', '.'));
    const corrigida = digitado && Number.isFinite(n) && n >= 0 ? n : undefined;
    mudarLista((lista) => lista.map((e) => (e.id === editando ? { ...e, nome: nome.trim() || e.nome, pessoa: pessoa || undefined, horasCorrigidas: corrigida } : e)));
    editando = '';
  }

  function remover(e: EtapaOrbis)
  {
    if (e.trechos.length && !confirm(`Remover "${e.nome}" e as horas medidas nela?`)) return;
    mudarLista((lista) => lista.filter((outra) => outra.id !== e.id));
    editando = '';
  }

  function adicionar(evento: SubmitEvent)
  {
    evento.preventDefault();
    if (!nova.trim()) return;
    mudarLista((lista) => [...lista, novaEtapa(lista, nova)]);
    nova = '';
  }
</script>

<div class="etapas">
  <p class="total">
    {#if total !== undefined}<strong>{horasBr(total)}</strong> medidas{card.horasEstimadas ? ` de ${horasBr(card.horasEstimadas)} previstas` : ''}
    {:else}Comece uma etapa para medir a hora real.{/if}
  </p>

  <ul>
    {#each etapas as e (e.id)}
      {@const s = situacaoDaEtapa(e)}
      {@const h = horasDaEtapa(card.codigo, e, medidas)}
      {@const dias = diasRodando(e, agora.slice(0, 10))}
      <li>
        <div class="linha" class:feita={s === 'feita'}>
          <div class="texto">
            <span class="nome">{e.nome}</span>
            <span class="estado" class:rodando={s === 'rodando'}>{estado(e)}{e.pessoa ? `, ${pessoas.find((p) => p.id === e.pessoa)?.label ?? e.pessoa}` : ''}</span>
          </div>
          <span class="horas">{h !== undefined ? horasBr(h) : ''}</span>
          {#if !leitura}
            <div class="acoes">
              {#if s === 'feita'}
                <IconButton label="Reabrir {e.nome}" variant="ghost" onclick={() => mexer(reabrirEtapa, e.id)}>{#snippet icon()}<Icon name="undo" />{/snippet}</IconButton>
              {:else}
                {#if s === 'rodando'}
                  <IconButton label="Pausar {e.nome}" variant="ghost" onclick={() => mexer(pausarEtapa, e.id)}>{#snippet icon()}<Icon name="pause" />{/snippet}</IconButton>
                {:else}
                  <IconButton label="{s === 'pausada' ? 'Retomar' : 'Começar'} {e.nome}" variant="ghost" onclick={() => mexer(comecarEtapa, e.id)}>{#snippet icon()}<Icon name="play" />{/snippet}</IconButton>
                {/if}
                <IconButton label="Concluir {e.nome}" variant="ghost" onclick={() => mexer(concluirEtapa, e.id)}>{#snippet icon()}<Icon name="check" />{/snippet}</IconButton>
              {/if}
              <IconButton label="Editar {e.nome}" variant="ghost" expanded={editando === e.id} onclick={() => abrir(e)}>{#snippet icon()}<Icon name="edit" />{/snippet}</IconButton>
            </div>
          {/if}
        </div>
        {#if dias >= 2}<p class="lembrete">Está rodando há {dias} dias úteis. Se já terminou, conclua e corrija as horas.</p>{/if}
        {#if editando === e.id}
          <form class="edicao" onsubmit={salvarEdicao}>
            <Input label="Nome da etapa" bind:value={nome} />
            <Select label="Quem faz" bind:value={pessoa} options={[{ id: '', label: 'Responsável da demanda' }, ...pessoas]} />
            <Input label="Horas corrigidas" type="number" min={0} step={0.5} bind:value={horas} hint={h !== undefined && e.horasCorrigidas === undefined ? `Medido: ${horasBr(h)}` : 'Em branco, vale o tempo medido'} />
            <div class="botoes">
              <Button type="submit">Salvar etapa</Button>
              <IconButton label="Remover {e.nome}" variant="ghost" onclick={() => remover(e)}>{#snippet icon()}<Icon name="trash" />{/snippet}</IconButton>
            </div>
          </form>
        {/if}
      </li>
    {/each}
  </ul>

  {#if !leitura}
    <form class="nova" onsubmit={adicionar}>
      <Input label="Nova etapa" bind:value={nova} placeholder="Homologar com o cliente" />
      <Button type="submit" disabled={!nova.trim()}>Adicionar</Button>
    </form>
    {#if prontas && concluir}
      <div class="fim">
        <p>Todas as etapas estão feitas.</p>
        <Button variant="primary" onclick={concluir}>Concluir demanda</Button>
      </div>
    {/if}
  {/if}

  <details>
    <summary>Como a hora é contada</summary>
    <p>Do começar ao pausar ou concluir. Se passa de um dia para o outro, conta só dia útil, das 8h às 18h, até o limite diário da pessoa. Com duas etapas rodando ao mesmo tempo, o tempo é dividido entre elas. A correção que você digita vale no lugar da medida.</p>
  </details>
</div>

<style>
  .etapas
  {
    display: grid;
    gap: var(--space-16);
  }

  ul
  {
    margin: 0;
    padding: 0;
    border-top: 1px solid var(--color-line);
    list-style: none;
  }

  li { border-bottom: 1px solid var(--color-line); }

  p,
  summary
  {
    margin: 0;
    color: var(--color-muted);
    font-family: var(--font-ui);
    font-size: var(--font-size-label);
    line-height: 1.5;
  }

  summary { cursor: pointer; }
  .total { font-variant-numeric: tabular-nums; }

  .total strong
  {
    font-variant-numeric: normal;
    color: var(--color-ink);
    font-family: var(--font-display);
    font-size: var(--font-size-lg);
    font-weight: 600;
  }

  .linha
  {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto auto;
    align-items: center;
    gap: var(--space-8);
    padding: var(--space-8) 0;
  }

  .texto
  {
    display: grid;
    gap: var(--space-4);
    color: var(--color-ink);
    font-family: var(--font-ui);
    font-size: var(--font-size-label);
    overflow-wrap: anywhere;
  }

  .nome { font-weight: 600; }
  .estado { color: var(--color-muted); font-variant-numeric: tabular-nums; }
  .estado.rodando { color: var(--color-ok); }
  .feita .nome { color: var(--color-muted); text-decoration: line-through; }

  .horas
  {
    color: var(--color-ink);
    font-family: var(--font-ui);
    font-size: var(--font-size-label);
    font-variant-numeric: tabular-nums;
    text-align: right;
  }

  .acoes { display: flex; }

  .lembrete
  {
    padding-bottom: var(--space-8);
    color: var(--color-warn);
  }

  .edicao
  {
    display: grid;
    gap: var(--space-12);
    padding: var(--space-4) 0 var(--space-16);
  }

  .botoes,
  .fim
  {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-8);
  }

  .nova
  {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: end;
    gap: var(--space-8);
  }
</style>
