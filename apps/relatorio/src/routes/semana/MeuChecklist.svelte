<script lang="ts">
  import { prefersReducedMotion } from 'svelte/motion';
  import { slide } from 'svelte/transition';
  import { agoraLocal, estaConcluido, segundaDaSemana, somarDias, type CardSnapshot } from '@supervisao/core';
  import type { Dados, GovernancaSemana, IntercorrenciaSemana, SlotDiario } from '#lib/armazenamento.ts';
  import type { DadosOrbis } from '#lib/demandas/crudDemandas.ts';
  import { foraDoPlano } from '#lib/demandas/entrada.ts';
  import { pessoaPeloNome } from '#lib/minhasDemandas.ts';
  import { lerSessao } from '#lib/sessao.ts';
  import { dataCurta } from '#lib/semana.ts';
  import { slotsAtivos } from '#lib/semana/matrizSemana.ts';
  import { avaliarSemanaPesada, ehCritico } from '#lib/semana/acordos.ts';
  import { concluidaNaSemana, concluirDemanda, desfazerMudanca, foraDaSemana, moverParaSemana, reabrirDemanda, tirarDaSemana, voltarParaSemana, type Desfazer } from '#lib/semana/checklistSemana.ts';
  import { configDe } from '#lib/fluxo/motorFluxo.ts';
  import { Button, Icon, IconButton, Input, MetricBar, Select, Tabs } from '#lib/ui/index.ts';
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

  function peso(card: CardSnapshot): number
  {
    if (ehCritico(card)) return 0;
    if (/alta/i.test(card.prioridadeCard ?? '')) return 1;
    return /baixa/i.test(card.prioridadeCard ?? '') ? 3 : 2;
  }

  const prazoDe = (card: CardSnapshot) => (gov.prazoAssumido?.[card.codigo] || card.vencimento || card.previsao || '').slice(0, 10);

  const semPlano = $derived(foraDoPlano(dados as DadosOrbis, sexta));
  const minhas = $derived((foto?.cards ?? []).filter((card) => daPessoa(card) && !semPlano.has(card.codigo) && !/cancel/.test((card.statusCard ?? '').toLowerCase())));
  const concluidas = $derived(minhas.filter((card) => concluidaNaSemana(gov, card, semana)));
  const fora = $derived(minhas.filter((card) => !concluidaNaSemana(gov, card, semana) && !estaConcluido(card) && foraDaSemana(gov, card.codigo)));
  const pendentes = $derived(minhas
    .filter((card) => !concluidaNaSemana(gov, card, semana) && !estaConcluido(card) && !foraDaSemana(gov, card.codigo))
    .sort((a, b) => peso(a) - peso(b) || (prazoDe(a) || '9999').localeCompare(prazoDe(b) || '9999') || a.codigo.localeCompare(b.codigo)));
  const intercorrencias = $derived((gov.intercorrencias ?? []).filter((item) => item.pessoa === NOME));
  const horasInter = $derived(intercorrencias.reduce((soma, item) => soma + (item.horas || 0), 0));
  const horasPlanejadas = $derived(pendentes.reduce((soma, card) => soma + horasDaDemanda(card), 0));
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

  function detalheDe(card: CardSnapshot): string
  {
    const prazo = prazoDe(card);
    const horas = horasDaDemanda(card);
    return [
      /normal/i.test(card.prioridadeCard ?? '') ? '' : card.prioridadeCard,
      prazo && `${prazo < hoje ? 'venceu' : 'até'} ${dataCurta(prazo)}`,
      horas > 0 && `${horas.toLocaleString('pt-BR')}h`,
    ].filter(Boolean).join(' · ');
  }

  function motivoFora(card: CardSnapshot): string
  {
    if (gov.saiuDaMeta?.[card.codigo]?.motivo === 'tirado_do_checklist') return 'Apagada desta semana';
    const prazo = gov.prazoAssumido?.[card.codigo] ?? '';
    return prazo && segundaDaSemana(prazo) !== semana ? `Movida para a semana de ${dataCurta(segundaDaSemana(prazo))}` : 'Movida para outra semana';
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
    registrando = false;
  }

  // semana que já passou não recebe demanda
  const semanasDestino = $derived([-7, 7, 14, 21, 28].map((dias) => somarDias(semana, dias)).filter((data) => data >= segundaDaSemana(hoje)));
  let destinoEscolhido = $state('');
  const destino = $derived(semanasDestino.includes(destinoEscolhido) ? destinoEscolhido : semanasDestino.find((data) => data > semana) ?? '');
  let aba = $state('abertas');
  let mostrarTodas = $state(false);
  let opcoesAbertas = $state(false);
  let registrando = $state(false);
  const NA_ENTRADA = 6;
  const visiveis = $derived(mostrarTodas ? pendentes : pendentes.slice(0, NA_ENTRADA));
  const saida = $derived({ duration: prefersReducedMotion.current ? 0 : 260, delay: prefersReducedMotion.current ? 0 : 160 });

  // o aviso de uma demanda some sozinho; o de várias fica até a próxima ação, para dar tempo de desfazer
  let mudanca = $state.raw<{ texto: string; varias: boolean; voltar: () => void } | undefined>();
  $effect(() =>
  {
    if (!mudanca || mudanca.varias) return;
    const relogio = setTimeout(() => { mudanca = undefined; }, 6000);
    return () => clearTimeout(relogio);
  });

  function avisar(texto: string, codigos: string[], voltar: () => void)
  {
    mudanca = { texto, varias: codigos.length > 1, voltar };
    opcoesAbertas = false;
    publicar();
  }

  const devolver = (copia: Desfazer) => () => desfazerMudanca(dados, copia);

  const contar = (codigos: string[]) => (codigos.length === 1 ? codigos[0] : `${codigos.length} demandas`);

  function concluir(codigo: string)
  {
    if (!foto) return;
    avisar(`${codigo} concluída.`, [codigo], concluirDemanda(dados as DadosOrbis, semana, foto, codigo, NOME, agoraLocal()));
  }

  function reabrir(codigo: string)
  {
    if (!foto) return;
    reabrirDemanda(dados as DadosOrbis, semana, foto, codigo, NOME, agoraLocal());
    mudanca = undefined;
    publicar();
  }

  function tirar(codigos: string[])
  {
    const copia = tirarDaSemana(dados, semana, codigos, agoraLocal());
    avisar(codigos.length === 1 ? `${codigos[0]} apagada desta semana.` : `${codigos.length} demandas apagadas desta semana.`, codigos, devolver(copia));
  }

  function mover(codigos: string[])
  {
    const copia = moverParaSemana(dados, semana, destino, codigos, agoraLocal());
    avisar(`${contar(codigos)} na semana de ${dataCurta(destino)}.`, codigos, devolver(copia));
  }

  function voltar(codigo: string)
  {
    avisar(`${codigo} voltou para esta semana.`, [codigo], devolver(voltarParaSemana(dados, semana, [codigo])));
  }

  function desfazer()
  {
    mudanca?.voltar();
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
          dia: prazoDe(card) || undefined,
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

{#snippet texto(card: CardSnapshot, detalhe: string)}
  <span class="texto">
    <span class="titulo">{card.titulo || card.assunto || 'Sem título'}</span>
    <span class="meta"><span class="codigo">{card.codigo}</span>{detalhe ? ` · ${detalhe}` : ''}</span>
  </span>
{/snippet}

<section class="checklist" aria-label={`Checklist de ${NOME}`}>
  <header>
    <div>
      <h2>Meu checklist</h2>
      <p>{dataCurta(semana)} a {dataCurta(sexta)}</p>
    </div>
    <IconButton variant="ghost" label="Opções da semana" expanded={opcoesAbertas} onclick={() => { opcoesAbertas = !opcoesAbertas; }}>
      {#snippet icon()}<Icon name="more" />{/snippet}
    </IconButton>
  </header>

  {#if opcoesAbertas}
    <div class="opcoes">
      {#if destino}
        <Select
          label="Mover para"
          value={destino}
          options={semanasDestino.map((data) => ({ id: data, label: `Semana de ${dataCurta(data)}` }))}
          aomudar={(valor) => { destinoEscolhido = valor; }}
        />
        <Button type="button" variant="secondary" disabled={!pendentes.length} onclick={() => mover(pendentes.map((card) => card.codigo))}>Mover abertas</Button>
      {/if}
      <Button type="button" variant="secondary" disabled={!pendentes.length} onclick={() => tirar(pendentes.map((card) => card.codigo))}>Limpar semana</Button>
      {#if primeiroNome === 'mariana'}
        <Button type="button" variant="ghost" disabled={enviando || (!pendentes.length && !intercorrencias.length)} onclick={enviarSunfy}>
          {enviando ? 'Enviando' : 'Enviar para SunFy'}
        </Button>
        {#if avisoSunfy || avisoSinal}<p class="aviso" role="status">{avisoSunfy || avisoSinal}</p>{/if}
      {/if}
    </div>
  {/if}

  <MetricBar label="Carga da semana" used={usado} capacity={capacidade} />
  {#if semanaPesada.pesada}
    <p class="pesada" role="status">Semana pesada: {semanaPesada.motivos.join(', ')}.</p>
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

  <Tabs
    label="Situação das demandas"
    bind:value={aba}
    items={[
      { id: 'abertas', label: 'Abertas', count: pendentes.length },
      { id: 'concluidas', label: 'Concluídas', count: concluidas.length },
      { id: 'fora', label: 'Fora da semana', count: fora.length },
    ]}
  />

  {#if aba === 'abertas'}
    <ul>
      {#each visiveis as card (card.codigo)}
        <li class="aberta" out:slide={saida}>
          <label>
            <input type="checkbox" aria-label={`Concluir ${card.codigo}`} onchange={() => concluir(card.codigo)} />
            {@render texto(card, detalheDe(card))}
          </label>
          <div class="fim">
            {#if destino}
              <IconButton variant="ghost" label={`Mover ${card.codigo} para a semana de ${dataCurta(destino)}`} onclick={() => mover([card.codigo])}>
                {#snippet icon()}<Icon name={destino < semana ? 'arrowLeft' : 'arrowRight'} />{/snippet}
              </IconButton>
            {/if}
            <IconButton variant="ghost" label={`Apagar ${card.codigo} desta semana`} onclick={() => tirar([card.codigo])}>
              {#snippet icon()}<Icon name="trash" />{/snippet}
            </IconButton>
          </div>
        </li>
      {:else}
        <li class="vazio">{minhas.length ? 'Nada aberto nesta semana.' : 'Nenhuma demanda no seu nome nesta semana.'}</li>
      {/each}
    </ul>
    {#if pendentes.length > NA_ENTRADA}
      <div>
        <Button type="button" variant="ghost" onclick={() => { mostrarTodas = !mostrarTodas; }}>
          {mostrarTodas ? 'Mostrar menos' : `Mostrar mais ${pendentes.length - NA_ENTRADA}`}
        </Button>
      </div>
    {/if}
  {:else if aba === 'concluidas'}
    <ul>
      {#each concluidas as card (card.codigo)}
        <li class="concluida">
          {@render texto(card, `concluída em ${dataCurta((gov.checklistFeito?.[card.codigo] || card.concluidoEm || '').slice(0, 10))}`)}
          <div class="fim">
            <IconButton variant="ghost" label={`Reabrir ${card.codigo}`} onclick={() => reabrir(card.codigo)}>
              {#snippet icon()}<Icon name="undo" />{/snippet}
            </IconButton>
          </div>
        </li>
      {:else}
        <li class="vazio">Nada concluído nesta semana.</li>
      {/each}
    </ul>
  {:else}
    <ul>
      {#each fora as card (card.codigo)}
        <li>
          {@render texto(card, motivoFora(card))}
          <div class="fim">
            <IconButton variant="ghost" label={`Voltar ${card.codigo} para esta semana`} onclick={() => voltar(card.codigo)}>
              {#snippet icon()}<Icon name="undo" />{/snippet}
            </IconButton>
          </div>
        </li>
      {:else}
        <li class="vazio">Nada apagado ou movido nesta semana.</li>
      {/each}
    </ul>
  {/if}

  {#if intercorrencias.length}
    <section class="dia" aria-label="Intercorrências">
      <h3>Intercorrências</h3>
      <ul>
        {#each intercorrencias as item (item.id)}
          <li>
            <span class="texto">{item.descricao} · {item.horas.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}h</span>
            <div class="fim">
              <IconButton variant="ghost" label={`Apagar intercorrência ${item.descricao}`} onclick={() => remover(item.id)}>
                {#snippet icon()}<Icon name="trash" />{/snippet}
              </IconButton>
            </div>
          </li>
        {/each}
      </ul>
    </section>
  {/if}

  {#if registrando}
    <form class="linha" onsubmit={registrar}>
      <Input label="Intercorrência" bind:value={descricao} placeholder="Suporte cliente X" />
      <Input label="Horas" type="number" min="0" step="0.5" bind:value={horasTexto} placeholder="1,5" />
      <Button type="submit" variant="secondary" disabled={!descricao.trim() || !(horasDe(horasTexto) > 0)}>Registrar</Button>
      <Button type="button" variant="ghost" onclick={() => { registrando = false; }}>Cancelar</Button>
    </form>
  {:else}
    <div>
      <Button type="button" variant="ghost" onclick={() => { registrando = true; }}><Icon name="plus" /> Intercorrência</Button>
    </div>
  {/if}

  {#if mudanca}
    <div class="mudanca" role="status">
      <span>{mudanca.texto}</span>
      <Button type="button" variant="ghost" onclick={desfazer}>Desfazer</Button>
    </div>
  {/if}
</section>

<style>
  .checklist
  {
    display: grid;
    gap: var(--space-12);
  }
  header
  {
    display: flex;
    align-items: start;
    justify-content: space-between;
    gap: var(--space-8);
  }
  .opcoes
  {
    display: flex;
    flex-wrap: wrap;
    align-items: end;
    gap: var(--space-8);
    padding-bottom: var(--space-12);
    border-bottom: 1px solid var(--color-line);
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
  .aviso
  {
    flex-basis: 100%;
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
    gap: var(--space-12);
    min-width: 0;
    cursor: pointer;
  }
  input[type='checkbox']
  {
    flex: none;
    width: calc(var(--space-16) + var(--space-4));
    height: calc(var(--space-16) + var(--space-4));
    margin: 0;
    accent-color: var(--color-accent);
    cursor: pointer;
  }
  .texto
  {
    display: grid;
    flex: 1;
    gap: var(--space-4);
    min-width: 0;
    overflow-wrap: anywhere;
  }
  .meta { font-variant-numeric: tabular-nums; }
  .codigo { color: inherit; font-size: inherit; }
  .aberta:has(input:checked) .titulo,
  .concluida .titulo
  {
    color: var(--color-muted);
    text-decoration: line-through;
  }
  strong
  {
    font-family: var(--font-mono);
    font-weight: 500;
  }
  .mudanca
  {
    position: fixed;
    right: var(--space-16);
    bottom: calc(var(--space-48) + var(--space-8));
    z-index: var(--z-status);
    display: flex;
    align-items: center;
    gap: var(--space-8);
    padding: var(--space-4) var(--space-4) var(--space-4) var(--space-12);
    border: 1px solid var(--color-line-strong);
    border-radius: var(--radius-control);
    background: var(--color-canvas);
  }
  .fim
  {
    display: flex;
    flex: none;
    align-items: center;
    gap: var(--space-4);
    margin-left: auto;
  }
  li > label { flex: 1; }
  @media (width <= 640px)
  {
    .fim :global(button), header :global(button) { width: var(--space-40); height: var(--space-40); }
    .checklist :global(button) { min-height: var(--space-40); }
    .checklist :global([role='tab']) { min-height: var(--space-40); padding: 0 var(--space-8); }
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
