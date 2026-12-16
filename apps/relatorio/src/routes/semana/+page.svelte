<script lang="ts">
  import { goto } from '$app/navigation';
  import { page } from '$app/state';
  import { agoraLocal, estaConcluido, nomesMarca, segundaDaSemana, somarDias, type MarcaInterativa } from '@supervisao/core';
  import { carregar, salvar, salvarAgora, type Dados, type GovernancaSemana, type TratativaRetorno } from '#lib/armazenamento.ts';
  import { chaveLinkVivo } from '#lib/exportacao/linkVivo.ts';
  import { capacidadeComBuffer, configDe, slePorTipo } from '#lib/fluxo/motorFluxo.ts';
  import { enviarResposta } from '#lib/links.ts';
  import { textoDoErro } from '#lib/nuvem.svelte.ts';
  import { criaCicloDependencia, montarCadeiasDependencia, montarExcedentesImpacto, montarQuadroPessoas } from '#lib/governanca/impactoSemana.ts';
  import { metaDoMes } from '#lib/governanca.ts';
  import { analisarConsumoTempo, analisarExcedente, calcularProbabilidadePdi } from '#lib/previsao/analiseTempo.ts';
  import { consolidarMemoriaProjeto, migrarMemoriaLocal } from '#lib/previsao/memoriaHistorica.ts';
  import { montarMotorProbabilistico } from '#lib/previsao/motorProbabilistico.ts';
  import PrevisaoOndas from '#lib/previsao/PrevisaoOndas.svelte';
  import RadarInteligencia from '#lib/inteligencia/RadarInteligencia.svelte';
  import { retornosItens, retornosResumo, sincronizarRetornosComDados, type ItemRetornoSemana } from '#lib/retornosResumo.svelte.ts';
  import { dossieDaFila } from '#lib/dossie/dossieDaFila.ts';
  import { gerarParecerAgente } from '#lib/dossie/agenteDecisao.ts';
  import { exportarPdfDossieCliente } from '#lib/dossie/exportarPdfDossie.ts';
  import { gerarResumoExecutivoPadrao } from '#lib/dossie/resumoExecutivo.ts';
  import { analisarSemana } from '#lib/semana/analiseSemanal.ts';
  import { fotoAnteriorDoProjeto } from '#lib/governanca/classificacao.ts';
  import { dataCurta } from '#lib/semana.ts';
  import AjudaFormula from '#lib/semana/AjudaFormula.svelte';
  import MapaDependencias from '#lib/semana/MapaDependencias.svelte';
  import { lerContextoBarra } from '#lib/shell/contexto.ts';
  import { BarChart, Button, DataTable, Icon, Input, LineChart, MetricCard, SegmentedControl, Select, SideDrawer, Tabs } from '#lib/ui/index.ts';
  import { fotosDoProjeto, leituraParaPlanejar } from '#lib/visao.ts';
  import Fechar from './Fechar.svelte';
  import MatrizSemana from './MatrizSemana.svelte';
  import MeuChecklist from './MeuChecklist.svelte';
  import PulsoSemana from './PulsoSemana.svelte';
  import { aplicarEtapas } from './etapas.ts';
  import { comDonoCadastrado, comLeitura, historicoDoBacklog, semanaNoCiclo } from './fila.ts';
  import GavetasSaida from './GavetasSaida.svelte';
  import Planejar from './Planejar.svelte';
  import Radar from './Radar.svelte';
  import TermometroAcordos from './TermometroAcordos.svelte';

  let dados = $state<Dados>(carregar());
  $effect(() =>
  {
    migrarMemoriaLocal(dados);
    salvar($state.snapshot(dados));
  });

  const hoje = agoraLocal().slice(0, 10);
  const guardado = lerContextoBarra();
  let semana = $state(guardado.semana ?? segundaDaSemana(hoje));
  let projeto = $state(guardado.projeto ?? dados.registros.at(-1)?.pasta ?? dados.prefixo ?? 'DEV');
  $effect(() =>
  {
    window.dispatchEvent(new CustomEvent('orbis-contexto', { detail: { semana, projeto } }));
  });
  $effect(() =>
  {
    const ouvir = (evento: Event) =>
    {
      const detalhe = (evento as CustomEvent<{ projeto?: string; semana?: string }>).detail ?? {};
      if (detalhe.projeto && detalhe.projeto !== projeto) projeto = detalhe.projeto;
      if (detalhe.semana && detalhe.semana !== semana) semana = detalhe.semana;
    };
    window.addEventListener('orbis-contexto', ouvir);
    return () => window.removeEventListener('orbis-contexto', ouvir);
  });

  const abaPedida = page.url.searchParams.get('aba');
  let aba = $state<'visao' | 'matriz' | 'planejar' | 'radar' | 'fechar' | 'checklist'>(
    abaPedida === 'matriz' || abaPedida === 'planejar' || abaPedida === 'radar' || abaPedida === 'fechar' || abaPedida === 'checklist' ? abaPedida : 'visao',
  );
  let gavetaPdf = $state(false);
  let gavetaLinkVivo = $state(false);
  let gavetaDependencias = $state(false);
  let gavetaRetornos = $state(false);
  let rascunhoRetorno = $state<Record<string, string>>({});
  let erroRetorno = $state('');
  let novaDepOrigem = $state('');
  let novaDepBloqueador = $state('');
  let erroDep = $state('');
  let abertoPessoas = $state(false);
  let abertoExcedentes = $state(false);
  let abertoDependencias = $state(false);
  let abertoPrevisao = $state(false);
  let abertoGraficos = $state(false);

  const sexta = $derived(somarDias(semana, 4));
  const leitura = $derived(leituraParaPlanejar(dados, semana, sexta, projeto));
  const foto = $derived(leitura.foto);
  const cards = $derived(comDonoCadastrado(foto?.cards ?? [], dados.pessoas));
  const fotoSexta = $derived(fotosDoProjeto(dados, projeto, true)
    .filter((item) => item.data >= semana && item.data <= sexta)
    .sort((a, b) => a.data.localeCompare(b.data))
    .at(-1) ?? leitura.foto);
  const cardsSexta = $derived(comDonoCadastrado(fotoSexta?.cards ?? [], dados.pessoas));
  const config = $derived(configDe(dados.fluxo));
  const sle = $derived(slePorTipo(fotosDoProjeto(dados, projeto, true), config));
  const historico = $derived(comLeitura(historicoDoBacklog(dados, semana, projeto), foto, semana));
  const fluxo = $derived(historico.filter((linha) => linha.entradas !== undefined || linha.saidas !== undefined));
  const prazo = $derived(historico.filter((linha) => linha.prazoPct !== undefined));
  const backlog = $derived(historico.filter((linha) => linha.backlog !== undefined));
  const qualidade = $derived(historico.filter((linha) => linha.qualidadePct !== undefined));
  const linhaAtual = $derived(historico.find((linha) => linha.semana === semana) ?? historico.at(-1));
  const medidasFila = $derived(historico.filter((linha) => linha.saidasOk !== undefined));
  const saidasNaMaioria = $derived(medidasFila.length > 0 && medidasFila.filter((linha) => linha.saidasOk).length * 2 > medidasFila.length);
  const cresceu = $derived(!!linhaAtual?.cresceu2Seguidas);
  const ciclo = $derived(semanaNoCiclo(semana));
  const gov = $derived<GovernancaSemana>(dados.governancaSemanal?.[semana] ?? {});
  const pessoas = $derived(dados.pessoas.filter((pessoa) => !pessoa.removidaDaOrganizacao));
  const abertas = $derived(aplicarEtapas(cards.filter((card) => !estaConcluido(card)), gov));
  const capacidades = $derived(pessoas.map((pessoa) => capacidadeComBuffer(pessoa, abertas, config)));
  const capacidadeTotal = $derived(capacidades.reduce((soma, p) => soma + p.capacidade, 0));
  const excedenteSemana = $derived(analisarExcedente(abertas, gov.extrato, dados.pessoas));
  const memoriaProjeto = $derived(consolidarMemoriaProjeto(dados, projeto));
  const pulso = $derived(analisarSemana({
    dados,
    projeto,
    segunda: semana,
    fotoAtual: foto,
    fotoAnterior: fotoAnteriorDoProjeto(dados, foto, projeto),
    gov,
    historico: memoriaProjeto,
    hoje,
  }));
  const motorProb = $derived(montarMotorProbabilistico({
    semana,
    historico,
    cardsAbertos: abertas,
    memoria: memoriaProjeto,
    capacidadeTotal,
    numDevs: pessoas.length || 1,
    bufferPct: config.bufferPct,
    wipMax: config.wipMax,
    wipAtualFila: abertas.length,
    excedenteHoras: excedenteSemana.totalHoras,
    excedenteCards: excedenteSemana.totalCards,
    escopoOnda: Math.max(1, abertas.length || 10),
    regimeRecesso: 'recesso_24_31',
    incluirFeriadoRj: true,
  }));
  const consumoTempo = $derived(analisarConsumoTempo(abertas, excedenteSemana.codigosExcedente));
  const pdiSemana = $derived(calcularProbabilidadePdi(historico, abertas, sle, metaDoMes(sexta), excedenteSemana.totalHoras, capacidadeTotal));
  const cardsComEtapas = $derived(aplicarEtapas(cards, gov));
  const excedentesImpacto = $derived(montarExcedentesImpacto(abertas, gov, dados.pessoas, excedenteSemana.codigosExcedente));
  const cadeiasDependencia = $derived(montarCadeiasDependencia(cardsComEtapas, gov, dados.pessoas, hoje));
  const quadroPessoas = $derived(montarQuadroPessoas(cardsComEtapas, gov, dados.pessoas, hoje, excedenteSemana.codigosExcedente));
  const fmtHoras = (n: number) => n.toLocaleString('pt-BR', { maximumFractionDigits: 1 });
  const fmt2 = (n: number) => n.toLocaleString('pt-BR', { maximumFractionDigits: 2 });
  // mesmas parcelas que calcularMarkovAtraso e analisarImpactoWip usam, para a ajuda mostrar a conta real
  const wipMetaEquipe = $derived((pessoas.length || 1) * Math.max(1, config.wipMax));
  const pressaoFila = $derived(Math.max(0, abertas.length / wipMetaEquipe - 1) * 0.45);
  const pressaoExcedente = $derived((motorProb.capacidadeTotal > 0 ? excedenteSemana.totalHoras / motorProb.capacidadeTotal : 0) * 0.85 + Math.min(0.25, excedenteSemana.totalCards * 0.04));
  const taxaLittle = $derived(Math.max(0.15, motorProb.vazaoDiariaSistema));

  const tabelaExcedentes = $derived(excedentesImpacto.map((item) => ({
    id: item.codigo,
    tone: 'warn' as const,
    cells: {
      codigo: item.codigo,
      demanda: item.titulo,
      pessoa: item.responsavel,
      horas: item.horas ? `${fmtHoras(item.horas)}h` : '-',
      motivo: item.motivo || 'Não informado',
      impacto: item.resumoImpacto,
    },
  })));
  const tabelaQuadroPessoas = $derived(quadroPessoas.map((p) => ({
    id: p.pessoaId,
    deviation: p.emAtraso > 0 || p.ocupacaoPct > 100,
    cells: {
      pessoa: p.nome,
      planejado: `${p.planejadoQtd} (${fmtHoras(p.planejadoHoras)}h)`,
      excedente: p.excedenteQtd ? `${p.excedenteQtd} (${fmtHoras(p.excedenteHoras)}h)` : '-',
      concluidas: String(p.concluidas),
      atraso: p.emAtraso ? `${p.emAtraso}${p.resumoAtrasos ? ` · ${p.resumoAtrasos}` : ''}` : '0',
      prazo: p.pctNoPrazo === null ? '-' : `${p.pctNoPrazo}%`,
      carga: p.capacidadeHoras > 0 ? `${fmtHoras(p.cargaHoras)}h / ${fmtHoras(p.capacidadeHoras)}h · ${p.ocupacaoPct}%` : `${fmtHoras(p.cargaHoras)}h`,
    },
  })));
  const temGraficos = $derived(
    (excedenteSemana.porPessoa.length ? 1 : 0)
    + (consumoTempo.palavrasChave.length ? 1 : 0)
    + (fluxo.length ? 1 : 0)
    + (prazo.length ? 1 : 0)
    + (backlog.length ? 1 : 0)
    + (qualidade.length ? 1 : 0),
  );
  const avisoLeitura = $derived(!foto
    ? 'Sem leitura do painel até esta sexta. Importe o CSV no Diário do painel.'
    : leitura.fallback
      ? `Usando leitura salva em ${dataCurta(foto.data)}`
      : `Leitura do painel de ${dataCurta(foto.data)}`);
  const numero = (valor: number | undefined, sinal = false) =>
  {
    if (valor === undefined) return '-';
    if (!sinal) return String(valor);
    return `${valor > 0 ? '+' : ''}${valor}`;
  };
  const tabelaFila = $derived(historico.map((linha) => ({
    id: linha.semana,
    deviation: linha.saidasOk === false || linha.cresceu2Seguidas,
    selected: linha.semana === semana,
    cells: {
      semana: dataCurta(linha.semana),
      entradas: numero(linha.entradas),
      saidas: numero(linha.saidas),
      saldo: numero(linha.saldo, true),
      backlog: numero(linha.backlog),
    },
  })));

  const linkVivoAtual = $derived(dados.linksVivosSemana?.[chaveLinkVivo(projeto, semana)]);
  const linkVivoAtivo = $derived(!!linkVivoAtual?.ativo && !!linkVivoAtual?.codigo);

  function garantirGov(): GovernancaSemana
  {
    dados.governancaSemanal ??= {};
    dados.governancaSemanal[semana] ??= {};
    return dados.governancaSemanal[semana]!;
  }

  function publicarGov()
  {
    dados.governancaSemanal = { ...dados.governancaSemanal };
  }

  const gravarAgora = () => salvarAgora($state.snapshot(dados));

  function marcarRevisao(sim: boolean)
  {
    const g = garantirGov();
    g.revisaoSextaFeita = sim;
    publicarGov();
    gravarAgora();
  }

  const opcoesCardsDep = $derived([
    { id: '', label: 'Selecione a tarefa' },
    ...[...cards].sort((a, b) => a.codigo.localeCompare(b.codigo, 'pt-BR')).map((c) => ({
      id: c.codigo,
      label: `${c.codigo} · ${(c.titulo || c.assunto || 'Sem título').slice(0, 46)}`,
    })),
  ]);

  const vinculosManuais = $derived(Object.entries(gov.dependenciaPorItem ?? {}).map(([origem, bloq]) => ({
    origem,
    bloq,
  })));

  function adicionarOuTrocarDependencia(origem: string, bloq: string)
  {
    erroDep = '';
    const o = origem.trim().toUpperCase();
    const b = bloq.trim().toUpperCase();
    if (!o || !b)
    {
      erroDep = 'Escolha as duas tarefas.';
      return;
    }
    if (criaCicloDependencia(o, b, gov, cardsComEtapas))
    {
      erroDep = `Vínculo bloqueado: ${o} depender de ${b} criaria dependência circular ou invertida.`;
      return;
    }
    const g = garantirGov();
    g.dependenciaPorItem = { ...g.dependenciaPorItem, [o]: b };
    publicarGov();
    gravarAgora();
    novaDepOrigem = '';
    novaDepBloqueador = '';
  }

  function removerDependencia(origem: string)
  {
    erroDep = '';
    const g = garantirGov();
    const copia = { ...g.dependenciaPorItem };
    delete copia[origem];
    g.dependenciaPorItem = copia;
    publicarGov();
    gravarAgora();
  }

  const retornosNaSemana = $derived(
    retornosItens.lista
      .filter((item) => item.status !== 'arquivado')
      .sort((a, b) => Number(a.status !== 'aberto') - Number(b.status !== 'aberto')),
  );

  function nomeMarca(marca: string): string
  {
    if (marca === 'ciente' || marca === 'concordo' || marca === 'duvida') return nomesMarca[marca as MarcaInterativa];
    return 'Comentário';
  }

  async function tratarRetorno(item: ItemRetornoSemana, status: TratativaRetorno['status'], enviar: boolean)
  {
    erroRetorno = '';
    const digitado = rascunhoRetorno[item.chave];
    const texto = (digitado ?? item.resposta ?? '').trim();
    if (enviar && status === 'aberto' && !texto)
    {
      erroRetorno = 'Escreva a resposta antes de enviar.';
      return;
    }
    try
    {
      dados.tratativasRetorno = {
        ...dados.tratativasRetorno,
        [item.chave]: {
          status,
          ...(texto ? { resposta: texto } : {}),
          atualizadoEm: agoraLocal(),
        },
      };
      if (enviar && texto)
      {
        const autor = dados.identificacao.elaboradoPor?.trim() || 'Mariana Coutinho';
        await enviarResposta(item.codigoLink, {
          secaoId: item.secaoId,
          ...(item.itemId ? { itemId: item.itemId } : {}),
          texto: `Resposta a ${item.nome}: ${texto}`,
          nome: autor,
          em: agoraLocal(),
        }).catch(() => {});
        rascunhoRetorno = { ...rascunhoRetorno, [item.chave]: '' };
      }
      sincronizarRetornosComDados($state.snapshot(dados) as Dados);
      gravarAgora();
    }
    catch (falha)
    {
      erroRetorno = textoDoErro(falha);
    }
  }

  let exportandoPdf = $state(false);
  let avisoPdf = $state('');

  async function exportarPdfEnxuto(): Promise<void>
  {
    if (exportandoPdf) return;
    exportandoPdf = true;
    avisoPdf = '';
    try
    {
      const dossie = dossieDaFila({
        projeto,
        semana,
        sexta,
        cards: cardsComEtapas,
        pessoas: dados.pessoas,
      });
      const parecer = gerarParecerAgente(dossie);
      const resumo = gerarResumoExecutivoPadrao(dossie);
      const arquivo = await exportarPdfDossieCliente({
        dossie,
        parecer,
        resumoExibido: resumo.resumoDireto,
        itensOrdenados: dossie.ordemCodigos.map((codigo) => dossie.itens[codigo]!).filter(Boolean),
        profundidade: 'diretoria',
      });
      avisoPdf = `PDF baixado: ${arquivo}`;
    }
    catch (falha)
    {
      avisoPdf = textoDoErro(falha);
    }
    finally
    {
      exportandoPdf = false;
    }
  }
