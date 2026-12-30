<script lang="ts">
  import { agoraLocal, estaConcluido, segundaDaSemana, somarDias, type CardSnapshot } from '@supervisao/core';
  import type { Dados, GovernancaSemana, IntercorrenciaSemana, SlotDiario } from '#lib/armazenamento.ts';
  import { pessoaPeloNome } from '#lib/minhasDemandas.ts';
  import { lerSessao } from '#lib/sessao.ts';
  import { dataCurta } from '#lib/semana.ts';
  import { slotsAtivos } from '#lib/semana/matrizSemana.ts';
  import { avaliarSemanaPesada, ehCritico } from '#lib/semana/acordos.ts';
  import { desfazerMudanca, foraDaSemana, moverParaSemana, tirarDaSemana, type Desfazer } from '#lib/semana/checklistSemana.ts';
  import { configDe } from '#lib/fluxo/motorFluxo.ts';
  import { Button, Icon, IconButton, Input, MetricBar, Select } from '#lib/ui/index.ts';
  import { horasDaDemanda, nomeDoDono } from '#lib/visao.ts';

  let {
    dados,
    semana,
    projeto,
    gravar,
  }: {
    dados: Dados;
    semana: string;
    projeto: string;
    gravar: () => void;
  } = $props();

  const nomeSessao = (lerSessao()?.nome ?? '').replace(/MPlauska/gi, 'Mariana Coutinho');
  const hoje = agoraLocal().slice(0, 10);
  const sexta = $derived(somarDias(semana, 4));
  const gov = $derived<GovernancaSemana>(dados.governancaSemanal?.[semana] ?? {});
  const pessoa = $derived(pessoaPeloNome(dados, nomeSessao));
  const NOME = $derived(pessoa?.nome ?? (nomeSessao || 'Mariana Coutinho'));
  const primeiroNome = $derived(NOME.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().split(' ')[0] ?? '');
  const acoesDoDia = $derived(slotsAtivos(gov.slotsDia)
    .filter((slot) => !!pessoa && slot.pessoa === pessoa.id && slot.dia === hoje)
    .sort((a, b) => Number(b.origem === 'gestao') - Number(a.origem === 'gestao') || a.codigo.localeCompare(b.codigo)));
  const capacidade = $derived(pessoa?.capacidadeHorasSemana || 40);

  const foto = $derived(
    dados.fotos
      .filter((item) => (item.pasta ?? dados.prefixo ?? 'DEV').toUpperCase() === projeto.toUpperCase() && item.data <= sexta && (item.cards?.length ?? 0) > 0)
      .sort((a, b) => a.data.localeCompare(b.data))
      .at(-1),
  );

  function daPessoa(card: CardSnapshot): boolean
  {
    if (pessoa && (card.responsavelEtapaAtual === pessoa.id || card.responsaveis?.includes(pessoa.id))) return true;
    const dono = (nomeDoDono(card, dados.pessoas) || card.responsavelEtapaAtual || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    return !!primeiroNome && dono.includes(primeiroNome);
  }

  const tarefas = $derived((foto?.cards ?? []).filter((card) => daPessoa(card) && !foraDaSemana(gov, card.codigo) && !/cancel/.test((card.statusCard ?? '').toLowerCase())));
  const intercorrencias = $derived((gov.intercorrencias ?? []).filter((item) => item.pessoa === NOME));
  const horasInter = $derived(intercorrencias.reduce((soma, item) => soma + (item.horas || 0), 0));
  const horasPlanejadas = $derived(tarefas
    .filter((card) => !gov.checklistFeito?.[card.codigo] && !estaConcluido(card))
    .reduce((soma, card) => soma + horasDaDemanda(card), 0));
  const usado = $derived(Math.round((horasPlanejadas + horasInter) * 10) / 10);

  let descricao = $state('');
  let horasTexto = $state('');

  function garantir(): GovernancaSemana
  {
    dados.governancaSemanal ??= {};
    dados.governancaSemanal[semana] ??= {};
    return dados.governancaSemanal[semana]!;
  }

  function publicar()
  {
    dados.governancaSemanal = { ...dados.governancaSemanal };
    gravar();
  }

  function prazoDe(card: CardSnapshot): string
  {
    const prazo = (gov.prazoAssumido?.[card.codigo] || card.vencimento || card.previsao || '').slice(0, 10);
    return prazo ? dataCurta(prazo) : 'sem prazo';
  }

  function alternar(codigo: string)
  {
    const g = garantir();
    const feito = { ...g.checklistFeito };
    if (feito[codigo]) delete feito[codigo];
    else feito[codigo] = agoraLocal();
    g.checklistFeito = feito;
    publicar();
  }

  function alternarAcao(slot: SlotDiario)
  {
    const g = garantir();
    const feita = slot.estadoDia === 'feita';
    g.slotsDia = {
      ...g.slotsDia,
      [slot.id]: { ...slot, estadoDia: feita ? (slot.diaOriginal ? 'prorrogada' : 'acao_do_dia') : 'feita', feitoEm: feita ? undefined : agoraLocal(), atualizadoEm: agoraLocal() },
    };
    publicar();
  }

  function horasDe(valor: string): number
  {
    return Math.max(0, Number(String(valor).replace(',', '.')) || 0);
  }

  function registrar(evento: SubmitEvent)
  {
    evento.preventDefault();
    const texto = descricao.trim();
    const horas = horasDe(horasTexto);
    if (!texto || horas <= 0) return;
    const item: IntercorrenciaSemana = {
      id: `ic-${Date.now()}`,
      descricao: texto,
      horas,
      em: agoraLocal(),
      pessoa: NOME,
    };
    const g = garantir();
    g.intercorrencias = [...(g.intercorrencias ?? []), item];
    publicar();
    descricao = '';
    horasTexto = '';
  }

  const pendentes = $derived(tarefas.filter((card) => !gov.checklistFeito?.[card.codigo] && !estaConcluido(card)));
  // semana que já passou não recebe demanda
  const semanasDestino = $derived([-7, 7, 14, 21, 28].map((dias) => somarDias(semana, dias)).filter((data) => data >= segundaDaSemana(hoje)));
  let destinoEscolhido = $state('');
  const destino = $derived(semanasDestino.includes(destinoEscolhido) ? destinoEscolhido : semanasDestino.find((data) => data > semana) ?? '');
  let mudanca = $state<{ texto: string; copia: Desfazer } | undefined>();

  const contar = (codigos: string[]) => (codigos.length === 1 ? codigos[0] : `${codigos.length} demandas`);

  function tirar(codigos: string[])
  {
    const copia = tirarDaSemana(dados, semana, codigos, agoraLocal());
    mudanca = { texto: `${contar(codigos)} fora da semana de ${dataCurta(semana)}.`, copia };
    publicar();
  }

  function mover(codigos: string[])
  {
    const copia = moverParaSemana(dados, semana, destino, codigos, agoraLocal());
    mudanca = { texto: `${contar(codigos)} na semana de ${dataCurta(destino)}.`, copia };
    publicar();
  }

  function desfazer()
  {
    if (!mudanca) return;
    desfazerMudanca(dados, mudanca.copia);
    mudanca = undefined;
    publicar();
  }

  let enviando = $state(false);
  let avisoSunfy = $state('');

  async function enviarSunfy()
  {
    enviando = true;
    avisoSunfy = '';
    try
    {
      const itens = [
        ...pendentes.map((card) => ({
          codigo: card.codigo,
          titulo: card.titulo || card.assunto || 'Sem título',
          etapa: card.etapaAtual,
          projeto,
          dia: (gov.prazoAssumido?.[card.codigo] || card.vencimento || card.previsao || '').slice(0, 10) || undefined,
          prioridade: card.prioridadeCard,
        })),
        ...intercorrencias.map((item) => ({
          codigo: item.id,
          titulo: item.descricao,
          projeto,
          dia: item.em.slice(0, 10),
          observacao: `${item.horas.toLocaleString('pt-BR')} h de intercorrência`,
          tipo: 'intercorrencia',
        })),
      ];
      const resposta = await fetch('/api/sunfy/enviar', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ itens }),
      });
      const corpo = await resposta.json().catch(() => ({})) as { erro?: string; total?: number; erros?: number };
      if (!resposta.ok) avisoSunfy = corpo.erro || `SunFy indisponível (${resposta.status}).`;
      else
      {
        const enviados = (corpo.total ?? 0) - (corpo.erros ?? 0);
        avisoSunfy = `${enviados} ${enviados === 1 ? 'enviado' : 'enviados'} para o SunFy${corpo.erros ? `, ${corpo.erros} com erro` : ''}`;
      }
    }
    catch
    {
      avisoSunfy = 'Sem conexão com o servidor do OrbisOS.';
    }
    finally
    {
      enviando = false;
    }
  }

  const config = $derived(configDe(dados.fluxo));
  const semanaPesada = $derived(avaliarSemanaPesada({
    semana,
    ocupacaoPct: capacidade > 0 ? (usado / capacidade) * 100 : 0,
    horasSuporte: horasInter,
    bufferSuporteH: Math.round(capacidade * ((pessoa ? config.bufferPorPessoa[pessoa.id] : undefined) ?? config.bufferPct)) / 100,
    criticosAbertos: pendentes.filter(ehCritico).length,
  }));
  let avisoSinal = $state('');
  let ultimaTentativa = '';

  // só manda quando o estado muda; semana leve sem sinal anterior não precisa avisar
  $effect(() =>
  {
    if (primeiroNome !== 'mariana') return;
    const { semana: chaveSemana, pesada, motivos } = semanaPesada;
    const chave = `orbis-sunfy-sinal:${chaveSemana}`;
    const enviado = localStorage.getItem(chave);
    const tentativa = `${chaveSemana}:${pesada}`;
    if (enviado === String(pesada) || (enviado === null && !pesada) || ultimaTentativa === tentativa) return;
    ultimaTentativa = tentativa;
    fetch('/api/sunfy/sinal', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ semana: chaveSemana, semanaPesada: pesada, motivos }),
    })
      .then(async (resposta) =>
      {
        const corpo = await resposta.json().catch(() => ({})) as { erro?: string };
        if (!resposta.ok) { avisoSinal = corpo.erro || `SunFy indisponível (${resposta.status}).`; return; }
        localStorage.setItem(chave, String(pesada));
        avisoSinal = pesada ? 'SunFy avisado: modo proteção.' : 'SunFy avisado: semana voltou ao normal.';
      })
      .catch(() => { avisoSinal = 'Sem conexão com o servidor do OrbisOS.'; });
  });

  function remover(id: string)
  {
    const g = garantir();
    g.intercorrencias = (g.intercorrencias ?? []).filter((item) => item.id !== id);
    publicar();
  }
