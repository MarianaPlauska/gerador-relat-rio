<script lang="ts">
  import { agoraLocal, estaConcluido, type CardSnapshot } from '@supervisao/core';
  import type { Dados, GovernancaSemana } from '#lib/armazenamento.ts';
  import { copiar } from '#lib/saidas.ts';
  import { dataCurta } from '#lib/semana.ts';
  import Badge from '#lib/ui/Badge.svelte';
  import Drawer from '#lib/ui/Drawer.svelte';
  import { cardParaPausar, novoPrazoSugerido, radar48h, scriptRenegociacao, type ItemRadar } from './motorFluxo.ts';

  let { dados, semana, cards, hoje, garantirGov, gravarAgora }: {
    dados: Dados;
    semana: string;
    cards: CardSnapshot[];
    hoje: string;
    garantirGov: () => GovernancaSemana;
    gravarAgora: () => void;
  } = $props();

  const gov = $derived<GovernancaSemana>(dados.governancaSemanal?.[semana] ?? {});
  const itens = $derived(radar48h(cards, semana, hoje, gov.prazoAssumido));
  const renegociadas = $derived(Object.entries(gov.renegociacoes ?? {}));
  const dono = (c: CardSnapshot) => c.responsavelEtapaAtual ?? c.responsaveis[0];
  const nome = (id?: string) => dados.pessoas.find((p) => p.id === id)?.nome ?? id ?? 'Sem responsável';
  const titulo = (codigo: string) => cards.find((c) => c.codigo === codigo)?.titulo ?? '';

  let aberto = $state(false);
  let item = $state<ItemRadar | undefined>();
  let gestor = $state('');
  let chamados = $state(0);
  let horas = $state(0);
  let novaData = $state('');
  let pausar = $state('');
  let editada = $state<string | undefined>();
  let copiado = $state(false);

  const opcoesPausar = $derived(item ? cards.filter((c) => c.codigo !== item!.card.codigo && !estaConcluido(c) && dono(c) === dono(item!.card)) : []);
  const gerada = $derived(item ? scriptRenegociacao({ gestor: gestor || 'gestor', codigo: item.card.codigo, prazo: item.prazo, chamados, horas, novaData: novaData || item.prazo, pausar: pausar || undefined }) : '');
  const mensagem = $derived(editada ?? gerada);

  function capacidadeDe(card: CardSnapshot)
  {
    return dados.pessoas.find((p) => p.id === dono(card))?.capacidadeHorasSemana ?? 40;
  }

  function abrir(i: ItemRadar)
  {
    item = i;
    gestor = dados.identificacao.destinatario || '';
    chamados = i.chamadosCriticos;
    horas = i.horasSuporte;
    novaData = novoPrazoSugerido(i.prazo, i.horasSuporte, capacidadeDe(i.card));
    pausar = cardParaPausar(cards, i.card)?.codigo ?? '';
    editada = undefined;
    copiado = false;
    aberto = true;
  }

  function mudarHoras(valor: number)
  {
    horas = valor;
    if (item) novaData = novoPrazoSugerido(item.prazo, valor, capacidadeDe(item.card));
  }

  async function copiarMensagem()
  {
    await copiar(mensagem);
    copiado = true;
    setTimeout(() => (copiado = false), 2000);
  }

  function marcarRenegociado()
  {
    if (!item || !novaData) return;
    const g = garantirGov();
    g.renegociacoes = {
      ...g.renegociacoes,
      [item.card.codigo]: { em: agoraLocal(), prazoOriginal: item.prazo, prazoNovo: novaData, chamadosCriticos: chamados, horasSuporte: horas, mensagem },
    };
    g.prazoAssumido = { ...g.prazoAssumido, [item.card.codigo]: novaData };
    dados.governancaSemanal = { ...dados.governancaSemanal };
    gravarAgora();
    aberto = false;
  }
</script>

