<script lang="ts">
  import type { RegistroPainel } from '@supervisao/core';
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
  }: {
    projeto: string;
    busca: string;
    registros: RegistroPainel[];
    marcados: string[];
    aoAlternarMarca: (id: string) => void;
    aoLimparMarcados: () => void;
    aoEmitir: (ids: string[]) => void;
    aoApagar: (id: string) => void;
  } = $props();
</script>

<div class="lista">
  <header>
    <div>
      <span class="etiqueta">Histórico do projeto</span>
      <h2>Diário <span class="maquina">{projeto}</span></h2>
    </div>
    <input class="ui-control" bind:value={busca} aria-label="Buscar no diário" placeholder="Buscar por data, motivo, card ou texto" />
  </header>

  {#if marcados.length}
    <div class="marcados">
      <b>{marcados.length} {marcados.length === 1 ? 'registro marcado' : 'registros marcados'}</b>
      <Button variant="primary" onclick={() => aoEmitir(marcados)}>Gerar relatório</Button>
      <Button variant="ghost" onclick={aoLimparMarcados}>Limpar</Button>
    </div>
  {/if}

  {#each registros as registro (registro.id)}
    <article>
      <div class="topo">
        <label class="marcar">
          <input type="checkbox" checked={marcados.includes(registro.id)} onchange={() => aoAlternarMarca(registro.id)} />
          <span><b class="maquina">{dataCurta(registro.data)}</b> {registro.motivo || registro.resumo || 'Sem motivo'}</span>
        </label>
        <span class="contagem">{registro.capturas.length} prints · {registro.cards.length} cards</span>
      </div>

      <div class="acoes">
        <Button variant="ghost" onclick={() => aoEmitir([registro.id])}>Emitir PDF</Button>
        <Button variant="danger" onclick={() => aoApagar(registro.id)}>Apagar</Button>
      </div>

      {#if registro.capturas.some((captura) => captura.imagemDataUrl)}
        <div class="miniaturas">
          {#each registro.capturas.filter((captura) => captura.imagemDataUrl) as captura (captura.id)}
            <img src={captura.imagemDataUrl} alt={captura.nome} />
          {/each}
        </div>
      {/if}

      <details>
        <summary>Ver e editar o texto</summary>
        <Field label="Motivo">
          <input class="ui-control" bind:value={registro.motivo} />
        </Field>
        <textarea class="ui-control" rows="6" bind:value={registro.texto}></textarea>
      </details>
    </article>
  {:else}
    <EstadoVazioDiario {projeto} comBusca={!!busca} />
  {/each}
</div>

<style>
  .lista
  {
    display: grid;
    align-content: start;
    gap: 12px;
  }
  header
  {
    display: grid;
    gap: 12px;
    padding-bottom: 4px;
  }
  header > div
  {
    display: grid;
    gap: 2px;
  }
  .etiqueta
  {
    color: var(--t-3);
    font-family: var(--fonte-mono);
    font-size: 0.7rem;
  }
  h2
  {
    margin: 0;
    font-family: var(--fonte-display);
    font-size: 1.15rem;
    letter-spacing: -0.02em;
  }
  .marcados
  {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    padding: 10px 0;
    border-top: 1px solid var(--l-divisor);
    border-bottom: 1px solid var(--l-divisor);
    font-size: 0.78rem;
  }
  .marcados :global(.ui-button[data-variant='primary'])
  {
    margin-left: auto;
  }
  article
  {
    display: grid;
    gap: 10px;
    padding: 14px 0;
    border-bottom: 1px solid var(--l-divisor);
  }
  .topo
  {
    display: grid;
    gap: 5px;
  }
  .marcar
  {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    align-items: start;
    gap: 8px;
    color: var(--t-1);
    font-size: 0.8rem;
  }
  .marcar input
  {
    margin-top: 3px;
  }
  .contagem
  {
    padding-left: 24px;
    color: var(--t-3);
    font-family: var(--fonte-mono);
    font-size: 0.68rem;
  }
  .acoes
  {
    display: flex;
    gap: 8px;
    padding-left: 24px;
  }
  .miniaturas
  {
    display: flex;
    gap: 8px;
    overflow-x: auto;
  }
  .miniaturas img
  {
    height: 64px;
    border: 1px solid var(--l-divisor);
    border-radius: var(--raio);
  }
  details
  {
    display: grid;
    gap: 8px;
    font-size: 0.78rem;
  }
  summary
  {
    color: var(--t-2);
  }
  textarea
  {
    resize: none;
  }
</style>
