<script lang="ts">
  import type { CardSnapshot, RegistroPainel } from '@supervisao/core';
  import { dataCurta } from '#lib/semana.ts';
  import Button from '#lib/ui/Button.svelte';
  import Field from '#lib/ui/Field.svelte';
  import EstadoVazioDiario from './EstadoVazioDiario.svelte';

  let {
    projeto,
    busca = $bindable(),
    registros,
    marcados,
    aoAlternarMarca,
    aoLimparMarcados,
    aoEmitir,
    aoApagar,
    cardsDe,
  }: {
    projeto: string;
    busca: string;
    registros: RegistroPainel[];
    marcados: string[];
    aoAlternarMarca: (id: string) => void;
    aoLimparMarcados: () => void;
    aoEmitir: (ids: string[]) => void;
    aoApagar: (id: string) => void;
    cardsDe: (registro: RegistroPainel) => CardSnapshot[];
  } = $props();

  let aberto = $state<string | null>(null);
  const selecionado = $derived(registros.find((r) => r.id === aberto) ?? registros[0]);
  const cards = $derived(selecionado ? cardsDe(selecionado) : []);

  function titulo(card: CardSnapshot)
  {
    return card.assunto || card.titulo || 'Sem título';
  }
</script>

<div class="lista">
  <header>
    <div>
      <span class="etiqueta">Histórico do projeto</span>
      <h2>Diário <span class="maquina">{projeto}</span></h2>
    </div>
    <input class="ui-control" bind:value={busca} aria-label="Buscar no diário" placeholder="Buscar por data, motivo ou card" />
  </header>

  {#if marcados.length}
    <div class="marcados">
      <b>{marcados.length} {marcados.length === 1 ? 'registro marcado' : 'registros marcados'}</b>
      <Button variant="primary" onclick={() => aoEmitir(marcados)}>Gerar relatório</Button>
      <Button variant="ghost" onclick={aoLimparMarcados}>Limpar</Button>
    </div>
  {/if}

  {#if registros.length}
    <div class="grade">
      <ul>
        {#each registros as registro (registro.id)}
          <li>
            <div class="linha" class:ativo={selecionado?.id === registro.id}>
              <input type="checkbox" checked={marcados.includes(registro.id)} aria-label="Marcar {dataCurta(registro.data)}" onchange={() => aoAlternarMarca(registro.id)} />
              <button type="button" onclick={() => (aberto = registro.id)}>
                <b class="maquina">{dataCurta(registro.data)}</b>
                {registro.motivo || registro.resumo || 'Sem motivo'}
                <small>{registro.cards.length} cards</small>
              </button>
            </div>
          </li>
        {/each}
      </ul>

      {#if selecionado}
        <article>
          <div class="topo">
            <div>
              <b class="maquina">{dataCurta(selecionado.data)}</b>
              <h3>{selecionado.motivo || selecionado.resumo || 'Sem motivo'}</h3>
            </div>
            <span class="contagem">{selecionado.capturas.length} prints · {cards.length} cards</span>
          </div>
          <div class="acoes">
            <Button variant="ghost" onclick={() => aoEmitir([selecionado.id])}>Emitir PDF</Button>
            <Button variant="danger" onclick={() => aoApagar(selecionado.id)}>Apagar</Button>
          </div>
          <ul class="cards">
            {#each cards as card (card.codigo)}
              <li>
                <b class="maquina">{card.codigo}</b>
                <span>{titulo(card)}</span>
                {#if card.porque}<small>{card.porque}</small>{/if}
              </li>
            {:else}
              <li class="vazio">Este registro guardou a contagem, mas não a cópia das demandas.</li>
            {/each}
          </ul>
          <Field label="Motivo">
            <input class="ui-control" bind:value={selecionado.motivo} />
          </Field>
          <textarea class="ui-control" rows="5" bind:value={selecionado.texto}></textarea>
        </article>
      {/if}
    </div>
  {:else}
    <EstadoVazioDiario {projeto} comBusca={!!busca} />
  {/if}
</div>

<style>
  .lista { display: grid; align-content: start; gap: 12px; min-height: 0; }
  header { display: grid; gap: 12px; }
  .etiqueta { color: var(--t-3); font-family: var(--fonte-mono); font-size: 0.7rem; }
  h2, h3 { margin: 0; font-family: var(--fonte-display); letter-spacing: -0.02em; }
  h2 { font-size: 1.15rem; }
  h3 { font-size: 1rem; }
  .marcados { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; font-size: 0.78rem; }
  .grade
  {
    display: grid;
    grid-template-columns: minmax(180px, 240px) minmax(0, 1fr);
    gap: 16px;
    min-height: 0;
    max-height: min(68vh, 640px);
  }
  ul { list-style: none; margin: 0; padding: 0; }
  .grade > ul
  {
    overflow: auto;
    display: grid;
    align-content: start;
    gap: 4px;
  }
  .linha
  {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    gap: 8px;
    align-items: start;
    padding: 8px;
    border: 1px solid transparent;
    border-radius: var(--raio);
  }
  .linha.ativo { border-color: var(--l-controle); background: var(--s-elevada); }
  .linha button
  {
    display: grid;
    gap: 2px;
    padding: 0;
    border: 0;
    background: transparent;
    color: var(--t-1);
    text-align: left;
    font: inherit;
    font-size: 0.78rem;
  }
  .grade > ul small, .contagem { color: var(--t-3); font-family: var(--fonte-mono); font-size: 0.68rem; }
  article
  {
    min-height: 0;
    overflow: auto;
    display: grid;
    align-content: start;
    gap: 10px;
    padding-left: 4px;
  }
  .topo, .acoes { display: flex; justify-content: space-between; gap: 8px; align-items: start; }
  .cards { display: grid; gap: 8px; }
  .cards li
  {
    display: grid;
    gap: 2px;
    padding-bottom: 8px;
    border-bottom: 1px solid var(--l-divisor);
    font-size: 0.82rem;
  }
  .cards small, .vazio { color: var(--t-2); }
  textarea { resize: none; }
  @media (max-width: 800px)
  {
    .grade { grid-template-columns: 1fr; max-height: none; }
    .grade > ul { max-height: 220px; }
    article { max-height: 480px; }
  }
</style>
