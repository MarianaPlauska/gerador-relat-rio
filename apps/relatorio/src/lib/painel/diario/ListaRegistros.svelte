<script lang="ts">
  import { nomesTotais, type CardSnapshot, type RegistroPainel, type TotaisPainel } from '@supervisao/core';
  import { dataCurta, dataMedia } from '#lib/semana.ts';
  import Button from '#lib/ui/Button.svelte';
  import Field from '#lib/ui/Field.svelte';
  import Icon from '#lib/ui/Icon.svelte';
  import IconButton from '#lib/ui/IconButton.svelte';
  import Tabs from '#lib/ui/Tabs.svelte';
  import EstadoVazioDiario from './EstadoVazioDiario.svelte';

  let {
    projeto,
    podeGerar = true,
    busca = $bindable(),
    registros,
    marcados,
    aoAlternarMarca,
    aoLimparMarcados,
    aoEmitir,
    aoMontarDossie,
    aoApagar,
    demandasSoDeles,
    cardsDe,
    totaisDe,
    aoSalvar,
  }: {
    projeto: string;
    podeGerar?: boolean;
    busca: string;
    registros: RegistroPainel[];
    marcados: string[];
    aoAlternarMarca: (id: string) => void;
    aoLimparMarcados: () => void;
    aoEmitir: (ids: string[]) => void;
    aoMontarDossie: (ids: string[]) => void;
    aoApagar: (ids: string[], comLeitura: boolean) => void;
    demandasSoDeles: (ids: string[]) => number;
    cardsDe: (registro: RegistroPainel) => CardSnapshot[];
    totaisDe: (registro: RegistroPainel) => TotaisPainel;
    aoSalvar: (registro: RegistroPainel, totais: TotaisPainel) => void;
  } = $props();

  let editando = $state<RegistroPainel | null>(null);
  let apagando = $state<string[]>([]);
  let emLote = $state(false);
  let comLeitura = $state(false);
  const usados = $derived(marcados.length ? marcados : registros.slice(0, 1).map((r) => r.id));
  let numeros = $state<TotaisPainel>({});
  let chaveNova = $state('');
  let parte = $state('registro');
  let buscaCard = $state('');
  let cardAberto = $state<string | null>(null);
  const chavesConhecidas = Object.keys(nomesTotais) as (keyof TotaisPainel)[];
  const chavesLivres = $derived(chavesConhecidas.filter((chave) => numeros[chave] === undefined));

  function pedirApagar(ids: string[], lote = false)
  {
    apagando = ids;
    emLote = lote;
    comLeitura = false;
  }

  function confirmarApagar()
  {
    aoApagar(apagando, comLeitura);
    apagando = [];
  }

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

