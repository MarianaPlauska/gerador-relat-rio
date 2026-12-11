<script lang="ts">
  import { agoraLocal, estaConcluido, somarDias, vencendoEm48h, type CardSnapshot } from '@supervisao/core';
  import type { AcaoQuartaItem, Dados, GovernancaSemana } from '#lib/armazenamento.ts';
  import { copiar } from '#lib/saidas.ts';
  import { dataCurta } from '#lib/semana.ts';
  import { Button, DataTable, EmptyState, Input, Select, SideDrawer, StatusLozenge } from '#lib/ui/index.ts';
  import
  {
    cardParaPausar, categoriaDoTipo, novoPrazoSugerido, progressoDe, radar48h, scriptRenegociacao,
    type ItemRadar,
  } from '#lib/fluxo/motorFluxo.ts';
  import { aplicarEtapas } from './etapas.ts';

  let {
    dados,
    semana,
    cards,
    hoje,
    avisoLeitura,
    garantirGov,
    publicarGov,
    gravarAgora,
  }: {
    dados: Dados;
    semana: string;
    cards: CardSnapshot[];
    hoje: string;
    avisoLeitura: string;
    garantirGov: () => GovernancaSemana;
    publicarGov: () => void;
    gravarAgora: () => void;
  } = $props();

  const gov = $derived<GovernancaSemana>(dados.governancaSemanal?.[semana] ?? {});
  const preparados = $derived(aplicarEtapas(cards, gov));
  const dono = (card: CardSnapshot) => card.responsavelEtapaAtual ?? card.responsaveis[0];
  const nome = (id?: string) => dados.pessoas.find((pessoa) => pessoa.id === id)?.nome ?? id ?? 'Sem responsável';

  function temBloqueio(card: CardSnapshot): boolean
  {
    if (card.etapaAtualStatus === 'parada_na_fila') return true;
    const texto = [
      ...(card.motivosRisco ?? []),
      ...(card.avisosLeitura ?? []),
      card.comentario ?? '',
      card.impactoSemana ?? '',
      card.descricaoCompleta ?? '',
    ].join(' ');
    return /⚑|🚩|bloqueio|bloquead/i.test(texto);
  }

  const itens = $derived.by(() =>
  {
    const base = radar48h(preparados, semana, hoje, gov.prazoAssumido);
    const codigos = new Set(base.map((item) => item.card.codigo));
    const comPrazo = preparados.map((card) => (gov.prazoAssumido?.[card.codigo] ? { ...card, vencimento: gov.prazoAssumido[card.codigo] } : card));
    const extras: ItemRadar[] = [];
    for (const vencendo of vencendoEm48h(comPrazo, hoje))
    {
      if (codigos.has(vencendo.card.codigo)) continue;
      const card = preparados.find((item) => item.codigo === vencendo.card.codigo);
      if (!card || categoriaDoTipo(card.sistema) === 'suporte' || !temBloqueio(card)) continue;
      extras.push({
        card,
        prazo: vencendo.data,
        diasUteis: vencendo.diasUteis,
        progresso: progressoDe(card),
        motivos: ['Bloqueio'],
        chamadosCriticos: 0,
        horasSuporte: 0,
      });
    }
    return [...base, ...extras];
  });
  const selos = $derived(Object.entries(gov.renegociacoes ?? {}).map(([codigo, reneg]) => ({
    id: codigo,
    cells: {
      codigo,
      de: reneg.prazoOriginal ? dataCurta(reneg.prazoOriginal) : '-',
      para: dataCurta(reneg.prazoNovo),
      em: `${dataCurta(reneg.em.slice(0, 10))} ${reneg.em.slice(11, 16)}`,
    },
  })));

  let aberto = $state(false);
  let codigoAberto = $state('');
  let gestor = $state('');
  let chamadosTexto = $state('0');
  let horasTexto = $state('0');
  let novaData = $state('');
  let pausar = $state('');
  let editada = $state<string | undefined>();
  let copiado = $state(false);
  let resumoCopiado = $state(false);
  let feedbackQuarta = $state('');
  let notasDestrave = $state<Record<string, string>>({});

  function registrarAcaoQuarta(codigo: string, status: AcaoQuartaItem['status'], nota?: string)
  {
    const g = garantirGov();
    const atual = g.acoesQuarta?.[codigo];
    const textoNota = (nota ?? notasDestrave[codigo] ?? atual?.nota ?? '').trim();
    g.acoesQuarta = {
      ...g.acoesQuarta,
      [codigo]: {
        status,
        ...(textoNota ? { nota: textoNota } : {}),
        em: agoraLocal(),
      },
    };
    if (status === 'adiado')
    {
      g.prazoAssumido = { ...g.prazoAssumido, [codigo]: somarDias(semana, 11) };
    }
    publicarGov();
    gravarAgora();
    feedbackQuarta = status === 'adiado'
      ? `${codigo} movido para a próxima semana.`
      : status === 'cobrado'
        ? `Cobrança registrada para ${codigo}.`
        : `${codigo} marcado como encaminhado.`;
  }

  async function marcarBloqueioTerceiro(entrada: ItemRadar)
  {
    const g = garantirGov();
    const resp = nome(dono(entrada.card)).split(' ')[0] ?? 'time';
    g.causaPorItem = { ...g.causaPorItem, [entrada.card.codigo]: 'Bloqueio externo' };
    registrarAcaoQuarta(entrada.card.codigo, 'encaminhado', 'Bloqueio de terceiro');
    feedbackQuarta = `${entrada.card.codigo} marcado como bloqueio de terceiro.`;
    await copiar(`Oi ${resp}, ${entrada.card.codigo} (${entrada.card.titulo || entrada.card.assunto || 'demanda'}) está parado por um terceiro. O prazo desta semana fica protegido até o destravarem.`);
  }

  async function cobrarItem(entrada: ItemRadar)
  {
    const resp = nome(dono(entrada.card)).split(' ')[0] ?? 'time';
    const dep = gov.dependenciaPorItem?.[entrada.card.codigo];
    const texto = dep
      ? `Oi ${resp}, tudo bem? Como está o destrave de ${entrada.card.codigo} (${entrada.card.titulo || entrada.card.assunto || 'demanda'}), que depende de ${dep}? Precisamos alinhar ainda hoje para proteger o prazo da semana.`
      : `Oi ${resp}, tudo bem? Como está o andamento de ${entrada.card.codigo} (${entrada.card.titulo || entrada.card.assunto || 'demanda'})? O prazo vence em ${entrada.diasUteis === 0 ? 'hoje' : `${entrada.diasUteis} dia(s) útil(is)`}. Precisa de algum destrave?`;
    await copiar(texto);
    registrarAcaoQuarta(entrada.card.codigo, 'cobrado');
  }

  async function copiarResumoQuarta()
  {
    const linhasResumo = itens.length
      ? itens.map((entrada) =>
      {
        const acao = gov.acoesQuarta?.[entrada.card.codigo];
        const statusTxt = acao ? ` [${acao.status}${acao.nota ? `: ${acao.nota}` : ''}]` : '';
        return `- ${entrada.card.codigo} (${nome(dono(entrada.card)).split(' ')[0]}): ${entrada.card.titulo || entrada.card.assunto || 'Sem título'} | ${entrada.motivos.join(', ')}${statusTxt}`;
      })
      : ['- Nenhuma entrega em risco crítico na checagem de quarta.'];
    const texto = [
      `Resumo de quarta-feira (Radar das 48h) - Semana de ${dataCurta(semana)}`,
      ...linhasResumo,
    ].join('\n');
    await copiar(texto);
    resumoCopiado = true;
    setTimeout(() => (resumoCopiado = false), 2200);
  }

  const item = $derived(itens.find((entrada) => entrada.card.codigo === codigoAberto));
  const chamados = $derived(Math.max(0, Number(chamadosTexto) || 0));
  const horasNum = $derived(Math.max(0, Number(horasTexto.replace(',', '.')) || 0));
  const opcoesPausar = $derived(item
    ? preparados.filter((card) => card.codigo !== item.card.codigo && !estaConcluido(card) && dono(card) === dono(item.card) && categoriaDoTipo(card.sistema) !== 'suporte')
    : []);
  const gerada = $derived(item
    ? scriptRenegociacao({
      gestor: gestor || 'gestor',
      codigo: item.card.codigo,
      prazo: item.prazo,
      chamados,
      horas: horasNum,
      novaData: novaData || item.prazo,
      pausar: pausar || undefined,
    })
    : '');
  const mensagem = $derived(editada ?? gerada);

  function capacidadeDe(card: CardSnapshot)
  {
    return dados.pessoas.find((pessoa) => pessoa.id === dono(card))?.capacidadeHorasSemana ?? 40;
  }

  function abrir(entrada: ItemRadar)
  {
    codigoAberto = entrada.card.codigo;
    gestor = dados.identificacao.destinatario || '';
    chamadosTexto = String(entrada.chamadosCriticos);
    horasTexto = String(entrada.horasSuporte);
    novaData = novoPrazoSugerido(entrada.prazo, entrada.horasSuporte, capacidadeDe(entrada.card));
    pausar = cardParaPausar(preparados, entrada.card)?.codigo ?? '';
    editada = undefined;
    copiado = false;
    aberto = true;
  }

  function mudarHoras(valor: string)
  {
    horasTexto = valor;
    editada = undefined;
    if (item) novaData = novoPrazoSugerido(item.prazo, Math.max(0, Number(valor.replace(',', '.')) || 0), capacidadeDe(item.card));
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
      [item.card.codigo]: {
        em: agoraLocal(),
        prazoOriginal: item.prazo,
        prazoNovo: novaData,
        chamadosCriticos: chamados,
        horasSuporte: horasNum,
        mensagem,
      },
    };
    g.prazoAssumido = { ...g.prazoAssumido, [item.card.codigo]: novaData };
    publicarGov();
    gravarAgora();
    aberto = false;
  }
