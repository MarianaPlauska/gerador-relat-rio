<script lang="ts">
  import type { CardSnapshot } from '@supervisao/core';
  import { descricaoDe, montarPedidoIa, separarTriagem, type AnotacaoDemanda, type RespostaIa, type SugestaoIa } from '#lib/triagem.ts';

  let {
    cards,
    hoje,
    semana,
    anotacoes,
    aoFechar,
    aoConfirmar,
  }: {
    cards: CardSnapshot[];
    hoje: string;
    semana: string;
    anotacoes: Record<string, AnotacaoDemanda>;
    aoFechar: () => void;
    aoConfirmar: (anotacoes: Record<string, AnotacaoDemanda>, narrativa: { resumo: string; sustenta: string; encaminhamentos: string }) => void;
  } = $props();

  const grupos = $derived(separarTriagem(cards, hoje));
  let passo = $state<1 | 2>(1);
  let notas = $state<Record<string, string>>(Object.fromEntries(Object.entries(anotacoes).map(([codigo, nota]) => [codigo, nota.notaInformal ?? ''])));
  let sugestoes = $state<SugestaoIa[]>([]);
  let resumo = $state('');
  let sustenta = $state('');
  let encaminhamentos = $state('');
  let enviando = $state(false);
  let erro = $state('');
  let escolhaManual = $state<string[] | null>(null);

  const abertas = $derived(cards.filter((card) => grupos.precisam.some((item) => item.codigo === card.codigo) || grupos.prontas.some((item) => item.codigo === card.codigo)));
  const escolhidos = $derived(escolhaManual ?? grupos.precisam.map((card) => card.codigo));
  const paraComentar = $derived(abertas.filter((card) => escolhidos.includes(card.codigo)));
  const comCsv = $derived(abertas.filter((card) => !escolhidos.includes(card.codigo)));
  const notasPreenchidas = $derived(paraComentar.some((card) => (notas[card.codigo] ?? '').trim()));

  const motivo = (card: CardSnapshot) =>
  {
    const data = card.vencimento ?? card.previsao;
    if (data && data < hoje) return `Data ${data.slice(8, 10)}/${data.slice(5, 7)} já passou`;
    if (/⚑|🚩/.test(descricaoDe(card))) return 'Tem bandeira de bloqueio';
    return 'Descrição curta demais para a diretoria';
  };

  const contextoCsv = (card: CardSnapshot) =>
  {
    const texto = descricaoDe(card).replace(/\s+/g, ' ').trim();
    if (texto.length <= 140) return texto;
    const pedaco = texto.slice(0, 140);
    const espaco = pedaco.lastIndexOf(' ');
    return `${(espaco > 40 ? pedaco.slice(0, espaco) : pedaco).trim()}…`;
  };

  function tirar(codigo: string)
  {
    escolhaManual = escolhidos.filter((item) => item !== codigo);
  }

  function trazer(codigo: string)
  {
    if (!escolhidos.includes(codigo)) escolhaManual = [...escolhidos, codigo];
  }

  function guardarSemIa()
  {
    const mapa: Record<string, AnotacaoDemanda> = {};
    for (const card of paraComentar)
    {
      const notaInformal = (notas[card.codigo] ?? '').trim();
      if (notaInformal) mapa[card.codigo] = { ...anotacoes[card.codigo], notaInformal };
    }
    aoConfirmar(mapa, { resumo: '', sustenta: '', encaminhamentos: '' });
  }

  async function gerar()
  {
    if (!paraComentar.length) return;
    enviando = true;
    erro = '';
    const pedido = montarPedidoIa(paraComentar, hoje, Object.fromEntries(paraComentar.map((card) => [card.codigo, { notaInformal: notas[card.codigo] ?? '' }])), semana);
    try
    {
      const resposta = await fetch('/api/ia/organizar', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(pedido) });
      const corpo = await resposta.json() as RespostaIa & { erro?: string };
      if (!resposta.ok) throw new Error(corpo.erro || 'A API não respondeu.');
      sugestoes = corpo.demandas ?? [];
      resumo = corpo.resumoGestao ?? '';
      sustenta = (corpo.sustenta ?? []).map((linha) => `- ${linha}`).join('\n');
      encaminhamentos = corpo.encaminhamentos ?? '';
      passo = 2;
    }
    catch (falha)
    {
      erro = falha instanceof Error ? falha.message : 'Não consegui gerar as sugestões.';
    }
    finally
    {
      enviando = false;
    }
  }

  function editar(codigo: string, campo: keyof SugestaoIa, valor: string)
  {
    sugestoes = sugestoes.map((item) => item.codigo === codigo ? { ...item, [campo]: campo === 'etapasEspecificas' ? valor.split('\n').map((l) => l.trim()).filter(Boolean) : valor } : item);
  }

  function aprovar()
  {
    const mapa: Record<string, AnotacaoDemanda> = {};
    for (const item of sugestoes)
    {
      const notaInformal = (notas[item.codigo] ?? '').trim();
      if (notaInformal) mapa[item.codigo] = { ...anotacoes[item.codigo], notaInformal };
    }
    for (const item of sugestoes)
    {
      mapa[item.codigo] = {
        ...mapa[item.codigo],
        ...(item.porQueExecutivo ? { porque: item.porQueExecutivo } : {}),
        ...(item.etapasEspecificas.length ? { etapas: item.etapasEspecificas } : {}),
        ...(item.justificativaAtraso ? { justificativaAtraso: item.justificativaAtraso } : {}),
      };
    }
    aoConfirmar(mapa, { resumo, sustenta, encaminhamentos });
  }
