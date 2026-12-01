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

  const motivo = (card: CardSnapshot) =>
  {
    const data = card.vencimento ?? card.previsao;
    if (data && data < hoje) return `Data ${data.slice(8, 10)}/${data.slice(5, 7)} já passou`;
    if (/⚑|🚩/.test(descricaoDe(card))) return 'Tem bandeira de bloqueio';
    return 'Descrição curta demais para a diretoria';
  };

  async function gerar()
  {
    enviando = true;
    erro = '';
    const pedido = montarPedidoIa(cards, hoje, Object.fromEntries(Object.entries(notas).map(([codigo, notaInformal]) => [codigo, { notaInformal }])), semana);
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
    const mapa: Record<string, AnotacaoDemanda> = { ...anotacoes };
    for (const [codigo, notaInformal] of Object.entries(notas)) if (notaInformal.trim()) mapa[codigo] = { ...mapa[codigo], notaInformal };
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
    <p class="dica">{grupos.precisam.length} {grupos.precisam.length === 1 ? 'demanda pede' : 'demandas pedem'} uma frase sua. {grupos.prontas.length} já têm descrição longa e a IA pode sintetizar.</p>
    {#if !grupos.precisam.length}<p class="dica">Nenhuma data vencida, bandeira ou descrição curta neste lote. Pode gerar as sugestões direto.</p>{/if}
    <ul>
      {#each grupos.precisam as card (card.codigo)}
        <li>
          <b class="maquina">{card.codigo}</b> {card.assunto || card.titulo}
          <span>{motivo(card)}</span>
          <textarea rows="2" placeholder="Ex.: dependendo da Daiane confirmar os dados da GSH" value={notas[card.codigo] ?? ''} oninput={(e) => (notas = { ...notas, [card.codigo]: e.currentTarget.value })}></textarea>
        </li>
      {/each}
    </ul>
    {#if erro}<p class="aviso">{erro}</p>{/if}
    <footer>
      <button type="button" class="principal" disabled={enviando} onclick={gerar}>{enviando ? 'Gerando...' : 'Gerar sugestões com IA'}</button>
    </footer>
  {:else}
    <label>Resumo da gestão <textarea rows="3" bind:value={resumo}></textarea></label>
    <label>O que a semana sustenta <textarea rows="3" bind:value={sustenta}></textarea></label>
    <label>Encaminhamentos para a diretoria <textarea rows="3" bind:value={encaminhamentos}></textarea></label>
    <ul>
      {#each sugestoes as item (item.codigo)}
        <li>
          <b class="maquina">{item.codigo}</b>
          <label>Por quê <textarea rows="2" value={item.porQueExecutivo} oninput={(e) => editar(item.codigo, 'porQueExecutivo', e.currentTarget.value)}></textarea></label>
          <label>Etapas, uma por linha <textarea rows="3" value={item.etapasEspecificas.join('\n')} oninput={(e) => editar(item.codigo, 'etapasEspecificas', e.currentTarget.value)}></textarea></label>
          {#if item.justificativaAtraso !== null}
            <label>Atraso <textarea rows="2" value={item.justificativaAtraso ?? ''} oninput={(e) => editar(item.codigo, 'justificativaAtraso', e.currentTarget.value)}></textarea></label>
          {/if}
        </li>
      {/each}
    </ul>
    <footer>
      <button type="button" onclick={() => (passo = 1)}>Voltar</button>
      <button type="button" class="principal" onclick={aprovar}>Aprovar tudo</button>
    </footer>
  {/if}
</section>

<style>
  .fundo
  {
    position: fixed;
    inset: 0;
    z-index: 900;
    background: rgb(8 12 20 / 76%);
  }
  .modal
  {
    position: fixed;
    z-index: 901;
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
    border-radius: 12px;
    box-shadow: 0 18px 50px rgb(0 0 0 / 45%);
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
  h2 { margin: 2px 0 0; font-size: 1.25rem; }
  .etiqueta { color: var(--t-3); font-size: 0.72rem; }
  .dica { margin: 12px 0 0; }
  ul
  {
    list-style: none;
    min-height: 0;
    margin: 12px 0 0;
    padding: 0;
    display: grid;
    gap: 12px;
    overflow: auto;
  }
  li
  {
    display: grid;
    gap: 6px;
    padding: 10px;
    background: var(--s-campo);
    border: 1px solid var(--l-controle);
    border-radius: 8px;
  }
  span, .dica { color: var(--t-2); font-size: 0.82rem; }
  label { display: grid; gap: 4px; margin-top: 8px; }
  textarea { width: 100%; background: var(--s-canvas); }
  .aviso { color: var(--erro); }
  .maquina { font-family: var(--fonte-mono); }
</style>