<section class="bloco">
  <header>
    <h2>Cards com prazo nos próximos 2 dias úteis</h2>
    <p class="apoio">Entram os que têm menos de 50% das etapas concluídas, ou cujo responsável recebeu suporte crítico na semana.</p>
  </header>
  {#each itens as i (i.card.codigo)}
    {@const reneg = gov.renegociacoes?.[i.card.codigo]}
    <article class="item">
      <div class="info">
        <p><b class="mono">{i.card.codigo}</b> {i.card.titulo || i.card.assunto || 'Sem título'}</p>
        <p class="apoio num">{nome(dono(i.card))}. Prazo {dataCurta(i.prazo)}, {i.diasUteis === 0 ? 'hoje' : `em ${i.diasUteis} ${i.diasUteis === 1 ? 'dia útil' : 'dias úteis'}`}.</p>
        <div class="motivos">
          {#each i.motivos as m (m)}<Badge tone="warning">{m}</Badge>{/each}
          {#if reneg}<Badge tone="success">Renegociado (48h) para {dataCurta(reneg.prazoNovo)}</Badge>{/if}
        </div>
      </div>
      <button type="button" class="ui-button" data-variant={reneg ? 'ghost' : 'primary'} onclick={() => abrir(i)}>Sinalizar risco (48h)</button>
    </article>
  {:else}
    <p class="apoio">Nenhum card com prazo nos próximos 2 dias úteis pede renegociação nesta leitura.</p>
  {/each}
</section>

{#if renegociadas.length}
  <section class="bloco">
    <h2>Sinalizados nesta semana</h2>
    {#each renegociadas as [codigo, r] (codigo)}
      <p class="num"><b class="mono">{codigo}</b> {titulo(codigo)}: de {r.prazoOriginal ? dataCurta(r.prazoOriginal) : '-'} para {dataCurta(r.prazoNovo)}, sinalizado em {dataCurta(r.em.slice(0, 10))}.</p>
    {/each}
  </section>
{/if}

<Drawer bind:open={aberto} title="Aviso de 48h">
  {#if item}
    <div class="form">
      <p class="apoio"><b class="mono">{item.card.codigo}</b>, prazo {dataCurta(item.prazo)}</p>
      <label>Gestor <input class="ui-control" bind:value={gestor} oninput={() => (editada = undefined)} /></label>
      <div class="par">
        <label>Chamados críticos <input class="ui-control num" type="number" min="0" bind:value={chamados} oninput={() => (editada = undefined)} /></label>
        <label>Horas consumidas <input class="ui-control num" type="number" min="0" step="0.5" value={horas} oninput={(e) => { mudarHoras(Number(e.currentTarget.value) || 0); editada = undefined; }} /></label>
      </div>
      <label>Nova data sugerida <input class="ui-control" type="date" bind:value={novaData} oninput={() => (editada = undefined)} /></label>
      <label>Card para pausar na opção 2
        <select class="ui-control" bind:value={pausar} onchange={() => (editada = undefined)}>
          <option value="">Nenhum</option>
          {#each opcoesPausar as c (c.codigo)}<option value={c.codigo}>{c.codigo} {c.titulo ?? ''}</option>{/each}
        </select>
      </label>
      <label>Mensagem <textarea class="ui-control" rows="9" value={mensagem} oninput={(e) => (editada = e.currentTarget.value)}></textarea></label>
      <div class="acoes">
        <button type="button" class="ui-button" onclick={copiarMensagem}>{copiado ? 'Copiada' : 'Copiar mensagem'}</button>
        <button type="button" class="ui-button" data-variant="primary" disabled={!novaData} onclick={marcarRenegociado}>Marcar como renegociado (48h)</button>
      </div>
      <p class="apoio">Marcar muda o prazo assumido para {novaData ? dataCurta(novaData) : 'a nova data'} e guarda a sinalização antecipada para o PDI.</p>
    </div>
  {/if}
</Drawer>

<style>
  .bloco
  {
    display: grid;
    gap: 10px;
    padding: 14px;
    border: 1px solid var(--l-divisor);
    border-radius: var(--raio);
    background: var(--s-painel);
  }
  h2 { margin: 0; font-size: 1rem; }
  p { margin: 0; font-size: 0.84rem; }
  .apoio { color: var(--t-3); font-size: 0.76rem; }
  .num { font-variant-numeric: tabular-nums; }
  .mono { font-family: var(--fonte-mono); }
  .item { display: flex; flex-wrap: wrap; align-items: center; gap: 10px 16px; padding: 10px 0; border-top: 1px solid var(--l-divisor); }
  .info { flex: 1; min-width: 240px; display: grid; gap: 4px; }
  .motivos { display: flex; flex-wrap: wrap; gap: 6px; }
  .form { display: grid; gap: 10px; }
  .form label { display: grid; gap: 4px; color: var(--t-2); font-size: 0.76rem; }
  .par { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
  textarea { resize: vertical; font-size: 0.82rem; line-height: 1.45; }
  .acoes { display: flex; flex-wrap: wrap; gap: 8px; }
</style>