</script>

<div class="fundo" role="presentation" onclick={aoFechar}></div>
<section class="modal" aria-labelledby="titulo-triagem">
  <header>
    <div>
      <span class="etiqueta">Triagem</span>
      <h2 id="titulo-triagem">{passo === 1 ? 'O que só você pode dizer' : 'Revise antes de aprovar'}</h2>
    </div>
    <button type="button" class="link" onclick={aoFechar}>Pular agora</button>
  </header>

  {#if passo === 1}
    <div class="rolagem">
      <p class="dica">Escreva só nas que quiser. Ao gerar, a IA lê o CSV e as suas notas das demandas abaixo e sugere o porquê, as etapas e o resumo da semana. Você revisa antes de salvar. O que você tirar fica com o texto do CSV.</p>
      <h3>Comentar agora <span>{paraComentar.length}</span></h3>
      {#if paraComentar.length}
        <ul>
          {#each paraComentar as card (card.codigo)}
            <li>
              <div class="linha">
                <p><b class="maquina">{card.codigo}</b> {card.assunto || card.titulo}</p>
                <button type="button" class="link" onclick={() => tirar(card.codigo)}>Tirar</button>
              </div>
              <span>{motivo(card)}</span>
              {#if contextoCsv(card)}<span class="csv">{contextoCsv(card)}</span>{/if}
              <textarea rows="2" placeholder="Opcional. Se ficar vazio, a IA usa o texto do CSV." value={notas[card.codigo] ?? ''} oninput={(e) => (notas = { ...notas, [card.codigo]: e.currentTarget.value })}></textarea>
            </li>
          {/each}
        </ul>
      {:else}
        <p class="dica">Nenhuma demanda nesta lista. O lote fica com o que veio no CSV.</p>
      {/if}
      {#if comCsv.length}
        <h3>Ficam com o CSV <span>{comCsv.length}</span></h3>
        <ul class="csv-lista">
          {#each comCsv as card (card.codigo)}
            <li>
              <p><b class="maquina">{card.codigo}</b> {card.assunto || card.titulo}</p>
              <button type="button" class="link" onclick={() => trazer(card.codigo)}>Comentar</button>
            </li>
          {/each}
        </ul>
      {/if}
    </div>
    {#if erro}<p class="aviso">{erro}</p>{/if}
    <footer>
      <button type="button" disabled={enviando || !notasPreenchidas} onclick={guardarSemIa}>Guardar o que escrevi</button>
      <button type="button" class="principal" disabled={enviando || !paraComentar.length} onclick={gerar}>{enviando ? 'Gerando...' : `Gerar textos com IA (${Math.min(40, paraComentar.length)})`}</button>
    </footer>
  {:else}
    <div class="rolagem">
    <label>Resumo da gestão <textarea rows="3" bind:value={resumo}></textarea></label>
    <label>O que a semana sustenta <textarea rows="3" bind:value={sustenta}></textarea></label>
    <label>Encaminhamentos para a diretoria <textarea rows="3" bind:value={encaminhamentos}></textarea></label>
    <p class="dica">Apague ou tire o que não quiser. O que sair da lista não entra no relatório.</p>
    <ul>
      {#each sugestoes as item (item.codigo)}
        <li>
          <div class="linha">
            <b class="maquina">{item.codigo}</b>
            <button type="button" class="link" onclick={() => (sugestoes = sugestoes.filter((atual) => atual.codigo !== item.codigo))}>Tirar</button>
          </div>
          <label>Por quê <textarea rows="2" value={item.porQueExecutivo} oninput={(e) => editar(item.codigo, 'porQueExecutivo', e.currentTarget.value)}></textarea></label>
          <label>Etapas, uma por linha <textarea rows="3" value={item.etapasEspecificas.join('\n')} oninput={(e) => editar(item.codigo, 'etapasEspecificas', e.currentTarget.value)}></textarea></label>
          {#if item.justificativaAtraso !== null}
            <label>Atraso <textarea rows="2" value={item.justificativaAtraso ?? ''} oninput={(e) => editar(item.codigo, 'justificativaAtraso', e.currentTarget.value)}></textarea></label>
          {/if}
        </li>
      {:else}
        <li>Nenhuma sugestão ficou nesta lista.</li>
      {/each}
    </ul>
    </div>
    <footer>
      <button type="button" onclick={() => (passo = 1)}>Voltar</button>
      <button type="button" class="principal" onclick={aprovar}>Aprovar as que ficaram</button>
    </footer>
  {/if}
</section>

<style>
  .fundo
  {
    position: fixed;
    inset: 0;
    z-index: var(--z-modal);
    background: color-mix(in oklch, var(--color-ink) 76%, transparent);
  }
  .modal
  {
    position: fixed;
    z-index: var(--z-modal);
    top: 50%;
    left: 50%;
    transform: translate(-50%, -50%);
    display: flex;
    flex-direction: column;
    width: min(720px, calc(100vw - 32px));
    max-height: min(92vh, 860px);
    overflow: hidden;
    padding: 20px;
    background: var(--s-painel);
    color: var(--t-1);
    border: 1px solid var(--l-controle);
    border-radius: var(--radius-panel);
    box-shadow: var(--shadow-focus);
  }
  header, footer
  {
    display: flex;
    flex: none;
    justify-content: space-between;
    align-items: center;
    gap: 12px;
  }
  footer { margin-top: 12px; }
  h2 { margin: 2px 0 0; font-size: var(--font-size-lg); }
  .etiqueta { color: var(--t-3); font-size: var(--font-size-xs); }
  .dica { margin: 12px 0 0; }
  .rolagem
  {
    flex: 1;
    min-height: 0;
    overflow: auto;
  }
  h3
  {
    display: flex;
    justify-content: space-between;
    margin: 16px 0 0;
    font-size: var(--font-size-md);
  }
  h3 span { color: var(--t-3); font-weight: 500; }
  .linha
  {
    display: flex;
    justify-content: space-between;
    gap: 8px;
    align-items: flex-start;
  }
  .linha p { margin: 0; }
  .csv { color: var(--t-3); }
  ul.csv-lista li
  {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 8px;
  }
  ul.csv-lista p { margin: 0; }
  ul
  {
    list-style: none;
    min-height: 0;
    margin: 12px 0 0;
    padding: 0;
    display: grid;
    gap: 12px;
  }
  li
  {
    display: grid;
    gap: 6px;
    padding: 10px;
    background: var(--s-campo);
    border: 1px solid var(--l-controle);
    border-radius: var(--radius-panel);
  }
  span, .dica { color: var(--t-2); font-size: var(--font-size-label); }
  label { display: grid; gap: 4px; margin-top: 8px; }
  textarea { width: 100%; background: var(--s-canvas); }
  .aviso { color: var(--erro); }
  .maquina { font-family: var(--fonte-mono); }
  button.link
  {
    border: none;
    background: none;
    padding: 0;
    color: var(--t-2);
    font-size: var(--font-size-label);
    text-decoration: underline;
  }
</style>
