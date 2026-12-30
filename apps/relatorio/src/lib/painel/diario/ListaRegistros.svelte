<script lang="ts">
  import { nomesTotais, type CardSnapshot, type RegistroPainel, type TotaisPainel } from '@supervisao/core';
  import { dataCurta } from '#lib/semana.ts';
  import Button from '#lib/ui/Button.svelte';
  import Field from '#lib/ui/Field.svelte';
  import Icon from '#lib/ui/Icon.svelte';
  import IconButton from '#lib/ui/IconButton.svelte';
  import Tabs from '#lib/ui/Tabs.svelte';
  import EstadoVazioDiario from './EstadoVazioDiario.svelte';

  let {
    projeto,
    busca = $bindable(),
    registros,
    marcados,
    aoAlternarMarca,
    aoLimparMarcados,
    aoEmitir,
    aoMontarDossie,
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
    aoMontarDossie: (ids: string[]) => void;
    aoApagar: (id: string) => void;
    cardsDe: (registro: RegistroPainel) => CardSnapshot[];
    totaisDe: (registro: RegistroPainel) => TotaisPainel;
    aoSalvar: (registro: RegistroPainel, totais: TotaisPainel) => void;
  } = $props();

  let editando = $state<RegistroPainel | null>(null);
  let numeros = $state<TotaisPainel>({});
  let chaveNova = $state('');
  let parte = $state('registro');
  let buscaCard = $state('');
  let cardAberto = $state<string | null>(null);
  const chavesConhecidas = Object.keys(nomesTotais) as (keyof TotaisPainel)[];
  const chavesLivres = $derived(chavesConhecidas.filter((chave) => numeros[chave] === undefined));

  function copiar<T>(valor: T): T
  {
    return JSON.parse(JSON.stringify(valor)) as T;
  }

  function combina(card: CardSnapshot)
  {
    return `${card.codigo} ${card.titulo ?? ''}`.toLowerCase().includes(buscaCard.trim().toLowerCase());
  }

  function abrir(registro: RegistroPainel)
  {
    parte = 'registro';
    buscaCard = '';
    cardAberto = null;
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
      <Button onclick={() => aoMontarDossie(marcados)}>Montar dossiê</Button>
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
        <h3>Editar registro de {dataCurta(editando.data)}</h3>
        <IconButton label="Fechar" variant="ghost" onclick={() => (editando = null)}>{#snippet icon()}<Icon name="close" />{/snippet}</IconButton>
      </div>
      <Tabs
        label="Partes do registro"
        bind:value={parte}
        items={[
          { id: 'registro', label: 'Registro' },
          { id: 'demandas', label: 'Demandas', count: editando.snapshots?.length ?? 0 },
          { id: 'numeros', label: 'Números', count: Object.keys(numeros).length },
        ]}
      />
      <div class="miolo">
        {#if parte === 'registro'}
          <Field label="Motivo">
            <input class="ui-control" bind:value={editando.motivo} />
          </Field>
          <Field label="Resumo do dia">
            <input class="ui-control" bind:value={editando.resumo} />
          </Field>
          <Field label="Anotações">
            <textarea class="ui-control" rows="8" bind:value={editando.texto}></textarea>
          </Field>
          {#each editando.capturas as captura (captura.id)}
            <details>
              <summary>{captura.nome}</summary>
              <div class="campos">
                <label>Comentário
                  <textarea class="ui-control" rows="2" bind:value={captura.comentario}></textarea>
                </label>
                <label>O que vai fazer
                  <input class="ui-control" bind:value={captura.oQueVaiFazer} />
                </label>
                <label>Por quê
                  <input class="ui-control" bind:value={captura.porque} />
                </label>
              </div>
            </details>
          {/each}
        {:else if parte === 'demandas'}
          {#if editando.snapshots?.length}
            <input class="ui-control busca" type="search" aria-label="Buscar demanda no registro" placeholder="Buscar por código ou título" bind:value={buscaCard} />
            <ul>
              {#each editando.snapshots as card (card.codigo)}
                {#if combina(card)}
                  {@const aberta = cardAberto === card.codigo}
                  <li class="demanda">
                    <button type="button" class="linha" aria-expanded={aberta} onclick={() => (cardAberto = aberta ? null : card.codigo)}>
                      <span class="maquina">{card.codigo}</span>
                      <span class:cortado={!aberta}>{card.titulo || 'Sem título'}</span>
                    </button>
                    {#if aberta}
                      <div class="campos">
                        <label>Título
                          <input class="ui-control" bind:value={card.titulo} oninput={() => (card.assunto = card.titulo)} />
                        </label>
                        <label>Por quê
                          <textarea class="ui-control" rows="2" bind:value={card.porque}></textarea>
                        </label>
                        <label>Texto
                          <textarea class="ui-control" rows="6" bind:value={card.descricaoCompleta}></textarea>
                        </label>
                      </div>
                    {/if}
                  </li>
                {/if}
              {/each}
            </ul>
            {#if !editando.snapshots.some(combina)}<p class="vazio">Nenhuma demanda com esse termo.</p>{/if}
          {:else}
            <p class="vazio">Este registro guardou a contagem, mas não a cópia das demandas.</p>
          {/if}
        {:else}
          <div class="numeros">
            {#each Object.keys(numeros) as chave (chave)}
              <label>{nomesTotais[chave as keyof TotaisPainel] ?? chave}
                <input class="ui-control" type="number" value={numeros[chave as keyof TotaisPainel] ?? ''} oninput={(e) => definirNumero(chave as keyof TotaisPainel, e.currentTarget.value)} />
              </label>
            {:else}
              <p class="vazio">Nenhum número gravado neste dia.</p>
            {/each}
          </div>
          {#if chavesLivres.length}
            <div class="incluir">
              <select class="ui-control" bind:value={chaveNova} aria-label="Número do painel para incluir">
                {#each chavesLivres as chave (chave)}
                  <option value={chave}>{nomesTotais[chave]}</option>
                {/each}
              </select>
              <Button variant="secondary" onclick={incluirNumero}>Incluir</Button>
            </div>
          {/if}
        {/if}
      </div>
      <div class="acoes">
        <IconButton label="Apagar registro" variant="ghost" onclick={() => { if (!editando) return; aoApagar(editando.id); editando = null; }}>{#snippet icon()}<Icon name="trash" />{/snippet}</IconButton>
        <Button variant="ghost" onclick={() => editando && aoEmitir([editando.id])}>Emitir PDF</Button>
        <Button variant="primary" onclick={salvar}>Salvar alterações</Button>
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
    display: flex;
    flex-direction: column;
    overflow: hidden;
    border: 1px solid var(--l-controle);
    border-radius: var(--radius-panel);
    background: var(--s-painel);
    box-shadow: var(--sombra-flutuante);
  }
  .topo { display: flex; justify-content: space-between; align-items: center; gap: 8px; padding: 12px 16px 4px 20px; }
  .miolo { display: grid; align-content: start; gap: 12px; flex: 1 1 auto; min-height: 0; overflow: auto; padding: 16px 20px; }
  .acoes { display: flex; justify-content: flex-end; align-items: center; gap: 8px; padding: 12px 20px; border-top: 1px solid var(--l-divisor); }
  .acoes > :global(:first-child) { margin-right: auto; }
  .busca { position: sticky; top: -16px; padding: 0 10px; }
  .demanda { border-bottom: 1px solid var(--l-divisor); }
  .linha
  {
    display: grid;
    grid-template-columns: 84px minmax(0, 1fr);
    align-items: baseline;
    gap: 12px;
    width: 100%;
    min-height: 40px;
    padding: 9px 0;
    border: 0;
    background: transparent;
    color: var(--t-1);
    font: inherit;
    font-size: var(--font-size-label);
    text-align: left;
  }
  .linha:hover { color: var(--marca); }
  .cortado { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .campos { display: grid; gap: 10px; padding: 4px 0 16px; }
  .campos label, .numeros label { display: grid; gap: 4px; color: var(--t-2); font-size: var(--font-size-label); }
  .numeros { display: grid; grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); align-items: end; gap: 12px; }
  .incluir { display: grid; grid-template-columns: minmax(0, 1fr) max-content; gap: 8px; }
  .ui-control { padding: 7px 10px; }
  summary { min-height: 36px; align-content: center; color: var(--t-2); font-size: var(--font-size-label); cursor: pointer; }
  .vazio { margin: 0; color: var(--t-2); font-size: var(--font-size-label); overflow-wrap: break-word; }
  textarea { resize: vertical; }
  @media (width <= 640px)
  {
    .folha { top: 0; width: 100vw; height: 100dvh; max-height: 100dvh; border: 0; border-radius: var(--radius-none); }
  }
</style>
