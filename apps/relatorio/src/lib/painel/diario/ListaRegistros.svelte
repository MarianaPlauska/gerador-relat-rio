<script lang="ts">
  import { nomesTotais, type CardSnapshot, type RegistroPainel, type TotaisPainel } from '@supervisao/core';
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
    totaisDe,
    aoSalvar,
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
    totaisDe: (registro: RegistroPainel) => TotaisPainel;
    aoSalvar: (registro: RegistroPainel, totais: TotaisPainel) => void;
  } = $props();

  let editando = $state<RegistroPainel | null>(null);
  let numeros = $state<TotaisPainel>({});
  let chaveNova = $state('');
  const chavesConhecidas = Object.keys(nomesTotais) as (keyof TotaisPainel)[];
  const chavesLivres = $derived(chavesConhecidas.filter((chave) => numeros[chave] === undefined));

  function copiar<T>(valor: T): T
  {
    return JSON.parse(JSON.stringify(valor)) as T;
  }

  function abrir(registro: RegistroPainel)
  {
    const copia = copiar(registro);
    if (!copia.snapshots?.length) copia.snapshots = copiar(cardsDe(registro));
    editando = copia;
    numeros = copiar(totaisDe(registro));
    chaveNova = chavesConhecidas.find((chave) => numeros[chave] === undefined) ?? '';
  }

  function definirNumero(chave: keyof TotaisPainel, valor: string)
  {
    if (valor === '')
    {
      delete numeros[chave];
      numeros = { ...numeros };
      return;
    }
    const numero = Number(valor);
    if (!Number.isFinite(numero)) return;
    numeros = { ...numeros, [chave]: numero };
  }

  function incluirNumero()
  {
    if (!chaveNova || numeros[chaveNova as keyof TotaisPainel] !== undefined) return;
    numeros = { ...numeros, [chaveNova]: 0 };
  }

  function salvar()
  {
    if (!editando) return;
    aoSalvar(copiar(editando), copiar(numeros));
    editando = null;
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
          <button type="button" onclick={() => abrir(registro)}>
            <b class="maquina">{dataCurta(registro.data)}</b>
            <span>{registro.motivo || registro.resumo || 'Sem motivo'}</span>
            <small>{registro.cards.length} cards</small>
          </button>
          <Button variant="secondary" onclick={() => abrir(registro)}>Editar</Button>
        </li>
      {/each}
    </ul>
  {:else}
    <EstadoVazioDiario {projeto} comBusca={!!busca} />
  {/if}

  {#if editando}
    <div class="fundo" role="presentation" onclick={() => (editando = null)}></div>
    <article class="folha" aria-label="Editar registro de {dataCurta(editando.data)}">
      <div class="topo">
        <div>
          <b class="maquina">{dataCurta(editando.data)}</b>
          <h3>Editar registro</h3>
        </div>
        <button type="button" class="fechar" onclick={() => (editando = null)}>Fechar</button>
      </div>
      <Field label="Motivo">
        <input class="ui-control" bind:value={editando.motivo} />
      </Field>
      <Field label="Resumo do dia">
        <input class="ui-control" bind:value={editando.resumo} />
      </Field>
      <Field label="Anotações">
        <textarea class="ui-control" rows="5" bind:value={editando.texto}></textarea>
      </Field>
      {#if editando.capturas.length}
        <h4>Anotações dos prints</h4>
        <ul class="cards">
          {#each editando.capturas as captura (captura.id)}
            <li>
              <b>{captura.nome}</b>
              <label>Comentário
                <textarea class="ui-control" rows="2" bind:value={captura.comentario}></textarea>
              </label>
              <label>O que vai fazer
                <input class="ui-control" bind:value={captura.oQueVaiFazer} />
              </label>
              <label>Por quê
                <input class="ui-control" bind:value={captura.porque} />
              </label>
            </li>
          {/each}
        </ul>
      {/if}
      <h4>Números do painel</h4>
      <ul class="cards">
        {#each Object.keys(numeros) as chave (chave)}
          <li>
            <label>{nomesTotais[chave as keyof TotaisPainel] ?? chave}
              <input class="ui-control" type="number" value={numeros[chave as keyof TotaisPainel] ?? ''} oninput={(e) => definirNumero(chave as keyof TotaisPainel, e.currentTarget.value)} />
            </label>
          </li>
        {:else}
          <li class="vazio">Nenhum número gravado neste dia. Inclua um abaixo.</li>
        {/each}
      </ul>
      {#if chavesLivres.length}
        <div class="acoes">
          <select class="ui-control" bind:value={chaveNova} aria-label="Número do painel para incluir">
            {#each chavesLivres as chave (chave)}
              <option value={chave}>{nomesTotais[chave]}</option>
            {/each}
          </select>
          <Button variant="ghost" onclick={incluirNumero}>Incluir número</Button>
        </div>
      {/if}
      <h4>Demandas</h4>
      <ul class="cards">
        {#each editando.snapshots ?? [] as card (card.codigo)}
          <li>
            <b class="maquina">{card.codigo}</b>
            <label>Título
              <input class="ui-control" bind:value={card.titulo} oninput={() => (card.assunto = card.titulo)} />
            </label>
            <label>Por quê
              <textarea class="ui-control" rows="2" bind:value={card.porque}></textarea>
            </label>
            <label>Texto
              <textarea class="ui-control" rows="3" bind:value={card.descricaoCompleta}></textarea>
            </label>
          </li>
        {:else}
          <li class="vazio">Este registro guardou a contagem, mas não a cópia das demandas.</li>
        {/each}
      </ul>
      <div class="acoes">
        <Button variant="primary" onclick={salvar}>Salvar alterações</Button>
        <Button variant="ghost" onclick={() => editando && aoEmitir([editando.id])}>Emitir PDF</Button>
        <Button variant="danger" onclick={() => { if (!editando) return; aoApagar(editando.id); editando = null; }}>Apagar</Button>
      </div>
    </article>
  {/if}
</div>

<style>
  .lista { display: grid; align-content: start; gap: 12px; min-height: 0; }
  header { display: grid; gap: 12px; }
  .etiqueta { color: var(--t-3); font-family: var(--fonte-mono); font-size: var(--font-size-2xs); }
  h2, h3 { margin: 0; font-family: var(--fonte-display); letter-spacing: -0.02em; }
  h2 { font-size: var(--font-size-md); }
  h3 { font-size: var(--font-size-md); }
  .marcados { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; font-size: var(--font-size-ui); }
  ul { list-style: none; margin: 0; padding: 0; }
  .semanas { display: grid; gap: 6px; }
  .semanas li
  {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) auto;
    gap: 8px;
    align-items: start;
  }
  h4 { margin: 4px 0 0; font-family: var(--fonte-display); font-size: var(--font-size-md); }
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
    font-size: var(--font-size-label);
    transition: border-color 0.15s, background 0.15s;
  }
  .semanas button:hover
  {
    border-color: var(--marca);
    background: var(--marca-suave);
  }
  .semanas small { color: var(--t-3); font-family: var(--fonte-mono); font-size: var(--font-size-2xs); }
  .fundo { position: fixed; inset: 0; z-index: var(--z-overlay); background: color-mix(in oklch, var(--color-ink) 46%, transparent); }
  .folha
  {
    position: fixed;
    z-index: var(--z-overlay);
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
    border-radius: var(--radius-panel);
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
    font-size: var(--font-size-label);
  }
  .vazio { color: var(--t-2); overflow-wrap: break-word; }
  .fechar { border: 0; background: transparent; color: var(--t-2); font: inherit; }
  textarea { resize: none; }
</style>