</script>

<section class="checklist" aria-label={`Checklist de ${NOME}`}>
  <header>
    <h2>Meu checklist</h2>
    <p>{NOME} · {dataCurta(semana)} a {dataCurta(sexta)}</p>
    {#if primeiroNome === 'mariana'}
    <div class="sunfy">
      <Button type="button" variant="ghost" size="compact" disabled={enviando || (!pendentes.length && !intercorrencias.length)} onclick={enviarSunfy}>
        {enviando ? 'Enviando' : 'Enviar para SunFy'}
      </Button>
      {#if avisoSunfy}<span class="aviso" role="status">{avisoSunfy}</span>{/if}
    </div>
    {/if}
  </header>
  <MetricBar label="Planejado + intercorrências / capacidade útil" used={usado} capacity={capacidade} />
  {#if semanaPesada.pesada}
    <p class="pesada" role="status">Semana pesada: {semanaPesada.motivos.join(', ')}.{#if primeiroNome === 'mariana' && avisoSinal} {avisoSinal}{/if}</p>
  {:else if primeiroNome === 'mariana' && avisoSinal}
    <p class="aviso" role="status">{avisoSinal}</p>
  {/if}

  {#if acoesDoDia.length}
    <section class="dia" aria-label="Ação do dia">
      <h3>Ação do dia</h3>
      <ul>
        {#each acoesDoDia as slot (slot.id)}
          <li class:feita={slot.estadoDia === 'feita'}>
            <label>
              <input type="checkbox" checked={slot.estadoDia === 'feita'} onchange={() => alternarAcao(slot)} />
              <span>
                <strong>{slot.codigo}</strong>
                {slot.titulo || 'Sem título'}
              </span>
              {#if slot.origem === 'gestao'}<span class="cadeado" role="img" aria-label="Travado pela gestão" title="Travado pela gestão"><Icon name="lock" /></span>{/if}
            </label>
            <span class="meta">{[slot.janelaHorario, slot.esforcoDiaH ? `${slot.esforcoDiaH.toLocaleString('pt-BR')} h` : ''].filter(Boolean).join(' · ')}</span>
          </li>
        {/each}
      </ul>
    </section>
  {/if}

  {#if pendentes.length}
    <div class="lote">
      {#if destino}
        <Select
          label="Mover para"
          value={destino}
          options={semanasDestino.map((data) => ({ id: data, label: `Semana de ${dataCurta(data)}` }))}
          aomudar={(valor) => { destinoEscolhido = valor; }}
        />
        <Button type="button" variant="secondary" onclick={() => mover(pendentes.map((card) => card.codigo))}>Mover abertas</Button>
      {/if}
      <Button type="button" variant="ghost" onclick={() => tirar(pendentes.map((card) => card.codigo))}>Limpar semana</Button>
    </div>
  {/if}
  {#if mudanca}
    <div class="mudanca" role="status">
      <span>{mudanca.texto}</span>
      <Button type="button" variant="ghost" size="compact" onclick={desfazer}>Desfazer</Button>
    </div>
  {/if}

  {#if tarefas.length}
    <ul>
      {#each tarefas as card (card.codigo)}
        {@const feito = !!gov.checklistFeito?.[card.codigo] || estaConcluido(card)}
        <li>
          <label>
            <input type="checkbox" checked={feito} onchange={() => alternar(card.codigo)} />
            <span>
              <strong>{card.codigo}</strong>
              {card.titulo || card.assunto || 'Sem título'}
            </span>
          </label>
          <div class="fim">
            <span class="meta">{horasDaDemanda(card)}h · {prazoDe(card)} · {card.prioridadeCard || 'sem prioridade'}</span>
            {#if !feito}
              {#if destino}
                <IconButton variant="ghost" label={`Mover ${card.codigo} para a semana de ${dataCurta(destino)}`} onclick={() => mover([card.codigo])}>
                  {#snippet icon()}<Icon name={destino < semana ? 'arrowLeft' : 'arrowRight'} />{/snippet}
                </IconButton>
              {/if}
              <IconButton variant="ghost" label={`Apagar ${card.codigo} desta semana`} onclick={() => tirar([card.codigo])}>
                {#snippet icon()}<Icon name="trash" />{/snippet}
              </IconButton>
            {/if}
          </div>
        </li>
      {/each}
    </ul>
  {:else}
    <p class="vazio">Nenhuma demanda no seu nome nesta semana.</p>
  {/if}

  {#if intercorrencias.length}
    <ul class="imprevistos">
      {#each intercorrencias as item (item.id)}
        <li>
          <span>{item.descricao} · {item.horas.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}h</span>
          <Button type="button" variant="ghost" size="compact" onclick={() => remover(item.id)}>Tirar</Button>
        </li>
      {/each}
    </ul>
  {/if}

  <form class="linha" onsubmit={registrar}>
    <Input label="Intercorrência" bind:value={descricao} placeholder="Suporte cliente X" />
    <Input label="Horas" type="number" min="0" step="0.5" bind:value={horasTexto} placeholder="1,5" />
    <Button type="submit" variant="secondary" size="compact" disabled={!descricao.trim() || !(horasDe(horasTexto) > 0)}>Registrar intercorrência</Button>
  </form>
</section>

<style>
  .checklist
  {
    display: grid;
    gap: var(--space-12);
  }
  header
  {
    display: grid;
    gap: var(--space-4);
  }
  h2, p, span
  {
    margin: 0;
    color: var(--color-ink);
    font-family: var(--font-ui);
    font-size: var(--font-size-ui);
  }
  h2
  {
    font-family: var(--font-display);
    font-size: var(--font-size-md);
    font-weight: 600;
  }
  header p, .vazio, .meta
  {
    color: var(--color-muted);
    font-size: var(--font-size-sm);
  }
  .sunfy
  {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-8);
  }
  .aviso
  {
    color: var(--color-muted);
    font-size: var(--font-size-sm);
    font-variant-numeric: tabular-nums;
  }
  .pesada
  {
    margin: 0;
    color: var(--color-warn);
    font-size: var(--font-size-sm);
    font-variant-numeric: tabular-nums;
  }
  h3
  {
    margin: 0;
    color: var(--color-ink);
    font-family: var(--font-display);
    font-size: var(--font-size-ui);
    font-weight: 600;
  }
  .dia
  {
    display: grid;
    gap: var(--space-4);
  }
  .dia li.feita span { color: var(--color-muted); text-decoration: line-through; }
  .cadeado
  {
    display: inline-flex;
    color: var(--color-muted);
  }
  .cadeado :global(svg) { width: 12px; height: 12px; }
  ul
  {
    display: grid;
    gap: 0;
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
    gap: var(--space-8);
    padding: var(--space-8) 0;
    border-bottom: 1px solid var(--color-line);
  }
  label
  {
    display: flex;
    align-items: center;
    gap: var(--space-8);
    min-width: 0;
  }
  strong
  {
    font-family: var(--font-mono);
    font-weight: 500;
  }
  .lote
  {
    display: flex;
    flex-wrap: wrap;
    align-items: end;
    gap: var(--space-8);
  }
  .mudanca
  {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-8);
  }
  .fim
  {
    display: flex;
    flex: none;
    align-items: center;
    gap: var(--space-4);
    margin-left: auto;
  }
  li > label { flex: 1 1 16rem; }
  @media (width <= 640px)
  {
    .fim :global(button) { width: var(--space-40); height: var(--space-40); }
  }
  .linha
  {
    display: flex;
    flex-wrap: wrap;
    align-items: end;
    gap: var(--space-8);
  }
  .linha :global(label)
  {
    flex: 1 1 12rem;
  }
</style>
