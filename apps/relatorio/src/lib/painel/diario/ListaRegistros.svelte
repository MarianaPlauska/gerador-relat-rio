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
    aoEditarCard,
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
    aoEditarCard: (registro: RegistroPainel, card: CardSnapshot) => void;
  } = $props();

  let aberto = $state<string | null>(null);
  const selecionado = $derived(registros.find((r) => r.id === aberto) ?? registros[0]);
  const cards = $derived(selecionado ? cardsDe(selecionado) : []);

  function titulo(card: CardSnapshot)
  {
    return card.assunto || card.titulo || '';
  }

  function gravarTitulo(card: CardSnapshot, valor: string)
  {
    card.titulo = valor;
    card.assunto = valor;
    if (selecionado) aoEditarCard(selecionado, card);
  }

  function gravarTexto(card: CardSnapshot, valor: string)
  {
    card.descricaoCompleta = valor;
    card.porque = valor;
    if (selecionado) aoEditarCard(selecionado, card);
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
    <ul class="semanas">
      {#each registros as registro (registro.id)}
        <li>
          <input type="checkbox" checked={marcados.includes(registro.id)} aria-label="Marcar {dataCurta(registro.data)}" onchange={() => aoAlternarMarca(registro.id)} />
          <button type="button" onclick={() => (aberto = registro.id)}>
            <b class="maquina">{dataCurta(registro.data)}</b>
            <span>{registro.motivo || registro.resumo || 'Sem motivo'}</span>
            <small>{registro.cards.length} cards</small>
          </button>
        </li>
      {/each}
    </ul>
  {:else}
    <EstadoVazioDiario {projeto} comBusca={!!busca} />
  {/if}

  {#if aberto && selecionado}
    <div class="fundo" role="presentation" onclick={() => (aberto = null)}></div>
    <article class="folha" aria-label="Registro de {dataCurta(selecionado.data)}">
      <div class="topo">
        <div>
          <b class="maquina">{dataCurta(selecionado.data)}</b>
          <h3>{selecionado.motivo || selecionado.resumo || 'Sem motivo'}</h3>
        </div>
        <button type="button" class="fechar" onclick={() => (aberto = null)}>Fechar</button>
      </div>
      <span class="contagem">{selecionado.capturas.length} prints · {cards.length} cards. O que você corrigir aqui entra no relatório.</span>
      <div class="acoes">
        <Button variant="ghost" onclick={() => aoEmitir([selecionado.id])}>Emitir PDF</Button>
        <Button variant="danger" onclick={() => aoApagar(selecionado.id)}>Apagar</Button>
      </div>
      <ul class="cards">
        {#each cards as card (card.codigo)}
          <li>
            <b class="maquina">{card.codigo}</b>
            <label>Título
              <input class="ui-control" value={titulo(card)} oninput={(e) => gravarTitulo(card, e.currentTarget.value)} />
            </label>
            <label>Texto colado
              <textarea class="ui-control" rows="3" value={card.descricaoCompleta || card.porque || ''} oninput={(e) => gravarTexto(card, e.currentTarget.value)}></textarea>
            </label>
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

<style>
  .lista { display: grid; align-content: start; gap: 12px; min-height: 0; }
  header { display: grid; gap: 12px; }
  .etiqueta { color: var(--t-3); font-family: var(--fonte-mono); font-size: 0.7rem; }
  h2, h3 { margin: 0; font-family: var(--fonte-display); letter-spacing: -0.02em; }
  h2 { font-size: 1.15rem; }
  h3 { font-size: 1rem; }
  .marcados { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; font-size: 0.78rem; }
  ul { list-style: none; margin: 0; padding: 0; }
  .semanas { display: grid; gap: 6px; }
  .semanas li
  {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    gap: 8px;
    align-items: start;
  }
  .semanas button
  {
    display: grid;
    gap: 2px;
    width: 100%;
    padding: 8px 10px;
    border: 1px solid var(--l-controle);
    border-radius: var(--raio);
    background: var(--s-painel);
    color: var(--t-1);
    text-align: left;
    font: inherit;
    font-size: 0.82rem;
    transition: border-color 0.15s, background 0.15s;
  }
  .semanas button:hover
  {
    border-color: var(--marca);
    background: var(--marca-suave);
  }
  .semanas small, .contagem { color: var(--t-3); font-family: var(--fonte-mono); font-size: 0.68rem; }
  .fundo { position: fixed; inset: 0; z-index: 70; background: rgb(18 23 29 / 46%); }
  .folha
  {
    position: fixed;
    z-index: 71;
    top: 6vh;
    left: 50%;
    transform: translateX(-50%);
    width: min(760px, calc(100vw - 32px));
    max-height: 88vh;
    overflow: auto;
    display: grid;
    align-content: start;
    gap: 12px;
    padding: 22px 24px 28px;
    border: 1px solid var(--l-controle);
    border-radius: 8px;
    background: var(--s-painel);
    box-shadow: var(--sombra-flutuante);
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
  .cards small, .vazio { color: var(--t-2); overflow-wrap: break-word; }
  .cards span { overflow-wrap: break-word; }
  .fechar { border: 0; background: transparent; color: var(--t-2); font: inherit; }
  textarea { resize: none; }
</style>
