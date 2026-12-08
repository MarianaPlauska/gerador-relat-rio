<script lang="ts">
  import { goto } from '$app/navigation';
  import { agoraLocal, estaConcluido, segundaDaSemana, somarDias, type CorSemaforo } from '@supervisao/core';
  import { carregar, salvar, salvarAgora, type Dados, type GovernancaSemana, type NotasRelatorio } from '#lib/armazenamento.ts';
  import { capacidadeComBuffer, configDe, slePorTipo } from '#lib/fluxo/motorFluxo.ts';
  import { metaDoMes } from '#lib/governanca.ts';
  import { acharModelo, blocosDoRelatorio, chaveDoRelatorio } from '#lib/modelos.ts';
  import { linkDe, nuvemLigada } from '#lib/links.ts';
  import { nuvem } from '#lib/nuvem.svelte.ts';
  import { baixarPdf } from '#lib/pdf.ts';
  import { retornosResumo } from '#lib/retornosResumo.svelte.ts';
  import { analisarConsumoTempo, analisarExcedente, calcularProbabilidadePdi } from '#lib/semana/analiseTempo.ts';
  import { analisarSemanaPorCategoria, fotoAnteriorDoProjeto } from '#lib/semana/classificacao.ts';
  import { montarCadeiasDependencia, montarExcedentesImpacto, montarQuadroPessoas } from '#lib/semana/impactoSemana.ts';
  import { chaveLinkVivo, desativarLinkVivo, publicarOuAtualizarLinkVivo } from '#lib/semana/linkVivo.ts';
  import MapaDependencias from '#lib/semana/MapaDependencias.svelte';
  import PrevisaoOndas from '#lib/semana/PrevisaoOndas.svelte';
  import { baixarXlsxSemana } from '#lib/semana/xlsxSemana.ts';
  import { lerSessao } from '#lib/sessao.ts';
  import { lerContextoBarra } from '#lib/shell/contexto.ts';
  import { contextoDoRelatorio, dataCurta, periodoDaSemana } from '#lib/semana.ts';
  import { painelExecutivo } from '#lib/textosExecutivo.ts';
  import BarChart from '#lib/ui/BarChart.svelte';
  import Button from '#lib/ui/Button.svelte';
  import DataTable from '#lib/ui/DataTable.svelte';
  import Icon from '#lib/ui/Icon.svelte';
  import Input from '#lib/ui/Input.svelte';
  import LineChart from '#lib/ui/LineChart.svelte';
  import MetricCard from '#lib/ui/MetricCard.svelte';
  import SegmentedControl from '#lib/ui/SegmentedControl.svelte';
  import Select from '#lib/ui/Select.svelte';
  import SideDrawer from '#lib/ui/SideDrawer.svelte';
  import StatusLozenge from '#lib/ui/StatusLozenge.svelte';
  import Tabs from '#lib/ui/Tabs.svelte';
  import { fotosDoProjeto, leituraParaPlanejar } from '#lib/visao.ts';
  import Fechar from './Fechar.svelte';
  import { aplicarEtapas } from './etapas.ts';
  import { comDonoCadastrado, comLeitura, historicoDoBacklog, semanaNoCiclo } from './fila.ts';
  import Planejar from './Planejar.svelte';
  import Radar from './Radar.svelte';

  let dados = $state<Dados>(carregar());
  $effect(() =>
  {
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

  let aba = $state<'visao' | 'planejar' | 'radar' | 'fechar'>('visao');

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
  const consumoTempo = $derived(analisarConsumoTempo(abertas, excedenteSemana.codigosExcedente));
  const pdiSemana = $derived(calcularProbabilidadePdi(historico, abertas, sle, metaDoMes(sexta), excedenteSemana.totalHoras, capacidadeTotal));
  const cardsComEtapas = $derived(aplicarEtapas(cards, gov));
  const excedentesImpacto = $derived(montarExcedentesImpacto(abertas, gov, dados.pessoas, excedenteSemana.codigosExcedente));
  const cadeiasDependencia = $derived(montarCadeiasDependencia(cardsComEtapas, gov, dados.pessoas, hoje));
  const quadroPessoas = $derived(montarQuadroPessoas(cardsComEtapas, gov, dados.pessoas, hoje, excedenteSemana.codigosExcedente));
  const fmtHoras = (n: number) => n.toLocaleString('pt-BR', { maximumFractionDigits: 1 });
  const tabelaExcedentes = $derived(excedentesImpacto.map((item) => ({
    id: item.codigo,
    tone: 'warn' as const,
    cells: {
      codigo: item.codigo,
      demanda: item.titulo,
      pessoa: item.responsavel,
      horas: item.horas ? `${fmtHoras(item.horas)}h` : '—',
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
      excedente: p.excedenteQtd ? `${p.excedenteQtd} (${fmtHoras(p.excedenteHoras)}h)` : '—',
      concluidas: String(p.concluidas),
      atraso: p.emAtraso ? `${p.emAtraso}${p.resumoAtrasos ? ` · ${p.resumoAtrasos}` : ''}` : '0',
      prazo: p.pctNoPrazo === null ? '—' : `${p.pctNoPrazo}%`,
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
  let emitindoGestao = $state(false);
  let erroPdf = $state('');
  const avisoLeitura = $derived(!foto
    ? 'Sem leitura do painel até esta sexta. Importe o CSV no Diário do painel.'
    : leitura.fallback
      ? `Usando leitura salva em ${dataCurta(foto.data)}`
      : `Leitura do painel de ${dataCurta(foto.data)}`);
  const numero = (valor: number | undefined, sinal = false) =>
  {
    if (valor === undefined) return '—';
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

  const PARTES_PDF = [
    { id: 'fila', label: 'Resumo da fila e prazos' },
    { id: 'demandas', label: 'Tabela de demandas e riscos' },
    { id: 'capacidade', label: 'Capacidade e carga da equipe' },
    { id: 'graficos', label: 'Gráficos de barras e linhas (telemetria)' },
    { id: 'categorias', label: 'Mostrar separação Suporte × Ajustes × Sistema' },
    { id: 'movimentacoes', label: 'Mostrar movimentações da semana (inclusões e exclusões)' },
  ] as const;
  type ParteFormatador = (typeof PARTES_PDF)[number]['id'];

  const OPCOES_SITUACAO = [
    { id: 'no_prazo', label: 'No prazo' },
    { id: 'atencao', label: 'Atenção' },
    { id: 'em_risco', label: 'Em risco' },
    { id: 'personalizado', label: 'Personalizado' },
  ];
  type SituacaoFormatador = 'no_prazo' | 'atencao' | 'em_risco' | 'personalizado';

  let gavetaPdf = $state(false);
  let pdfTitulo = $state('');
  let pdfElaboradoPor = $state('');
  let pdfDestinatario = $state('');
  let pdfSituacao = $state<SituacaoFormatador>('no_prazo');
  let pdfSituacaoTexto = $state('');
  let pdfPeriodo = $state('');
  let pdfNota = $state('');
  let pdfDestaques = $state('');
  let pdfPartes = $state<Record<ParteFormatador, boolean>>({
    fila: true,
    demandas: true,
    capacidade: true,
    graficos: true,
    categorias: true,
    movimentacoes: true,
  });
  let emitindoExcel = $state(false);

  function situacaoResolvida(): { semaforo?: CorSemaforo; texto: string }
  {
    if (pdfSituacao === 'no_prazo') return { semaforo: 'verde', texto: 'No prazo' };
    if (pdfSituacao === 'atencao') return { semaforo: 'amarelo', texto: 'Atenção' };
    if (pdfSituacao === 'em_risco') return { semaforo: 'vermelho', texto: 'Em risco' };
    return { texto: pdfSituacaoTexto.trim() || 'Personalizado' };
  }

  function sugerirElaboradoPor(): string
  {
    const candidatos = [
      nuvem.nome?.trim(),
      lerSessao()?.nome?.trim(),
      dados.identificacao.elaboradoPor?.trim(),
    ].filter((valor): valor is string => !!valor);
    const nomeCompleto = candidatos.find((nome) => /\s+/.test(nome));
    return nomeCompleto ?? candidatos[0] ?? '';
  }

  let gavetaLinkVivo = $state(false);

  function carregarFormularioSaida()
  {
    const notas = dados.relatorios[chaveDoRelatorio(periodoDaSemana(semana))] ?? {};
    const salvoVivo = dados.linksVivosSemana?.[chaveLinkVivo(projeto, semana)];
    pdfTitulo = salvoVivo?.titulo || notas.capa?.titulo || acharModelo(dados, 'diretoria').titulo;
    pdfElaboradoPor = salvoVivo?.elaboradoPor || sugerirElaboradoPor();
    pdfDestinatario = salvoVivo?.destinatario || dados.identificacao.destinatario || 'Diretoria / Gestão';
    if (salvoVivo?.situacao) pdfSituacao = salvoVivo.situacao;
    else if (notas.semaforo === 'verde') pdfSituacao = 'no_prazo';
    else if (notas.semaforo === 'amarelo') pdfSituacao = 'atencao';
    else if (notas.semaforo === 'vermelho') pdfSituacao = 'em_risco';
    else if (notas.capa?.situacao?.trim()) pdfSituacao = 'personalizado';
    else pdfSituacao = 'no_prazo';
    pdfSituacaoTexto = salvoVivo?.situacaoTexto ?? notas.capa?.situacao ?? '';
    pdfPeriodo = salvoVivo?.periodo || notas.capa?.periodo || `Semana de ${dataCurta(semana)} a ${dataCurta(sexta)}`;
    pdfNota = salvoVivo?.nota ?? notas.abertura ?? '';
    pdfDestaques = salvoVivo?.destaques ?? notas.destaques ?? notas.proximosPassos ?? '';
    pdfPartes = {
      fila: salvoVivo?.partes.fila ?? notas.incluir?.fila ?? true,
      demandas: salvoVivo?.partes.demandas ?? notas.incluir?.demandas ?? true,
      capacidade: salvoVivo?.partes.capacidade ?? notas.incluir?.capacidade ?? true,
      graficos: salvoVivo?.partes.graficos ?? notas.incluir?.graficos ?? true,
      categorias: salvoVivo?.partes.categorias ?? notas.incluir?.categorias ?? true,
      movimentacoes: salvoVivo?.partes.movimentacoes ?? notas.incluir?.movimentacoes ?? true,
    };
    erroPdf = '';
    avisoLink = '';
  }

  // o formatador vale só para este download: não muda o relatório salvo nem a identificação
  function abrirFormatador()
  {
    carregarFormularioSaida();
    gavetaPdf = true;
  }

  function abrirLinkVivo()
  {
    carregarFormularioSaida();
    gavetaLinkVivo = true;
  }

  function abrirLinkNovaAba()
  {
    if (!linkVivoAtual?.codigo) return;
    window.open(linkDe(linkVivoAtual.codigo), '_blank', 'noopener,noreferrer');
  }

  async function exportarGestao()
  {
    emitindoGestao = true;
    erroPdf = '';
    try
    {
      const instantaneo = $state.snapshot(dados) as Dados;
      instantaneo.identificacao = {
        ...instantaneo.identificacao,
        elaboradoPor: pdfElaboradoPor.trim() || sugerirElaboradoPor(),
        destinatario: pdfDestinatario.trim(),
      };
      const periodo = periodoDaSemana(semana);
      const ctx = contextoDoRelatorio(instantaneo, periodo, projeto);
      const modelo = acharModelo(instantaneo, 'diretoria');
      const salvas = instantaneo.relatorios[chaveDoRelatorio(periodo)] ?? {};
      const titulo = pdfTitulo.trim();
      const periodoExibido = pdfPeriodo.trim();
      const situacao = situacaoResolvida();
      const notas: NotasRelatorio = {
        ...salvas,
        ...(situacao.semaforo ? { semaforo: situacao.semaforo } : {}),
        capa: {
          ...salvas.capa,
          ...(titulo ? { titulo } : {}),
          ...(periodoExibido ? { periodo: periodoExibido } : {}),
          ...(situacao.texto ? { situacao: situacao.texto } : {}),
        },
        abertura: pdfNota.trim(),
        destaques: pdfDestaques.trim(),
        incluir: { ...salvas.incluir, ...pdfPartes },
      };
      const resumo = notas.resumo ?? painelExecutivo(instantaneo, ctx, notas.qualidadePct, notas.revisoes).resumoExtrato;
      await baixarPdf({ dados: instantaneo, ctx, notas, resumo, modelo, blocos: blocosDoRelatorio(modelo, notas) });
      gavetaPdf = false;
    }
    catch (falha)
    {
      erroPdf = `Não consegui emitir o PDF: ${String(falha)}`;
    }
    finally
    {
      emitindoGestao = false;
    }
  }

  async function exportarExcel()
  {
    emitindoExcel = true;
    erroPdf = '';
    try
    {
      const fotoAnterior = fotoAnteriorDoProjeto(dados, foto, projeto);
      const cardsAnteriores = fotoAnterior ? comDonoCadastrado(fotoAnterior.cards ?? [], dados.pessoas) : undefined;
      const analise = analisarSemanaPorCategoria(cards, cardsAnteriores, dados.pessoas);
      const situacao = situacaoResolvida();
      await baixarXlsxSemana(analise, {
        titulo: pdfTitulo.trim() || acharModelo(dados, 'diretoria').titulo,
        projeto,
        periodo: pdfPeriodo.trim() || `Semana de ${dataCurta(semana)} a ${dataCurta(sexta)}`,
        elaboradoPor: pdfElaboradoPor.trim() || sugerirElaboradoPor(),
        destinatario: pdfDestinatario.trim() || dados.identificacao.destinatario,
        situacao: situacao.texto,
        semana,
        fim: sexta,
      });
    }
    catch (falha)
    {
      erroPdf = `Não consegui gerar o Excel: ${String(falha)}`;
    }
    finally
    {
      emitindoExcel = false;
    }
  }

  const chaveVivo = $derived(chaveLinkVivo(projeto, semana));
  const linkVivoAtual = $derived(dados.linksVivosSemana?.[chaveVivo]);
  const linkVivoAtivo = $derived(!!linkVivoAtual?.ativo && !!linkVivoAtual?.codigo);
  let publicandoLink = $state(false);
  let desativandoLink = $state(false);
  let avisoLink = $state('');

  async function copiarTexto(texto: string): Promise<boolean>
  {
    try
    {
      await navigator.clipboard.writeText(texto);
      return true;
    }
    catch
    {
      return false;
    }
  }

  async function publicarLinkVivo()
  {
    if (!nuvemLigada())
    {
      erroPdf = 'Entre na sua conta para publicar o link vivo.';
      return;
    }
    publicandoLink = true;
    erroPdf = '';
    avisoLink = '';
    try
    {
      const instantaneo = $state.snapshot(dados) as Dados;
      const situacao = situacaoResolvida();
      const salvo = await publicarOuAtualizarLinkVivo(
        instantaneo,
        {
          projeto,
          semana,
          titulo: pdfTitulo.trim() || acharModelo(dados, 'diretoria').titulo,
          elaboradoPor: pdfElaboradoPor.trim() || sugerirElaboradoPor(),
          destinatario: pdfDestinatario.trim() || 'Diretoria / Gestão',
          situacao: pdfSituacao,
          situacaoTexto: situacao.texto,
          periodo: pdfPeriodo.trim() || `Semana de ${dataCurta(semana)} a ${dataCurta(sexta)}`,
          nota: pdfNota.trim(),
          destaques: pdfDestaques.trim(),
          partes: { ...pdfPartes },
        },
        linkVivoAtual?.codigo,
      );
      dados.linksVivosSemana = { ...dados.linksVivosSemana, [chaveVivo]: salvo };
      gravarAgora();
      const url = linkDe(salvo.codigo);
      const copiou = await copiarTexto(url);
      avisoLink = copiou ? 'Link vivo publicado e copiado.' : `Link vivo ativo: ${url}`;
    }
    catch (falha)
    {
      erroPdf = `Não consegui publicar o link vivo: ${String(falha)}`;
    }
    finally
    {
      publicandoLink = false;
    }
  }

  async function copiarLinkVivo()
  {
    if (!linkVivoAtual?.codigo) return;
    const url = linkDe(linkVivoAtual.codigo);
    const copiou = await copiarTexto(url);
    avisoLink = copiou ? 'Link vivo copiado.' : url;
  }

  async function desativarLinkAtual()
  {
    if (!linkVivoAtual?.codigo) return;
    desativandoLink = true;
    erroPdf = '';
    avisoLink = '';
    try
    {
      await desativarLinkVivo(linkVivoAtual.codigo);
      dados.linksVivosSemana = {
        ...dados.linksVivosSemana,
        [chaveVivo]: { ...linkVivoAtual, ativo: false },
      };
      gravarAgora();
      avisoLink = 'Link vivo desativado.';
    }
    catch (falha)
    {
      erroPdf = `Não consegui desativar o link vivo: ${String(falha)}`;
    }
    finally
    {
      desativandoLink = false;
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
      <Button variant={retornosResumo.duvidas > 0 ? 'danger' : 'ghost'} size="compact" onclick={() => goto('/retornos')}>
        Ver retornos ({retornosResumo.total})
      </Button>
      <Button variant="secondary" onclick={abrirLinkVivo}>
        {#if linkVivoAtivo}<span class="ponto-ativo" aria-hidden="true"></span>{/if}
        <Icon name="copy" />
        Link ao vivo
      </Button>
      <Button variant="secondary" onclick={abrirFormatador}>
        <Icon name="pdf" />
        Exportar PDF (Gestão)
      </Button>
    </div>
  </header>

  <SideDrawer bind:open={gavetaPdf} title="Formatar PDF da Gestão">
    <div class="formatar">
      <Input label="Título do documento" bind:value={pdfTitulo} />
      <Input label="Elaborado por" bind:value={pdfElaboradoPor} placeholder="Ex.: Mariana Coutinho" />
      <Input label="Destinatário" bind:value={pdfDestinatario} />
      <Select
        label="Situação geral"
        value={pdfSituacao}
        options={OPCOES_SITUACAO}
        aomudar={(valor) => (pdfSituacao = valor as SituacaoFormatador)}
      />
      {#if pdfSituacao === 'personalizado'}
        <Input label="Texto da situação geral" bind:value={pdfSituacaoTexto} placeholder="Ex.: Em transição de sprint" />
      {/if}
      <Input label="Período exibido" bind:value={pdfPeriodo} />
      <label class="texto">
        <span>Nota executiva (opcional)</span>
        <textarea rows="4" bind:value={pdfNota} placeholder="Aparece na abertura do PDF."></textarea>
      </label>
      <label class="texto">
        <span>Destaques / Próximos passos (opcional)</span>
        <textarea rows="4" bind:value={pdfDestaques} placeholder="Um item por linha ou texto curto."></textarea>
      </label>
      <fieldset class="partes">
        <legend>O que incluir no PDF</legend>
        {#each PARTES_PDF as parte (parte.id)}
          <label class="marcar">
            <input type="checkbox" bind:checked={pdfPartes[parte.id]} />
            {parte.label}
          </label>
        {/each}
      </fieldset>
      {#if erroPdf}<p class="erro">{erroPdf}</p>{/if}
      <div class="acoes-gaveta">
        <Button variant="primary" loading={emitindoGestao} onclick={exportarGestao}>
          <Icon name="pdf" />
          Gerar e baixar PDF
        </Button>
        <Button variant="secondary" loading={emitindoExcel} onclick={exportarExcel}>
          <Icon name="sheet" />
          Exportar Excel (.xlsx)
        </Button>
      </div>
    </div>
  </SideDrawer>

  <SideDrawer bind:open={gavetaLinkVivo} title="Link ao vivo">
    <div class="formatar">
      <div class="cabeca-vivo">
        <StatusLozenge tone={linkVivoAtivo ? 'brand' : 'neutral'}>
          {linkVivoAtivo ? 'Link vivo ativo' : 'Ainda não publicado'}
        </StatusLozenge>
        <p class="nota">Link público somente-leitura que atualiza automaticamente ao editar o Diário ou a Semana — sem login para quem lê.</p>
      </div>
      {#if linkVivoAtivo && linkVivoAtual}
        <div class="bloco-vivo">
          <p class="url-caixa">{linkDe(linkVivoAtual.codigo)}</p>
          <div class="acoes-vivo">
            <Button variant="secondary" size="compact" onclick={copiarLinkVivo}>
              <Icon name="copy" />
              Copiar link
            </Button>
            <Button variant="secondary" size="compact" onclick={abrirLinkNovaAba}>
              Abrir em nova aba
            </Button>
            <Button variant="danger" size="compact" loading={desativandoLink} onclick={desativarLinkAtual}>
              Desativar link
            </Button>
          </div>
        </div>
      {/if}
      <Input label="Título do documento" bind:value={pdfTitulo} />
      <Input label="Elaborado por" bind:value={pdfElaboradoPor} placeholder="Ex.: Mariana Coutinho" />
      <Input label="Destinatário" bind:value={pdfDestinatario} />
      <Select
        label="Situação geral"
        value={pdfSituacao}
        options={OPCOES_SITUACAO}
        aomudar={(valor) => (pdfSituacao = valor as SituacaoFormatador)}
      />
      {#if pdfSituacao === 'personalizado'}
        <Input label="Texto da situação geral" bind:value={pdfSituacaoTexto} placeholder="Ex.: Em transição de sprint" />
      {/if}
      <Input label="Período exibido" bind:value={pdfPeriodo} />
      <label class="texto">
        <span>Nota executiva (opcional)</span>
        <textarea rows="4" bind:value={pdfNota} placeholder="Aparece na abertura da página pública."></textarea>
      </label>
      <label class="texto">
        <span>Destaques / Próximos passos (opcional)</span>
        <textarea rows="4" bind:value={pdfDestaques} placeholder="Um item por linha ou texto curto."></textarea>
      </label>
      <fieldset class="partes">
        <legend>O que mostrar no link ao vivo</legend>
        {#each PARTES_PDF as parte (parte.id)}
          <label class="marcar">
            <input type="checkbox" bind:checked={pdfPartes[parte.id]} />
            {parte.label}
          </label>
        {/each}
      </fieldset>
      {#if erroPdf}<p class="erro">{erroPdf}</p>{/if}
      {#if avisoLink}<p class="aviso-link">{avisoLink}</p>{/if}
      <Button variant="primary" loading={publicandoLink} onclick={publicarLinkVivo}>
        <Icon name="copy" />
        {linkVivoAtivo ? 'Atualizar e copiar link' : 'Publicar e copiar link'}
      </Button>
    </div>
  </SideDrawer>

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

  <Tabs
    label="Etapas da semana"
    bind:value={aba}
    items={[
      { id: 'visao', label: 'Visão & Gráficos' },
      { id: 'planejar', label: 'Planejar (Sex/Seg)' },
      { id: 'radar', label: 'Radar das 48h (Qua)' },
      { id: 'fechar', label: 'Fechar Semana (Sex)' },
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
          value={`${pdiSemana.p50Suporte}d–${pdiSemana.p85Suporte}d · ${pdiSemana.p50Sistema}d–${pdiSemana.p85Sistema}d`}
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
      {#if quadroPessoas.length}
        <section class="bloco-visao" aria-label="Números por pessoa">
          <h2>Números por pessoa</h2>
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
        </section>
      {/if}
      {#if excedentesImpacto.length}
        <section class="bloco-visao" aria-label="Excedentes e impacto no plano">
          <h2>Excedentes e Impacto no Plano</h2>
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
        </section>
      {/if}
      {#if cadeiasDependencia.length}
        <section class="bloco-visao" aria-label="Mapa de dependências">
          <h2>Mapa de Dependências</h2>
          <MapaDependencias cadeias={cadeiasDependencia} />
        </section>
      {/if}
      <PrevisaoOndas
        {semana}
        {historico}
        {capacidadeTotal}
        numDevs={pessoas.length || 1}
        bufferPct={config.bufferPct}
        wipMax={config.wipMax}
        wipAtualFila={abertas.length}
      />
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
      {#if !temGraficos}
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
    </section>
  {:else if aba === 'planejar'}
    <Planejar {dados} {semana} {projeto} {foto} {cards} {historico} metaPdi={metaDoMes(sexta)} {capacidadeTotal} {sle} {config} {hoje} {avisoLeitura} {garantirGov} {publicarGov} {gravarAgora} />
  {:else if aba === 'radar'}
    <Radar {dados} {semana} {cards} {hoje} {avisoLeitura} {garantirGov} {publicarGov} {gravarAgora} />
  {:else}
    <Fechar {dados} {semana} {projeto} cards={cardsSexta} foto={fotoSexta} {config} {garantirGov} {publicarGov} {gravarAgora} />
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
  .erro
  {
    margin: 0;
    color: var(--color-danger);
    font-family: var(--font-ui);
    font-size: var(--font-size-sm);
  }
  .aviso-link
  {
    margin: 0;
    color: var(--color-accent);
    font-family: var(--font-ui);
    font-size: var(--font-size-sm);
  }
  .ponto-ativo
  {
    width: var(--space-8);
    height: var(--space-8);
    border-radius: var(--radius-control);
    background: var(--color-accent);
  }
  .url-caixa
  {
    margin: 0;
    padding: var(--space-8) var(--space-12);
    border: 1px solid var(--color-line-strong);
    border-radius: var(--radius-control);
    background: var(--color-field);
    color: var(--color-ink);
    font-family: var(--font-mono);
    font-size: var(--font-size-xs);
    overflow-wrap: anywhere;
    user-select: all;
  }
  .bloco-vivo
  {
    display: grid;
    gap: var(--space-8);
    padding-top: var(--space-12);
    border-top: 1px solid var(--color-line);
  }
  .cabeca-vivo,
  .acoes-vivo
  {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-8);
  }
  .formatar,
  .partes,
  .texto,
  .acoes-gaveta
  {
    display: grid;
    gap: var(--space-12);
  }
  .acoes-gaveta
  {
    gap: var(--space-8);
    padding-top: var(--space-4);
  }
  .texto
  {
    gap: var(--space-4);
    color: var(--color-muted);
    font-family: var(--font-ui);
    font-size: var(--font-size-label);
    font-weight: 600;
  }
  textarea
  {
    width: 100%;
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
  textarea:focus-visible
  {
    outline: 2px solid var(--color-accent);
    outline-offset: 2px;
  }
  .partes
  {
    gap: var(--space-8);
    margin: 0;
    padding: 0;
    border: 0;
  }
  legend
  {
    margin-bottom: var(--space-8);
    padding: 0;
    color: var(--color-ink);
    font-family: var(--font-display);
    font-size: var(--font-size-ui);
    font-weight: 600;
  }
  .marcar
  {
    display: flex;
    align-items: center;
    gap: var(--space-8);
    color: var(--color-ink);
    font-family: var(--font-ui);
    font-size: var(--font-size-ui);
    cursor: pointer;
  }
  .marcar input
  {
    margin: 0;
    accent-color: var(--color-accent);
    cursor: pointer;
  }
  .visao-exec
  {
    display: grid;
    gap: var(--space-16);
  }
  .bloco-visao
  {
    display: grid;
    gap: var(--space-8);
  }
  .bloco-visao h2
  {
    margin: 0;
    color: var(--color-ink);
    font-family: var(--font-display);
    font-size: var(--font-size-md);
    font-weight: 600;
  }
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
</style>