</script>

<section class="bloco">
  <header class="topo-radar">
    <div>
      <p class="nota">{avisoLeitura}</p>
      <h2>Entregas com prazo em até 2 dias úteis</h2>
      <p class="nota">Entram as que têm menos de 50% das etapas feitas, bloqueio, ou impacto de Suporte Kitu crítico.</p>
    </div>
    <Button variant="secondary" size="compact" onclick={copiarResumoQuarta}>
      {resumoCopiado ? 'Resumo copiado' : 'Copiar resumo de quarta'}
    </Button>
  </header>
  {#if feedbackQuarta}<p class="nota" role="status">{feedbackQuarta}</p>{/if}
  {#if !itens.length}
    <EmptyState title="Nenhuma entrega na janela" text="Nenhum prazo nos próximos 2 dias úteis pede sinalização nesta leitura." />
  {:else}
    <ul>
      {#each itens as entrada (entrada.card.codigo)}
        {@const reneg = gov.renegociacoes?.[entrada.card.codigo]}
        {@const acao = gov.acoesQuarta?.[entrada.card.codigo]}
        <li>
          <div class="item-corpo">
            <p><strong>{entrada.card.codigo}</strong> {entrada.card.titulo || entrada.card.assunto || 'Sem título'}</p>
            <p class="nota">
              {nome(dono(entrada.card))}. {entrada.diasUteis === 0 ? 'Vence hoje' : `Vence em ${entrada.diasUteis} ${entrada.diasUteis === 1 ? 'dia útil' : 'dias úteis'}`}.
              {#if acao} · Ação: <strong>{acao.status}</strong>{acao.nota ? ` (${acao.nota})` : ''}{/if}
            </p>
            <div class="selos">
              {#each entrada.motivos as motivo (motivo)}
                <StatusLozenge tone="warn">{motivo}</StatusLozenge>
              {/each}
              {#if reneg}<StatusLozenge tone="info">Renegociado (48h)</StatusLozenge>{/if}
            </div>
            <div class="destrave-linha">
              <Input
                label={`Ação de destrave (${entrada.card.codigo})`}
                value={notasDestrave[entrada.card.codigo] ?? acao?.nota ?? ''}
                placeholder="Ex.: Cobrado retorno do cliente ou ajuste de escopo"
                aodigitar={(valor) => (notasDestrave = { ...notasDestrave, [entrada.card.codigo]: valor })}
              />
              <div class="acoes-item">
                <Button variant="ghost" size="compact" onclick={() => registrarAcaoQuarta(entrada.card.codigo, 'encaminhado')}>
                  {acao?.status === 'encaminhado' ? 'Encaminhado' : 'Marcar encaminhado'}
                </Button>
                <Button variant="ghost" size="compact" onclick={() => cobrarItem(entrada)}>Cobrar</Button>
                <Button variant="ghost" size="compact" onclick={() => marcarBloqueioTerceiro(entrada)}>Bloqueio de terceiro</Button>
                <Button variant="ghost" size="compact" onclick={() => registrarAcaoQuarta(entrada.card.codigo, 'adiado')}>Mover p/ próx. semana</Button>
                <Button variant="secondary" size="compact" onclick={() => abrir(entrada)}>Gerar script (48h)</Button>
              </div>
            </div>
          </div>
        </li>
      {/each}
    </ul>
  {/if}
</section>

{#if selos.length}
  <DataTable
    columns={[
      { id: 'codigo', label: 'Card', kind: 'code' },
      { id: 'de', label: 'Prazo original', kind: 'date' },
      { id: 'para', label: 'Prazo novo', kind: 'date' },
      { id: 'em', label: 'Comprovação', kind: 'date' },
    ]}
    rows={selos}
    caption="Selos Renegociado (48h) desta semana"
  />
{/if}

<SideDrawer bind:open={aberto} title="Script executivo (48h)">
  {#if item}
    <div class="form">
      <p class="nota">{item.card.codigo}, prazo {dataCurta(item.prazo)}</p>
      <Input label="Gestor" value={gestor} aodigitar={(valor) => { gestor = valor; editada = undefined; }} />
      <Input label="Chamados críticos" type="number" min="0" step="1" value={chamadosTexto} aodigitar={(valor) => { chamadosTexto = valor; editada = undefined; }} />
      <Input label="Horas consumidas" type="number" min="0" step="0.5" value={horasTexto} aodigitar={mudarHoras} />
      <Input label="Nova data sugerida" type="date" value={novaData} aodigitar={(valor) => { novaData = valor; editada = undefined; }} />
      <Select
        label="Card para pausar na opção 2"
        value={pausar}
        options={[{ id: '', label: 'Nenhum' }, ...opcoesPausar.map((card) => ({ id: card.codigo, label: `${card.codigo} ${card.titulo ?? ''}` }))]}
        aomudar={(valor) => { pausar = valor; editada = undefined; }}
      />
      <label class="script">
        <span>Script executivo (48h)</span>
        <textarea rows="8" value={mensagem} oninput={(evento) => (editada = evento.currentTarget.value)}></textarea>
      </label>
      <div class="acoes">
        <Button variant="secondary" onclick={copiarMensagem}>{copiado ? 'Copiado' : 'Copiar script'}</Button>
        <Button variant="primary" disabled={!novaData} onclick={marcarRenegociado}>Registrar selo Renegociado (48h)</Button>
      </div>
      <p class="nota">O selo grava a data e a hora desta sinalização e passa o prazo assumido para {novaData ? dataCurta(novaData) : 'a nova data'}.</p>
    </div>
  {/if}
</SideDrawer>

<style>
  .bloco,
  .form
  {
    display: grid;
    gap: var(--space-12);
  }
  h2
  {
    margin: 0;
    color: var(--color-ink);
    font-family: var(--font-display);
    font-size: var(--font-size-md);
    font-weight: 600;
  }
  p { margin: 0; color: var(--color-ink); font-family: var(--font-ui); font-size: var(--font-size-ui); }
  .nota { color: var(--color-muted); font-size: var(--font-size-sm); }
  strong { font-family: var(--font-mono); font-weight: 500; }
  ul
  {
    display: grid;
    gap: var(--space-8);
    margin: 0;
    padding: 0;
    list-style: none;
  }
  li
  {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-12);
    padding-bottom: var(--space-12);
    border-bottom: 1px solid var(--color-line);
  }
  .selos,
  .acoes,
  .topo-radar,
  .acoes-item
  {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-8);
  }
  .topo-radar
  {
    align-items: end;
    justify-content: space-between;
  }
  .item-corpo,
  .destrave-linha
  {
    display: grid;
    gap: var(--space-8);
    width: 100%;
  }
  .script
  {
    display: grid;
    gap: var(--space-4);
    color: var(--color-muted);
    font-family: var(--font-ui);
    font-size: var(--font-size-sm);
    font-weight: 600;
  }
  textarea
  {
    width: 100%;
    min-height: calc(var(--space-64) * 3);
    padding: var(--space-12);
    border: 1px solid var(--color-line-strong);
    border-radius: var(--radius-control);
    background: var(--color-field);
    color: var(--color-ink);
    font-family: var(--font-ui);
    font-size: var(--font-size-ui);
    font-weight: 400;
    line-height: 1.45;
    resize: vertical;
  }
</style>