{#snippet confirmacao()}
  {@const demandas = demandasSoDeles(apagando)}
  <div class="confirmar" role="alertdialog" aria-label="Confirmar exclusão">
    <p>{apagando.length === 1 ? 'Apagar este registro?' : `Apagar ${apagando.length} registros?`} Não dá para desfazer.</p>
    {#if demandas}
      <label>
        <input type="checkbox" bind:checked={comLeitura} />
        Apagar também {demandas === 1 ? 'a demanda lida' : `as ${demandas} demandas lidas`} {apagando.length === 1 ? 'nesse dia' : 'nesses dias'}, que hoje {demandas === 1 ? 'aparece' : 'aparecem'} na Semana e nos relatórios.
      </label>
    {/if}
    <div>
      <Button variant="danger" onclick={confirmarApagar}>Apagar</Button>
      <Button variant="ghost" onclick={() => (apagando = [])}>Cancelar</Button>
    </div>
  </div>
{/snippet}

<div class="lista">
  <header>
    <h2>Registros de {projeto}</h2>
    {#if registros.length > 5 || busca}
      <input class="ui-control" type="search" bind:value={busca} aria-label="Buscar no diário" placeholder="Buscar por data, nome ou código" />
    {/if}
  </header>

  {#if registros.length && (podeGerar || marcados.length)}
    <div class="gerar">
      <div class="botoes">
        {#if podeGerar}
          <Button variant="primary" onclick={() => aoEmitir(usados)}>Gerar relatório da semana</Button>
          <Button onclick={() => aoMontarDossie(usados)}>Gerar relatório de um período</Button>
        {/if}
        {#if marcados.length}
          <Button variant="ghost" onclick={() => pedirApagar([...marcados], true)}>Apagar {marcados.length === 1 ? 'o marcado' : 'os marcados'}</Button>
          <Button variant="ghost" onclick={aoLimparMarcados}>Desmarcar</Button>
        {/if}
      </div>
      {#if podeGerar}
        <p role="status">
          {#if marcados.length}
            Usa {marcados.length === 1 ? 'o registro marcado' : `os ${marcados.length} registros marcados`}.
          {:else}
            Usa o registro mais recente, de {dataMedia(registros[0]!.data)}. Para usar outro ou juntar vários, marque na lista.
          {/if}
        </p>
      {/if}
      {#if emLote && apagando.length}{@render confirmacao()}{/if}
    </div>
  {/if}

  {#if registros.length}
    <ul class="semanas">
      {#each registros as registro (registro.id)}
        <li>
          <label>
            <input type="checkbox" checked={marcados.includes(registro.id)} onchange={() => aoAlternarMarca(registro.id)} />
            <span class="dia">{dataMedia(registro.data)}</span>
            <span class="motivo">{registro.motivo || registro.resumo || 'Sem nome'}</span>
            <span class="quantas">{registro.cards.length} {registro.cards.length === 1 ? 'demanda' : 'demandas'}</span>
          </label>
          <IconButton label="Editar o registro de {dataMedia(registro.data)}" variant="ghost" onclick={() => abrir(registro)}>{#snippet icon()}<Icon name="edit" />{/snippet}</IconButton>
          <IconButton label="Apagar o registro de {dataMedia(registro.data)}" variant="ghost" onclick={() => pedirApagar([registro.id])}>{#snippet icon()}<Icon name="trash" />{/snippet}</IconButton>
          {#if !emLote && apagando[0] === registro.id}{@render confirmacao()}{/if}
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
          <Field label="Nome do registro">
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
        <Button variant="ghost" onclick={() => (editando = null)}>Cancelar</Button>
        <Button variant="primary" onclick={salvar}>Salvar alterações</Button>
      </div>
    </article>
  {/if}
</div>

<style>
  .lista { display: grid; grid-template-columns: minmax(0, 1fr); align-content: start; gap: 16px; min-height: 0; container-type: inline-size; }
  header { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px; }
  header input { flex: 0 1 320px; }
  h2, h3 { margin: 0; font-family: var(--fonte-display); letter-spacing: -0.02em; }
  h2 { font-size: var(--font-size-md); }
  h3 { font-size: var(--font-size-md); }
  .gerar { display: grid; gap: 8px; }
  .gerar p { margin: 0; color: var(--t-2); font-size: var(--font-size-label); line-height: 1.45; }
  .botoes, .confirmar > div { display: flex; flex-wrap: wrap; gap: 8px; }
  .confirmar
  {
    grid-column: 1 / -1;
    display: grid;
    gap: 8px;
    padding: 12px 0;
  }
  .confirmar p { margin: 0; color: var(--t-1); font-size: var(--font-size-ui); }
  .confirmar label { display: flex; align-items: start; gap: 8px; color: var(--t-1); font-size: var(--font-size-label); line-height: 1.45; }
  ul { list-style: none; margin: 0; padding: 0; }
  .semanas li
  {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto auto;
    align-items: center;
    border-top: 1px solid var(--l-divisor);
  }
  .semanas li:last-child { border-bottom: 1px solid var(--l-divisor); }
  .semanas li > label
  {
    display: grid;
    grid-template-columns: 20px 104px minmax(0, 1fr) max-content;
    align-items: center;
    gap: 4px 12px;
    min-height: 48px;
    padding: 8px 12px 8px 0;
    color: var(--t-1);
    font-size: var(--font-size-ui);
  }
  .semanas li:hover { background: var(--s-hover); }
  .dia, .quantas { color: var(--t-2); font-variant-numeric: tabular-nums; }
  .quantas { text-align: right; }
  .motivo { display: -webkit-box; -webkit-line-clamp: 2; line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; line-height: 1.4; overflow-wrap: anywhere; }
  @container (width < 560px)
  {
    .semanas li > label { grid-template-columns: 20px minmax(0, 1fr) max-content; }
    .motivo { grid-column: 2 / -1; grid-row: 2; }
    .botoes { display: grid; }
  }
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