</script>

<svelte:head><title>Semana · OrbisOS</title></svelte:head>

<main class="semana">
  <header class="topo">
    <div>
      <h1>Semana</h1>
      <p class="nota">
        {dataCurta(semana)} a {dataCurta(sexta)} · {projeto}{#if ciclo !== undefined && ciclo >= 3} · Modo autônomo{/if}
      </p>
    </div>
    <div class="acoes">
      {#if ciclo === 1 || ciclo === 2}
        <div class="rito">
          <p>Revisão prévia com gestão na sexta anterior</p>
          <SegmentedControl
            label="Revisão prévia com gestão na sexta anterior"
            value={gov.revisaoSextaFeita ? 'sim' : 'nao'}
            emphasis="sim"
            options={[{ id: 'nao', label: 'Ainda não' }, { id: 'sim', label: 'Confirmada' }]}
            onchange={(valor) => marcarRevisao(valor === 'sim')}
          />
        </div>
      {/if}
      <Button variant={retornosResumo.duvidas > 0 ? 'danger' : 'ghost'} size="compact" onclick={() => (gavetaRetornos = true)}>
        Ver retornos ({retornosResumo.total})
      </Button>
      <Button variant="secondary" onclick={() => (gavetaLinkVivo = true)}>
        {#if linkVivoAtivo}<span class="ponto-ativo" aria-hidden="true"></span>{/if}
        <Icon name="copy" />
        Link ao vivo
      </Button>
      <Button variant="secondary" disabled={exportandoPdf} onclick={() => void exportarPdfEnxuto()}>
        <Icon name="pdf" />
        Exportar PDF
      </Button>
      <Button variant="ghost" size="compact" onclick={() => (gavetaPdf = true)}>
        Planilha
      </Button>
    </div>
  </header>

  {#if avisoPdf}<p class="nota" role="status">{avisoPdf}</p>{/if}

  <GavetasSaida {dados} {semana} {sexta} {projeto} {foto} {cards} bind:gavetaPdf bind:gavetaLinkVivo {gravarAgora} />

  <section class="saude" aria-label="Saúde do backlog">
    <div class="faixa">
      <p><span>Entradas</span><strong>{numero(linhaAtual?.entradas)}</strong></p>
      <p><span>Saídas</span><strong>{numero(linhaAtual?.saidas)}</strong></p>
      <p><span>Saldo</span><strong>{numero(linhaAtual?.saldo, true)}</strong></p>
      <p class="resumo-saude">
        <span class:positivo={medidasFila.length > 0 && saidasNaMaioria} class:atencao={medidasFila.length > 0 && !saidasNaMaioria}>
          Saídas ≥ Entradas na maioria das semanas{medidasFila.length ? ` (${medidasFila.filter((linha) => linha.saidasOk).length} de ${medidasFila.length})` : ''}
        </span>
        <span class="separador" aria-hidden="true">·</span>
        <span class:perigo={cresceu}>
          {cresceu ? 'Backlog cresceu por 2 semanas seguidas' : 'Backlog sem 2 semanas seguidas de crescimento'}
        </span>
      </p>
    </div>
  </section>

  <PulsoSemana analise={pulso} />

  <TermometroAcordos {dados} {semana} cards={cardsComEtapas} {gov} {hoje} />

  <Tabs
    label="Etapas da semana"
    bind:value={aba}
    items={[
      { id: 'visao', label: 'Visão & Gráficos' },
      { id: 'matriz', label: 'Matriz da semana' },
      { id: 'planejar', label: 'Planejar (Sex/Seg)' },
      { id: 'radar', label: 'Radar das 48h (Qua)' },
      { id: 'fechar', label: 'Fechar Semana (Sex)' },
      { id: 'checklist', label: 'Meu checklist' },
    ]}
  />

  {#if aba === 'visao'}
    <section class="visao-exec" aria-label="Visão executiva e gráficos">
      <div class="painel-pdi">
        <MetricCard
          label={`Probabilidade PDI (meta ${pdiSemana.metaPrazo}%)`}
          value={`${pdiSemana.probabilidadePct}%`}
          detail={pdiSemana.resumo}
          progress={pdiSemana.probabilidadePct}
          tone={pdiSemana.tom}
        />
        <MetricCard
          label="SLE P50 / P85"
          value={`${pdiSemana.p50Suporte}d a ${pdiSemana.p85Suporte}d · ${pdiSemana.p50Sistema}d a ${pdiSemana.p85Sistema}d`}
          detail="Suporte (esq.) e Sistema (dir.) em dias úteis até concluir"
          tone="brand"
        />
        <MetricCard
          label="Excedente pós-congelamento"
          value={excedenteSemana.extratoCongelado ? `${excedenteSemana.totalCards} (${excedenteSemana.totalHoras}h)` : 'Sem extrato'}
          detail={excedenteSemana.totalCards ? 'Demandas que entraram após congelar segunda' : 'Nenhuma demanda fora do extrato congelado'}
          tone={excedenteSemana.totalCards ? 'warning' : 'success'}
        />
      </div>
      {#if consumoTempo.porTipo.some((t) => t.quantidade > 0)}
        {@const tiposAtivos = consumoTempo.porTipo.filter((t) => t.quantidade > 0)}
        <p class="linha-tipos">
          {#each tiposAtivos as tipo, indice (tipo.id)}
            {#if indice > 0}<span class="separador" aria-hidden="true">·</span>{/if}
            <span class="item-tipo" class:excedente={tipo.id === 'excedente'}>
              <strong>{tipo.label}:</strong> {tipo.horas}h ({tipo.pctHoras}% · {tipo.quantidade})
            </span>
          {/each}
        </p>
      {/if}
      <section class="resumo-probabilistico" aria-label="Leitura probabilística da semana">
        <div class="prob-item">
          <div class="prob-topo">
            <span class="prob-rotulo">Risco de atraso (Markov)</span>
            <AjudaFormula
              rotulo="Como calculamos o risco de atraso"
              conta={`Fator de pressão = 0,85 base + ${fmt2(pressaoFila)} pela fila + ${fmt2(pressaoExcedente)} pelo excedente = ${fmt2(motorProb.markov.fatorPressao)}. Com esse fator, ${motorProb.markov.probAtrasoPct}% de risco de atraso em 5 dias úteis.`}
              termos={[
                { nome: 'Histórico', valor: `${motorProb.baseHistoricaSemanas} semanas`, definicao: 'fechadas que dão a taxa normal de atraso da equipe.' },
                { nome: 'Fila aberta', valor: `${abertas.length} de ${wipMetaEquipe}`, definicao: `tarefas abertas contra o limite da equipe (${pessoas.length || 1} pessoas x ${config.wipMax}). Acima do limite, soma ${fmt2(pressaoFila)}.` },
                { nome: 'Excedente', valor: `${excedenteSemana.totalCards} tarefas, ${fmtHoras(excedenteSemana.totalHoras)}h`, definicao: `entraram depois de congelar a segunda, sobre ${fmtHoras(motorProb.capacidadeTotal)}h de capacidade. Soma ${fmt2(pressaoExcedente)}.` },
                { nome: 'Fator de pressão', valor: fmt2(motorProb.markov.fatorPressao), definicao: 'multiplica a chance diária de atrasar; acima de 1 a semana está mais apertada que o normal.' },
                { nome: 'Risco de atraso', valor: `${motorProb.markov.probAtrasoPct}%`, definicao: 'chance de uma tarefa hoje no prazo terminar a semana atrasada.' },
                { nome: 'Estouro', valor: `${motorProb.markov.probEstouroPct}%`, definicao: 'parte desse risco que passa do prazo e não recupera na semana.' },
              ]}
            />
          </div>
          <strong class="prob-valor" class:perigo={motorProb.markov.probAtrasoPct >= 55} class:atencao={motorProb.markov.probAtrasoPct >= 30 && motorProb.markov.probAtrasoPct < 55}>
            {motorProb.markov.probAtrasoPct}%
          </strong>
          <span class="prob-detalhe">Estouro na semana: {motorProb.markov.probEstouroPct}% · Maior risco: {motorProb.markov.tipoMaiorRisco}</span>
        </div>
        <div class="prob-item">
          <div class="prob-topo">
            <span class="prob-rotulo">Ciclo médio (Lei de Little)</span>
            <AjudaFormula
              rotulo="Como calculamos o ciclo médio"
              conta={`Tempo médio = ${motorProb.impactoWip.wipAtual} tarefas abertas / ${fmt2(taxaLittle)} entregas por dia = ${fmtHoras(motorProb.impactoWip.cicloAtualDias)} dias úteis`}
              termos={[
                { nome: 'Tarefas abertas', valor: String(motorProb.impactoWip.wipAtual), definicao: 'em andamento ou na fila agora (WIP).' },
                { nome: 'Entregas por dia', valor: fmt2(taxaLittle), definicao: taxaLittle > motorProb.vazaoDiariaSistema ? 'piso de 0,15 usado porque a média medida ficou abaixo disso.' : `média de ${fmtHoras(motorProb.vazaoDiariaSistema * 5)} entregas de sistema por semana dividida por 5 dias úteis.` },
                { nome: 'Tempo médio', valor: `${fmtHoras(motorProb.impactoWip.cicloAtualDias)} dias úteis`, definicao: 'quanto uma tarefa leva, em média, da entrada até a entrega.' },
                { nome: 'Na meta', valor: `${motorProb.impactoWip.wipMeta} tarefas, ${fmtHoras(motorProb.impactoWip.cicloMetaDias)} dias úteis`, definicao: `mesma conta com a fila no limite de ${config.wipMax} por pessoa.` },
              ]}
            />
          </div>
          <strong class="prob-valor" class:atencao={motorProb.impactoWip.wipAtual > motorProb.impactoWip.wipMeta}>
            {fmtHoras(motorProb.impactoWip.cicloAtualDias)} d.u.
          </strong>
          <span class="prob-detalhe">Fila aberta: {motorProb.impactoWip.wipAtual} · Meta ({motorProb.impactoWip.wipMeta}): {fmtHoras(motorProb.impactoWip.cicloMetaDias)} d.u.</span>
        </div>
        <div class="prob-item">
          <div class="prob-topo">
            <span class="prob-rotulo">Janela de entrega (Monte Carlo)</span>
            <AjudaFormula
              rotulo="Como calculamos a janela de entrega"
              conta={`Média esperada = ${fmt2(motorProb.vazaoDiariaSistema)} entregas por dia x ${motorProb.cenarioAtivo.diasUteis} dias úteis = cerca de ${fmtHoras(motorProb.vazaoDiariaSistema * motorProb.cenarioAtivo.diasUteis)} entregas. Em 10.000 sorteios: P50 = ${motorProb.cenarioAtivo.p50}, P85 = ${motorProb.cenarioAtivo.p85}.`}
              termos={[
                { nome: 'Histórico', valor: `${motorProb.baseHistoricaSemanas} semanas`, definicao: motorProb.baseHistoricaSemanas >= 3 ? 'de entregas reais sorteadas dia a dia em cada simulação.' : 'menos de 3 semanas medidas; a simulação usa a faixa padrão de 2 a 7 entregas por semana.' },
                { nome: 'Entregas por dia', valor: fmt2(motorProb.vazaoDiariaSistema), definicao: 'média de entregas de sistema por dia útil.' },
                { nome: 'Dias úteis', valor: String(motorProb.cenarioAtivo.diasUteis), definicao: `da janela ${motorProb.cenarioAtivo.rotulo}, já sem recesso e feriados.` },
                { nome: 'P85', valor: `${motorProb.cenarioAtivo.p85} entregas`, definicao: '85% das simulações entregam pelo menos isso. Use para prometer.' },
                { nome: 'P50', valor: `${motorProb.cenarioAtivo.p50} entregas`, definicao: 'metade das simulações entrega pelo menos isso. Cenário mediano.' },
              ]}
            />
          </div>
          <strong class="prob-valor">P85: {motorProb.cenarioAtivo.p85} · P50: {motorProb.cenarioAtivo.p50}</strong>
          <span class="prob-detalhe">{motorProb.cenarioAtivo.diasUteis} d.u. ({motorProb.cenarioAtivo.rotulo})</span>
        </div>
      </section>
      {#if quadroPessoas.length}
        {@const totalAtrasosEquipe = quadroPessoas.reduce((soma, p) => soma + p.emAtraso, 0)}
        <section class="bloco-recolhivel" aria-label="Números por pessoa">
          <button type="button" class="cabeca-recolhivel" aria-expanded={abertoPessoas} onclick={() => (abertoPessoas = !abertoPessoas)}>
            <span class="cabeca-titulo">
              <span class="seta" class:recolhida={!abertoPessoas}><Icon name="chevron" /></span>
              <strong>Números por pessoa</strong>
              <span class="cabeca-resumo">{quadroPessoas.length} pessoas · {totalAtrasosEquipe} em atraso</span>
            </span>
            <span class="acao-recolher">{abertoPessoas ? 'Recolher' : 'Expandir'}</span>
          </button>
          {#if abertoPessoas}
            <DataTable
              columns={[
                { id: 'pessoa', label: 'Pessoa', kind: 'text' },
                { id: 'planejado', label: 'Planejado', kind: 'metric' },
                { id: 'excedente', label: 'Excedente', kind: 'metric' },
                { id: 'concluidas', label: 'Concluídas', kind: 'metric' },
                { id: 'atraso', label: 'Em atraso', kind: 'text' },
                { id: 'prazo', label: '% no prazo', kind: 'metric' },
                { id: 'carga', label: 'Carga vs. Capacidade', kind: 'metric' },
              ]}
              rows={tabelaQuadroPessoas}
              caption="Quadro individual de entregas, excedentes, atrasos e ocupação na semana"
            />
          {/if}
        </section>
      {/if}
      {#if excedentesImpacto.length}
        <section class="bloco-recolhivel" aria-label="Excedentes e impacto no plano">
          <button type="button" class="cabeca-recolhivel" aria-expanded={abertoExcedentes} onclick={() => (abertoExcedentes = !abertoExcedentes)}>
            <span class="cabeca-titulo">
              <span class="seta" class:recolhida={!abertoExcedentes}><Icon name="chevron" /></span>
              <strong>Excedentes e Impacto no Plano</strong>
              <span class="cabeca-resumo">{excedentesImpacto.length} {excedentesImpacto.length === 1 ? 'tarefa' : 'tarefas'} · {fmtHoras(excedenteSemana.totalHoras)}h</span>
            </span>
            <span class="acao-recolher">{abertoExcedentes ? 'Recolher' : 'Expandir'}</span>
          </button>
          {#if abertoExcedentes}
            <DataTable
              columns={[
                { id: 'codigo', label: 'Card', kind: 'code' },
                { id: 'demanda', label: 'Excedente', kind: 'text' },
                { id: 'pessoa', label: 'Responsável', kind: 'text' },
                { id: 'horas', label: 'Horas', kind: 'metric' },
                { id: 'motivo', label: 'Por que entrou', kind: 'text' },
                { id: 'impacto', label: 'O que atrasou', kind: 'text' },
              ]}
              rows={tabelaExcedentes}
              caption="Demandas que entraram após o congelamento e entregas deslocadas"
            />
          {/if}
        </section>
      {/if}
      <section class="bloco-recolhivel" aria-label="Mapa de dependências">
        <div class="cabeca-recolhivel-linha">
          <button type="button" class="cabeca-recolhivel" aria-expanded={abertoDependencias} onclick={() => (abertoDependencias = !abertoDependencias)}>
            <span class="cabeca-titulo">
              <span class="seta" class:recolhida={!abertoDependencias}><Icon name="chevron" /></span>
              <strong>Mapa de Dependências</strong>
              <span class="cabeca-resumo">{cadeiasDependencia.length ? `${cadeiasDependencia.length} ${cadeiasDependencia.length === 1 ? 'cadeia ativa' : 'cadeias ativas'}` : 'Nenhuma dependência registrada'}</span>
            </span>
            <span class="acao-recolher">{abertoDependencias ? 'Recolher' : 'Expandir'}</span>
          </button>
          <Button variant="ghost" size="compact" onclick={() => { erroDep = ''; gavetaDependencias = true; }}>
            Editar dependências
          </Button>
        </div>
        {#if abertoDependencias}
          {#if cadeiasDependencia.length}
            <MapaDependencias cadeias={cadeiasDependencia} />
          {:else}
            <p class="nota">Nenhum vínculo cadastrado. Clique em Editar dependências para adicionar.</p>
          {/if}
        {/if}
      </section>

      <SideDrawer bind:open={gavetaDependencias} title="Editar dependências">
        <div class="editor-dep">
          <p class="nota">Defina qual tarefa depende de qual. Vínculos circulares ou invertidos são bloqueados automaticamente.</p>
          <Select label="Tarefa travada (X)" value={novaDepOrigem} options={opcoesCardsDep} aomudar={(v) => (novaDepOrigem = v)} />
          <Select label="Depende de (Y)" value={novaDepBloqueador} options={opcoesCardsDep} aomudar={(v) => (novaDepBloqueador = v)} />
          {#if erroDep}<p class="erro-dep">{erroDep}</p>{/if}
          <Button variant="primary" size="compact" disabled={!novaDepOrigem || !novaDepBloqueador} onclick={() => adicionarOuTrocarDependencia(novaDepOrigem, novaDepBloqueador)}>
            Adicionar vínculo
          </Button>

          {#if vinculosManuais.length}
            <ul class="lista-dep">
              {#each vinculosManuais as v (v.origem)}
                <li>
                  <span><code>{v.origem}</code> depende de <code>{v.bloq}</code></span>
                  <Button variant="ghost" size="compact" onclick={() => removerDependencia(v.origem)}>Remover</Button>
                </li>
              {/each}
            </ul>
          {:else}
            <p class="nota">Nenhum vínculo manual registrado nesta semana.</p>
          {/if}
        </div>
      </SideDrawer>

      <SideDrawer bind:open={gavetaRetornos} title="Retornos">
        <div class="editor-dep">
          <p class="nota">Responda aqui ou marque como resolvido. A resposta vai para quem comentou no link.</p>
          {#if erroRetorno}<p class="erro-dep">{erroRetorno}</p>{/if}
          {#if retornosNaSemana.length}
            <ul class="lista-retornos">
              {#each retornosNaSemana as item (item.chave)}
                <li>
                  <p><strong>{item.nome}</strong> · {nomeMarca(item.marca)}{item.status === 'resolvido' ? ' · Resolvido' : ''}</p>
                  <p class="nota">{item.texto}</p>
                  {#if item.resposta}<p class="nota">Resposta salva: {item.resposta}</p>{/if}
                  {#if item.status === 'aberto'}
                    <Input
                      label={`Resposta para ${item.nome}`}
                      value={rascunhoRetorno[item.chave] ?? ''}
                      aodigitar={(valor) => (rascunhoRetorno = { ...rascunhoRetorno, [item.chave]: valor })}
                    />
                    <div class="acoes-retorno">
                      <Button variant="ghost" size="compact" onclick={() => tratarRetorno(item, 'aberto', true)}>Enviar resposta</Button>
                      <Button variant="secondary" size="compact" onclick={() => tratarRetorno(item, 'resolvido', true)}>Marcar resolvido</Button>
                    </div>
                  {:else}
                    <Button variant="ghost" size="compact" onclick={() => tratarRetorno(item, 'aberto', false)}>Reabrir</Button>
                  {/if}
                </li>
              {/each}
            </ul>
          {:else}
            <p class="nota">Nenhum retorno em aberto nesta conta.</p>
          {/if}
          <Button variant="ghost" size="compact" onclick={() => goto('/retornos')}>Abrir a tela de retornos</Button>
        </div>
      </SideDrawer>
      <section class="bloco-recolhivel" aria-label="Previsão de ondas e Monte Carlo">
        <button type="button" class="cabeca-recolhivel" aria-expanded={abertoPrevisao} onclick={() => (abertoPrevisao = !abertoPrevisao)}>
          <span class="cabeca-titulo">
            <span class="seta" class:recolhida={!abertoPrevisao}><Icon name="chevron" /></span>
            <strong>Previsão de Ondas (Monte Carlo, Markov e Lei de Little)</strong>
            <span class="cabeca-resumo">Simulação probabilística e impacto do WIP</span>
          </span>
          <span class="acao-recolher">{abertoPrevisao ? 'Recolher' : 'Expandir'}</span>
        </button>
        {#if abertoPrevisao}
          <PrevisaoOndas
            {semana}
            {historico}
            cardsAbertos={abertas}
            memoria={memoriaProjeto}
            {capacidadeTotal}
            numDevs={pessoas.length || 1}
            bufferPct={config.bufferPct}
            wipMax={config.wipMax}
            wipAtualFila={abertas.length}
            excedenteHoras={excedenteSemana.totalHoras}
            excedenteCards={excedenteSemana.totalCards}
          />
        {/if}
      </section>
      <section class="bloco-recolhivel" aria-label="Gráficos de fluxo e carga">
        <button type="button" class="cabeca-recolhivel" aria-expanded={abertoGraficos} onclick={() => (abertoGraficos = !abertoGraficos)}>
          <span class="cabeca-titulo">
            <span class="seta" class:recolhida={!abertoGraficos}><Icon name="chevron" /></span>
            <strong>Gráficos de fluxo e carga</strong>
            <span class="cabeca-resumo">{temGraficos} {temGraficos === 1 ? 'gráfico' : 'gráficos'} · {historico.length} {historico.length === 1 ? 'semana no histórico' : 'semanas no histórico'}</span>
          </span>
          <span class="acao-recolher">{abertoGraficos ? 'Recolher' : 'Expandir'}</span>
        </button>
        {#if abertoGraficos}
          {#if temGraficos}
            <div class="grade">
              {#if excedenteSemana.porPessoa.length}
                <BarChart
                  label="Planejado × Excedente × Capacidade por pessoa"
                  unit="h"
                  categories={excedenteSemana.porPessoa.map((pessoa) => pessoa.nome)}
                  series={[
                    { id: 'planejado', label: 'Planejado', values: excedenteSemana.porPessoa.map((pessoa) => pessoa.horasPlanejado), tone: 'accent' },
                    { id: 'excedente', label: 'Excedente', values: excedenteSemana.porPessoa.map((pessoa) => pessoa.horasExcedente), tone: 'warn' },
                    { id: 'capacidade', label: 'Capacidade semanal', values: excedenteSemana.porPessoa.map((pessoa) => pessoa.capacidade), tone: 'muted' },
                  ]}
                />
              {/if}
              {#if consumoTempo.palavrasChave.length}
                <BarChart
                  label="Temas e palavras-chave que mais consomem tempo"
                  unit="h"
                  categories={consumoTempo.palavrasChave.map((k) => `${k.termo} (${k.quantidade})`)}
                  series={[
                    { id: 'horas', label: 'Horas consumidas', values: consumoTempo.palavrasChave.map((k) => k.horas), tone: 'accent' },
                  ]}
                />
              {/if}
              {#if fluxo.length}
                <BarChart
                  label="Entradas × saídas por semana"
                  categories={fluxo.map((linha) => dataCurta(linha.semana))}
                  series={[
                    { id: 'entradas', label: 'Entradas', values: fluxo.map((linha) => linha.entradas ?? 0), tone: 'accent' },
                    { id: 'saidas', label: 'Saídas', values: fluxo.map((linha) => linha.saidas ?? 0), tone: 'ink' },
                  ]}
                />
              {/if}
              {#if prazo.length}
                <LineChart
                  label="Evolução semanal do percentual no prazo"
                  unit="%"
                  categories={prazo.map((linha) => dataCurta(linha.semana))}
                  series={[{ id: 'prazo', label: 'No prazo', values: prazo.map((linha) => linha.prazoPct ?? 0), tone: 'accent' }]}
                  reference={{ label: 'Meta do mês', values: prazo.map((linha) => metaDoMes(linha.semana)) }}
                />
              {/if}
              {#if backlog.length}
                <LineChart
                  label="Evolução do backlog"
                  categories={backlog.map((linha) => dataCurta(linha.semana))}
                  series={[{ id: 'backlog', label: 'Backlog', values: backlog.map((linha) => linha.backlog ?? 0), tone: 'ink' }]}
                />
              {/if}
              {#if qualidade.length}
                <LineChart
                  label="Evolução da qualidade"
                  unit="%"
                  categories={qualidade.map((linha) => dataCurta(linha.semana))}
                  series={[{ id: 'qualidade', label: 'Qualidade', values: qualidade.map((linha) => linha.qualidadePct ?? 0), tone: 'accent' }]}
                />
              {/if}
            </div>
          {:else}
            <p class="nota">Sem leitura suficiente para desenhar os gráficos desta semana.</p>
          {/if}
          <DataTable
            columns={[
              { id: 'semana', label: 'Semana', kind: 'date' },
              { id: 'entradas', label: 'Entradas', kind: 'metric' },
              { id: 'saidas', label: 'Saídas', kind: 'metric' },
              { id: 'saldo', label: 'Saldo', kind: 'metric' },
              { id: 'backlog', label: 'Backlog', kind: 'metric' },
            ]}
            rows={tabelaFila}
            caption="Histórico do backlog a partir dos snapshots"
          />
        {/if}
      </section>
      <RadarInteligencia {dados} {projeto} {semana} {hoje} />
    </section>
  {:else if aba === 'matriz'}
    <MatrizSemana {dados} {semana} {projeto} {cards} {pessoas} {hoje} {garantirGov} {publicarGov} {gravarAgora} />
  {:else if aba === 'planejar'}
    <Planejar {dados} {semana} {projeto} {foto} {cards} {historico} metaPdi={metaDoMes(sexta)} {capacidadeTotal} {sle} {config} {hoje} {avisoLeitura} {garantirGov} {publicarGov} {gravarAgora} />
  {:else if aba === 'radar'}
    <Radar {dados} {semana} {cards} {hoje} {avisoLeitura} {garantirGov} {publicarGov} {gravarAgora} />
  {:else if aba === 'fechar'}
    <Fechar {dados} {semana} {projeto} cards={cardsSexta} foto={fotoSexta} {config} {garantirGov} {publicarGov} {gravarAgora} />
  {:else if aba === 'checklist'}
    <MeuChecklist {dados} {semana} {projeto} gravar={gravarAgora} />
  {/if}
</main>

<style>
  .semana
  {
    display: grid;
    gap: var(--space-16);
    max-width: 1320px;
    margin: 0 auto;
    padding: var(--space-24) var(--space-16) var(--space-48);
  }
  .topo,
  .acoes,
  .rito
  {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-12);
  }
  .topo { align-items: end; justify-content: space-between; }
  .acoes { justify-content: flex-end; }
  .ponto-ativo
  {
    width: var(--space-8);
    height: var(--space-8);
    border-radius: var(--radius-control);
    background: var(--color-accent);
  }
  .visao-exec
  {
    display: grid;
    gap: var(--space-16);
  }
  .bloco-recolhivel
  {
    display: grid;
    gap: var(--space-12);
    padding-top: var(--space-8);
    border-top: 1px solid var(--color-line);
  }
  .cabeca-recolhivel-linha
  {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-8);
  }
  .cabeca-recolhivel-linha .cabeca-recolhivel { flex: 1 1 240px; width: auto; }
  .editor-dep
  {
    display: grid;
    gap: var(--space-12);
  }
  .erro-dep
  {
    margin: 0;
    color: var(--color-danger);
    font-family: var(--font-ui);
    font-size: var(--font-size-sm);
  }
  .lista-dep
  {
    display: grid;
    gap: 0;
    margin: 0;
    padding: 0;
    border-top: 1px solid var(--color-line);
    list-style: none;
  }
  .lista-dep li
  {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-8);
    padding: var(--space-8) 0;
    border-bottom: 1px solid var(--color-line);
    color: var(--color-ink);
    font-family: var(--font-ui);
    font-size: var(--font-size-sm);
  }
  .lista-dep code
  {
    font-family: var(--font-mono);
    font-size: var(--font-size-xs);
    font-weight: 600;
  }
  .lista-retornos
  {
    display: grid;
    gap: var(--space-16);
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .lista-retornos li
  {
    display: grid;
    gap: var(--space-8);
    padding-bottom: var(--space-12);
    border-bottom: 1px solid var(--color-line);
    color: var(--color-ink);
    font-family: var(--font-ui);
    font-size: var(--font-size-sm);
  }
  .lista-retornos p { margin: 0; }
  .acoes-retorno
  {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-8);
  }
  .cabeca-recolhivel
  {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-8);
    width: 100%;
    padding: var(--space-8) var(--space-4);
    border: 0;
    border-radius: var(--radius-control);
    background: transparent;
    color: var(--color-ink);
    font-family: var(--font-ui);
    text-align: left;
    cursor: pointer;
  }
  .cabeca-recolhivel:hover { background: var(--color-hover); }
  .cabeca-recolhivel:focus-visible
  {
    outline: 2px solid var(--color-accent);
    outline-offset: 2px;
  }
  .cabeca-titulo
  {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-8);
  }
  .cabeca-titulo strong
  {
    font-family: var(--font-display);
    font-size: var(--font-size-ui);
    font-weight: 600;
  }
  .cabeca-resumo,
  .acao-recolher
  {
    color: var(--color-muted);
    font-size: var(--font-size-sm);
  }
  .seta
  {
    display: inline-flex;
    color: var(--color-muted);
    transition: transform var(--motion-fast) var(--motion-ease);
  }
  .seta.recolhida { transform: rotate(-90deg); }
  .painel-pdi
  {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
    gap: var(--space-12);
  }
  .grade
  {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: var(--space-16);
  }
  @media (width <= 900px)
  {
    .grade { grid-template-columns: 1fr; }
  }
  h1
  {
    margin: 0;
    color: var(--color-ink);
    font-family: var(--font-display);
    font-size: var(--font-size-md);
    font-weight: 600;
  }
  .nota,
  p
  {
    margin: 0;
    color: var(--color-muted);
    font-family: var(--font-ui);
    font-size: var(--font-size-sm);
  }
  .saude
  {
    display: grid;
    gap: var(--space-4);
  }
  .faixa
  {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    min-height: var(--space-40);
  }
  .faixa p
  {
    display: flex;
    align-items: baseline;
    gap: var(--space-8);
    margin: 0;
    padding: var(--space-4) var(--space-16);
    border-left: 1px solid var(--color-line);
    border-radius: var(--radius-none);
    color: var(--color-muted);
    font-family: var(--font-ui);
    font-size: var(--font-size-sm);
  }
  .faixa p:first-child
  {
    padding-left: 0;
    border-left: 0;
  }
  .faixa strong
  {
    color: var(--color-ink);
    font-family: var(--font-mono);
    font-size: var(--font-size-md);
    font-weight: 500;
    font-variant-numeric: tabular-nums;
  }
  .faixa .resumo-saude { flex-wrap: wrap; }
  .resumo-saude .positivo { color: var(--color-ok); }
  .resumo-saude .atencao { color: var(--color-warn); }
  .resumo-saude .perigo { color: var(--color-danger); }
  .separador { color: var(--color-faint); }
  .linha-tipos
  {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: var(--space-8);
    margin: 0;
    color: var(--color-muted);
    font-family: var(--font-ui);
    font-size: var(--font-size-sm);
    font-variant-numeric: tabular-nums;
  }
  .item-tipo strong
  {
    color: var(--color-ink);
    font-weight: 600;
  }
  .item-tipo.excedente,
  .item-tipo.excedente strong
  {
    color: var(--color-warn);
  }
  .resumo-probabilistico
  {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: var(--space-16);
    padding: var(--space-12) 0;
    border-top: 1px solid var(--color-line);
  }
  .prob-item
  {
    display: grid;
    gap: var(--space-4);
    padding-left: var(--space-16);
    border-left: 1px solid var(--color-line);
  }
  .prob-item:first-child
  {
    padding-left: 0;
    border-left: 0;
  }
  .prob-topo
  {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: var(--space-8);
  }
  .prob-rotulo
  {
    color: var(--color-muted);
    font-family: var(--font-ui);
    font-size: var(--font-size-xs);
    font-weight: 600;
  }
  .prob-valor
  {
    color: var(--color-ink);
    font-family: var(--font-mono);
    font-size: var(--font-size-md);
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }
  .prob-valor.atencao { color: var(--color-warn); }
  .prob-valor.perigo { color: var(--color-danger); }
  .prob-detalhe
  {
    color: var(--color-muted);
    font-family: var(--font-ui);
    font-size: var(--font-size-xs);
  }
  @media (width <= 860px)
  {
    .resumo-probabilistico { grid-template-columns: 1fr; }
    .prob-item
    {
      padding-top: var(--space-8);
      padding-left: 0;
      border-top: 1px solid var(--color-line);
      border-left: 0;
    }
    .prob-item:first-child
    {
      padding-top: 0;
      border-top: 0;
    }
  }
</style>
