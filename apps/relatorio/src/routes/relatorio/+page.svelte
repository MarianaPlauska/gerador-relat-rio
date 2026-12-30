<script lang="ts">
  import { page } from '$app/state';
  import { agoraLocal, alternarItem, filtrarRegistros, idCurto, itemFeito, novoVivo, progressoVivo, resumoSugerido, segundaDaSemana, somarDias, type Bloco, type CorSemaforo } from '@supervisao/core';
  import { carregar, hidratarImagens, salvar, salvarAgora, type Dados, type NotasRelatorio } from '#lib/armazenamento.ts';
  import EscreverComIa from '#lib/EscreverComIa.svelte';
  import ListaDeBlocos from '#lib/ListaDeBlocos.svelte';
  import { linkDe, nuvemLigada } from '#lib/links.ts';
  import { nuvem, textoDoErro } from '#lib/nuvem.svelte.ts';
  import { acharModelo, blocosDoRelatorio, chaveDoRelatorio, ehPronto, novoId, todosModelos } from '#lib/modelos.ts';
  import { historicoDasSemanas, metaDoMes } from '#lib/governanca.ts';
  import { baixarPdf, gerarPdf, numeroDoRelatorio } from '#lib/pdf.ts';
  import { baixarTexto, copiar, textoPacote, textoTeams } from '#lib/saidas.ts';
  import { contextoDoRelatorio, dataCurta, dataMedia, hoje, periodoDaSemana, semaforoDoRelatorio, semanasDisponiveis, type Periodo } from '#lib/semana.ts';
  import { analisarSemanaPorCategoria, fotoAnteriorDoProjeto } from '#lib/governanca/classificacao.ts';
  import { analisarSemana, aplicarPulso, bloqueiosEmTextoCorrido, pulsoDe, redigirResumoSegunda, type PulsoEditavel } from '#lib/semana/analiseSemanal.ts';
  import { consolidarMemoriaProjeto } from '#lib/previsao/memoriaHistorica.ts';
  import { chaveLinkVivo, desativarLinkVivo, publicarOuAtualizarLinkVivo } from '#lib/exportacao/linkVivo.ts';
  import { baixarXlsxSemana } from '#lib/exportacao/xlsxSemana.ts';
  import { lerSessao } from '#lib/sessao.ts';
  import { explicarSituacao, NOMES_SITUACAO } from '#lib/situacao.ts';
  import type { CapaRelatorio, PartesPdf, RedacaoDiretoria } from '#lib/armazenamento.ts';
  import { auditarFila, frasesDaAuditoria, semanasComLeitura } from '#lib/auditoriaFila.ts';
  import { MODELOS_EXECUTIVOS, painelExecutivo } from '#lib/textosExecutivo.ts';
  import TextoComCitacoes from '#lib/TextoComCitacoes.svelte';
  import { citadosNoTexto, fraseDoImpacto, impactoDaConclusao } from '#lib/impacto.ts';
  import { BarChart, Button, Icon, Input, LineChart, MetricCard, Select, StatusLozenge } from '#lib/ui/index.ts';
  import { dataDaDemanda, nomeDoDono } from '#lib/visao.ts';
  import { comDonoCadastrado } from '../semana/fila.ts';

  let dados = $state<Dados>(carregar());
  // quem chega de um relatório vivo traz o período na URL
  const pedido = page.url.searchParams;
  const semanaInicial = pedido.get('semana') ?? segundaDaSemana(hoje());
  let semana = $state(semanaInicial);
  let semanaAnterior = $state(somarDias(semanaInicial, -7));
  // período livre: por padrão as últimas 4 semanas até a sexta desta
  let de = $state(pedido.get('de') ?? somarDias(segundaDaSemana(hoje()), -21));
  let ate = $state(pedido.get('ate') ?? somarDias(segundaDaSemana(hoje()), 4));
  let modeloId = $state(dados.ultimoModelo);
  const modelo = $derived(acharModelo(dados, modeloId));
  const periodo = $derived<Periodo>(modelo.periodo === 'livre' ? { inicio: de, fim: ate, livre: true } : periodoDaSemana(semana, semanaAnterior));
  const chave = $derived(chaveDoRelatorio(periodo));
  let previa = $state('');
  let gerando = $state(false);
  let erro = $state('');
  let buscaPdf = $state('');
  let cardPdfAberto = $state('');
  let copiado = $state('');

  async function copiarSaida(nome: string, texto: string)
  {
    await copiar(texto);
    copiado = nome;
    setTimeout(() => (copiado = ''), 2000);
  }

  $effect(() => salvar($state.snapshot(dados)));
  // as imagens dos prints ficam na nuvem: voltam para a tela antes de entrarem no PDF ou no link
  $effect(() =>
  {
    hidratarImagens(dados);
  });

  const semanas = $derived(semanasDisponiveis(dados));
  const opcoesAnteriores = $derived([...new Set([somarDias(semana, -7), ...semanas.filter((s) => s < semana)])].sort().reverse());
  const ctx = $derived(contextoDoRelatorio(dados, periodo));
  const notas = $derived<NotasRelatorio>(dados.relatorios[chave] ?? {});
  const blocos = $derived(blocosDoRelatorio(modelo, notas));
  const mexido = $derived(!!notas.blocos?.[modelo.id]);
  const sugestao = $derived(resumoSugerido(ctx.frases));
  const executivo = $derived((MODELOS_EXECUTIVOS as readonly string[]).includes(modelo.id));
  const painel = $derived(executivo ? painelExecutivo(dados, ctx, notas.qualidadePct, notas.revisoes) : undefined);
  const demandasPdf = $derived(ctx.atual.foto?.cards ?? []);
  const resumoPronto = $derived(painel ? (modelo.id === 'fechamento-sexta' ? painel.resumoFechamento : painel.resumoExtrato) : sugestao);
  const semaforoAuto = $derived(semaforoDoRelatorio(ctx, {}));
  const nomesSemaforo = NOMES_SITUACAO;
  const leitura = $derived(explicarSituacao(dados, ctx, notas));
  const tituloCapa = $derived(notas.capa?.titulo || modelo.titulo);
  const projetoCapa = $derived(notas.capa?.projeto || `Projeto ${dados.prefixo}`);
  const periodoCapa = $derived(notas.capa?.periodo || `${periodo.livre ? 'Período' : 'Semana'} de ${dataMedia(periodo.inicio)} a ${dataMedia(periodo.fim)}`);
  const numeroCapa = $derived(notas.capa?.numero || numeroDoRelatorio(dados.prefixo, modelo, ctx));
  const emissaoCapa = $derived(notas.capa?.emissao || hoje());
  const pastas = $derived([...new Set([dados.prefixo, ...dados.registros.map((r) => r.pasta)])]);
  const registrosLista = $derived([...dados.registros].sort((a, b) => b.data.localeCompare(a.data)).map((r) => ({ id: r.id, data: r.data, pasta: r.pasta, motivo: r.motivo })));
  const registrosDoPeriodo = $derived(filtrarRegistros(dados.registros, { de: periodo.inicio, ate: periodo.fim }));
  const filaRelatorio = $derived(historicoDasSemanas(dados, periodo.fim));
  const fluxoRelatorio = $derived(filaRelatorio.filter((linha) => linha.entradas !== undefined || linha.saidas !== undefined));
  const prazoRelatorio = $derived(filaRelatorio.filter((linha) => linha.prazoPct !== undefined));
  const backlogRelatorio = $derived(filaRelatorio.filter((linha) => linha.backlog !== undefined));
  const cargaRelatorio = $derived((painel?.grupos ?? []).map((grupo) =>
  {
    const estimada = grupo.linhas.reduce((soma, linha) => soma + (Number.parseFloat(linha.horas) || 0), 0);
    const pessoa = dados.pessoas.find((item) => item.nome === grupo.nome);
    return { nome: grupo.nome, planejado: estimada, capacidade: pessoa?.capacidadeHorasSemana ?? 0 };
  }));

  function puxarDoDiario()
  {
    if (!registrosDoPeriodo.length || blocos.some((b) => b.tipo === 'anotacao')) return;
    // o diário entra antes dos anexos (plano, movimento, glossário), não depois deles
    const novo: Bloco = { tipo: 'anotacao', registroIds: registrosDoPeriodo.map((r) => r.id), comImagens: true };
    const anexo = blocos.findIndex((b) => b.tipo === 'secao' && (b.secao === 'plano' || b.secao === 'movimento' || b.secao === 'glossario'));
    mudarBlocos(anexo < 0 ? [...blocos, novo] : [...blocos.slice(0, anexo), novo, ...blocos.slice(anexo)]);
  }

  function anotar<K extends keyof NotasRelatorio>(campo: K, valor: NotasRelatorio[K])
  {
    dados.relatorios[chave] = { ...notas, [campo]: valor };
  }

  const citadosConclusao = $derived(citadosNoTexto(notas.conclusao ?? '', demandasPdf));
  const impacto = $derived(impactoDaConclusao(notas, demandasPdf, dados.pessoas));

  function marcarCausa(codigo: string, causa: boolean)
  {
    const causas = new Set(notas.causas ?? []);
    if (causa) causas.add(codigo);
    else causas.delete(codigo);
    const necessarios = (notas.necessarios ?? []).filter((item) => !causa || item !== codigo);
    dados.relatorios[chave] = { ...notas, causas: [...causas], necessarios };
  }

  function marcarNecessario(codigo: string, ligado: boolean)
  {
    const atual = new Set(notas.necessarios ?? []);
    if (ligado) atual.add(codigo);
    else atual.delete(codigo);
    anotar('necessarios', [...atual]);
  }

  const auditoriaDiretoria = $derived(modelo.id === 'diretoria'
    ? auditarFila(
      demandasPdf,
      ctx.anterior?.foto ? (ctx.anterior.foto.cards ?? []) : undefined,
      /^\d{4}-\d{2}-\d{2}/.test(emissaoCapa) ? emissaoCapa.slice(0, 10) : periodo.fim,
      dados.pessoas,
    )
    : undefined);
  const semanasLeitura = $derived(semanasComLeitura(dados.fotos, periodo.fim));
  const frasesFila = $derived(auditoriaDiretoria ? frasesDaAuditoria(auditoriaDiretoria) : []);
  const camposRedacao: { chave: keyof RedacaoDiretoria; rotulo: string }[] = [
    { chave: 'contexto', rotulo: 'Resumo executivo' },
    { chave: 'fila', rotulo: 'Fila e prazos' },
    { chave: 'equipe', rotulo: 'Leitura da equipe' },
    { chave: 'evolucao', rotulo: 'Evolução' },
    { chave: 'plano', rotulo: 'Plano' },
    { chave: 'conclusao', rotulo: 'Conclusão' },
  ];
  let redigindo = $state(false);
  let erroRedacao = $state('');
  let refinandoPulso = $state(false);

  async function pedirRedacao()
  {
    if (!auditoriaDiretoria) return;
    redigindo = true;
    erroRedacao = '';
    try
    {
      const resposta = await fetch('/api/ia/diretoria', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          auditoria: auditoriaDiretoria,
          notas: {
            temaTecnico: notas.temaTecnico,
            observacaoEquipe: notas.observacaoEquipe,
            abertura: notas.abertura,
            conclusao: notas.conclusao,
            visao: notas.visao,
            citadas: notas.citadas,
            causas: notas.causas,
            decisoes: notas.decisoes,
            proximosPassos: notas.proximosPassos,
            metaAprovada: notas.metaAprovada,
          },
        }),
      });
      const corpo = await resposta.json();
      if (!resposta.ok) throw new Error(corpo.erro || 'Não consegui redigir.');
      anotar('redacao', corpo as RedacaoDiretoria);
    }
    catch (erro)
    {
      erroRedacao = erro instanceof Error ? erro.message : 'Não consegui redigir.';
    }
    finally
    {
      redigindo = false;
    }
  }

  function editarPulso(campo: keyof Omit<PulsoEditavel, 'origem'>, valor: string)
  {
    const base = dados.relatorios[chave]?.pulso ?? (pulsoCalculado ? pulsoDe(pulsoCalculado) : undefined);
    if (!base)
    {
      if (campo === 'resumo') anotar('resumo', valor || undefined);
      return;
    }
    dados.relatorios[chave] = {
      ...dados.relatorios[chave],
      pulso: { ...base, [campo]: valor },
      ...(campo === 'resumo' ? { resumo: valor || undefined } : {}),
    };
  }

  function atualizarPulso()
  {
    if (!pulsoCalculado) return;
    dados.relatorios[chave] = { ...dados.relatorios[chave], pulso: pulsoDe(pulsoCalculado), resumo: pulsoCalculado.textos.resumo };
  }

  async function refinarPulso()
  {
    if (!pulsoCalculado || refinandoPulso) return;
    refinandoPulso = true;
    erroRedacao = '';
    try
    {
      const textos = await redigirResumoSegunda(pulsoCalculado);
      dados.relatorios[chave] = { ...dados.relatorios[chave], pulso: { ...textos, origem: 'ia' }, resumo: textos.resumo };
    }
    finally
    {
      refinandoPulso = false;
    }
  }

  function editarRedacao(campo: keyof RedacaoDiretoria, valor: string)
  {
    const redacao = { ...notas.redacao, [campo]: valor.trim() ? valor : undefined };
    anotar('redacao', Object.values(redacao).some(Boolean) ? redacao : undefined);
  }

  function editarCapa(campo: keyof CapaRelatorio, valor: string)
  {
    anotar('capa', { ...notas.capa, [campo]: valor.trim() ? valor : undefined });
  }

  const partesPadrao: Record<keyof PartesPdf, boolean> = {
    sintese: true,
    pessoas: true,
    entreSemanas: false,
    atrasos: false,
    telemetria: true,
    graficoPrazo: false,
    encaminhamentos: true,
    fluxo: true,
    fila: true,
    demandas: true,
    capacidade: true,
    graficos: true,
    categorias: true,
    movimentacoes: true,
  };

  function parteLigada(campo: keyof PartesPdf)
  {
    return notas.incluir?.[campo] ?? partesPadrao[campo];
  }

  function marcarParte(campo: keyof PartesPdf, ligado: boolean)
  {
    anotar('incluir', { ...notas.incluir, [campo]: ligado === partesPadrao[campo] ? undefined : ligado });
  }

  // checklist do relatório vivo deste período: marcar e acrescentar tarefas sem sair da tela
  const vivo = $derived(dados.vivos.find((v) => !v.encerradoEm && v.inicio === periodo.inicio && v.fim === periodo.fim));
  let itemNovo = $state('');

  function criarVivo()
  {
    dados.vivos.push(novoVivo(`${modelo.nome}, ${periodo.livre ? `${dataCurta(periodo.inicio)} a ${dataCurta(periodo.fim)}` : `semana de ${dataCurta(periodo.inicio)}`}`, modelo.id, periodo.inicio, periodo.fim, periodo.livre, agoraLocal()));
  }

  function adicionarTarefa(texto: string)
  {
    const t = texto.trim();
    if (!vivo || !t || vivo.itens.some((i) => i.texto === t)) return;
    vivo.itens.push({ id: idCurto(), texto: t, diario: false });
  }

  function enviarProximosPassos()
  {
    for (const linha of (notas.proximosPassos ?? '').split('\n')) adicionarTarefa(linha.replace(/^[-*]\s*/, ''));
  }

  function trocarSemana(nova: string)
  {
    semana = nova;
    semanaAnterior = somarDias(nova, -7);
  }

  function trocarModelo(id: string)
  {
    modeloId = id;
    dados.ultimoModelo = id;
  }

  function alternar(campo: 'frasesOcultas', valor: string)
  {
    const atual = notas[campo] ?? [];
    anotar(campo, atual.includes(valor) ? atual.filter((x) => x !== valor) : [...atual, valor]);
  }

  // mexer nos blocos vale só para este relatório; o modelo continua igual
  function mudarBlocos(novos: Bloco[])
  {
    anotar('blocos', { ...notas.blocos, [modelo.id]: novos });
  }

  function voltarAoModelo()
  {
    const { [modelo.id]: _, ...outros } = notas.blocos ?? {};
    const { secoesOcultas: _antigas, ...resto } = notas;
    dados.relatorios[chave] = { ...resto, blocos: outros };
  }

  function salvarComoModelo()
  {
    const nome = prompt('Nome do modelo novo:', `${modelo.nome} (cópia)`)?.trim();
    if (!nome) return;
    const novo = { ...$state.snapshot(modelo), id: novoId(), nome, blocos: $state.snapshot(blocos) as Bloco[] };
    dados.modelos.push(novo);
    voltarAoModelo();
    trocarModelo(novo.id);
  }

  const entrada = () => ({
    dados: $state.snapshot(dados) as Dados,
    ctx,
    notas: $state.snapshot(notas) as NotasRelatorio,
    resumo: notas.resumo ?? resumoPronto,
    modelo: $state.snapshot(modelo),
    blocos: $state.snapshot(blocos) as Bloco[],
  });

  const projetoAtual = $derived(ctx.atual.foto?.pasta || dados.prefixo || 'DEV');
  const pulsoCalculado = $derived.by(() => periodo.livre ? undefined : analisarSemana({
    dados,
    projeto: projetoAtual,
    segunda: semana,
    fotoAtual: ctx.atual.foto,
    fotoAnterior: fotoAnteriorDoProjeto(dados, ctx.atual.foto, projetoAtual),
    gov: dados.governancaSemanal?.[semana] ?? {},
    historico: consolidarMemoriaProjeto(dados, projetoAtual),
    hoje: hoje(),
  }));
  $effect(() =>
  {
    const calculado = pulsoCalculado;
    if (!calculado) return;
    const salvas = dados.relatorios[chave];
    if (salvas?.pulso && !bloqueiosEmTextoCorrido(salvas.pulso.bloqueios) && !bloqueiosEmTextoCorrido(salvas.decisoes)) return;
    if (salvas && bloqueiosEmTextoCorrido(salvas.decisoes)) salvas.decisoes = undefined;
    dados.relatorios[chave] = aplicarPulso(dados.relatorios[chave], pulsoDe(calculado));
  });
  const semanaRef = $derived(periodo.livre ? segundaDaSemana(periodo.fim) : semana);
  const chaveVivo = $derived(chaveLinkVivo(projetoAtual, semanaRef));
  const linkVivoAtual = $derived(dados.linksVivosSemana?.[chaveVivo]);
  const linkVivoAtivo = $derived(!!linkVivoAtual?.ativo && !!linkVivoAtual?.codigo);
  const cardsComDono = $derived(comDonoCadastrado(demandasPdf, dados.pessoas));
  const fotoAnteriorRel = $derived(fotoAnteriorDoProjeto(dados, ctx.atual.foto, projetoAtual));
  const cardsAnterioresRel = $derived(fotoAnteriorRel ? comDonoCadastrado(fotoAnteriorRel.cards ?? [], dados.pessoas) : undefined);
  const analiseRelatorio = $derived(analisarSemanaPorCategoria(cardsComDono, cardsAnterioresRel, dados.pessoas));
  const totAnalise = $derived(analiseRelatorio.totais);
  const situacaoAtual = $derived(situacaoParaLink());
  const linhaFilaAtual = $derived(filaRelatorio.at(-1));
  const metaAtual = $derived(metaDoMes(periodo.fim));
  const horasFmt = (n: number) => n.toLocaleString('pt-BR', { maximumFractionDigits: 1 });

  const logada = $derived(nuvem.estado === 'ok' || nuvem.estado === 'sincronizando' || nuvem.estado === 'erro');
  let publicando = $state(false);
  let desativandoLink = $state(false);
  let emitindoExcel = $state(false);
  let erroLink = $state('');
  let avisoLink = $state('');

  function sugerirElaboradoPor(): string
  {
    const candidatos = [
      nuvem.nome?.trim(),
      lerSessao()?.nome?.trim(),
      dados.identificacao.elaboradoPor?.trim(),
    ].filter((valor): valor is string => !!valor);
    return candidatos.find((nome) => /\s+/.test(nome)) ?? candidatos[0] ?? '';
  }

  function situacaoParaLink(): { codigo: 'no_prazo' | 'atencao' | 'em_risco' | 'personalizado'; texto: string }
  {
    const cor = notas.semaforo ?? semaforoAuto;
    if (cor === 'verde') return { codigo: 'no_prazo', texto: 'No prazo' };
    if (cor === 'amarelo') return { codigo: 'atencao', texto: 'Atenção' };
    if (cor === 'vermelho') return { codigo: 'em_risco', texto: 'Em risco' };
    return { codigo: 'personalizado', texto: notas.capa?.situacao?.trim() || 'Acompanhamento' };
  }

  async function publicarLink()
  {
    if (!nuvemLigada())
    {
      erroLink = 'Entre na sua conta para publicar o link vivo.';
      return;
    }
    publicando = true;
    erroLink = '';
    avisoLink = '';
    try
    {
      const instantaneo = $state.snapshot(dados) as Dados;
      const sit = situacaoParaLink();
      const salvo = await publicarOuAtualizarLinkVivo(
        instantaneo,
        {
          projeto: projetoAtual,
          semana: semanaRef,
          titulo: tituloCapa,
          elaboradoPor: sugerirElaboradoPor(),
          destinatario: dados.identificacao.destinatario || 'Diretoria / Gestão',
          situacao: sit.codigo,
          situacaoTexto: sit.texto,
          periodo: periodoCapa,
          nota: notas.abertura ?? notas.resumo ?? '',
          destaques: notas.destaques ?? notas.proximosPassos ?? '',
          partes: {
            fila: parteLigada('fila'),
            demandas: parteLigada('demandas'),
            capacidade: parteLigada('capacidade'),
            graficos: parteLigada('graficos'),
            categorias: parteLigada('categorias'),
            movimentacoes: parteLigada('movimentacoes'),
          },
        },
        linkVivoAtual?.codigo,
      );
      dados.linksVivosSemana = { ...dados.linksVivosSemana, [chaveVivo]: salvo };
      salvarAgora($state.snapshot(dados) as Dados);
      await copiarSaida('link', linkDe(salvo.codigo));
      avisoLink = 'Link vivo publicado e copiado.';
    }
    catch (x)
    {
      erroLink = x instanceof Error && !('code' in x) ? x.message : textoDoErro(x);
    }
    finally
    {
      publicando = false;
    }
  }

  async function desativarLinkAtual()
  {
    if (!linkVivoAtual?.codigo) return;
    desativandoLink = true;
    erroLink = '';
    avisoLink = '';
    try
    {
      await desativarLinkVivo(linkVivoAtual.codigo);
      dados.linksVivosSemana = {
        ...dados.linksVivosSemana,
        [chaveVivo]: { ...linkVivoAtual, ativo: false },
      };
      salvarAgora($state.snapshot(dados) as Dados);
      avisoLink = 'Link vivo desativado.';
    }
    catch (x)
    {
      erroLink = x instanceof Error && !('code' in x) ? x.message : textoDoErro(x);
    }
    finally
    {
      desativandoLink = false;
    }
  }

  async function exportarExcel()
  {
    emitindoExcel = true;
    erro = '';
    try
    {
      const sit = situacaoParaLink();
      await baixarXlsxSemana(analiseRelatorio, {
        titulo: tituloCapa,
        projeto: projetoAtual,
        periodo: periodoCapa,
        elaboradoPor: sugerirElaboradoPor(),
        destinatario: dados.identificacao.destinatario || 'Diretoria / Gestão',
        situacao: sit.texto,
        semana: semanaRef,
        fim: periodo.fim,
      });
    }
    catch (x)
    {
      erro = `Não consegui gerar o Excel: ${String(x)}`;
    }
    finally
    {
      emitindoExcel = false;
    }
  }

  // refaz a prévia meio segundo depois da última mudança
  $effect(() =>
  {
    const e = entrada();
    const espera = setTimeout(async () =>
    {
      gerando = true;
      try
      {
        const blob = await gerarPdf(e);
        if (previa) URL.revokeObjectURL(previa);
        previa = URL.createObjectURL(blob);
        erro = '';
      }
      catch (x)
      {
        erro = `Não consegui gerar o PDF: ${String(x)}`;
      }
      finally
      {
        gerando = false;
      }
    }, 500);
    return () => clearTimeout(espera);
  });
</script>

<main>
  <aside>
    <div class="topo">
      <h1>Relatório</h1>
      <Button variant="primary" onclick={async () => { try { erro = ''; await baixarPdf(entrada()); } catch (x) { erro = `Não consegui baixar o PDF: ${String(x)}`; } }}>
        <Icon name="pdf" />
        Baixar PDF
      </Button>
    </div>

    <div class="grupo">
      <Select
        label="Modelo"
        value={modelo.id}
        options={todosModelos(dados).map((m) => ({ id: m.id, label: `${m.nome}${ehPronto(m.id) ? '' : ' (meu)'}` }))}
        aomudar={trocarModelo}
      />
      <p class="dica">{modelo.descricao} <a href="/modelos">gerenciar modelos</a></p>
      {#if modelo.periodo === 'livre'}
        <div class="datas">
          <Input label="De" type="date" bind:value={de} max={ate} />
          <Input label="Até" type="date" bind:value={ate} min={de} />
        </div>
      {:else}
        <Select
          label="Semana"
          value={semana}
          options={semanas.map((s) => ({ id: s, label: `${dataCurta(s)} a ${dataCurta(somarDias(s, 4))}` }))}
          aomudar={trocarSemana}
        />
        <Select
          label="Comparar com"
          bind:value={semanaAnterior}
          options={opcoesAnteriores.map((s) => ({ id: s, label: `${dataCurta(s)} a ${dataCurta(somarDias(s, 4))}` }))}
        />
      {/if}
    </div>
    {#if !ctx.atual.foto}<p class="aviso">{ctx.livre ? "Este período" : "Esta semana"} ainda não tem foto do painel. <a href="/painel">Abrir o diário do painel</a></p>{/if}
    {#if !ctx.anterior}<p class="dica">{ctx.livre ? "Sem foto antes do período: o comparativo usa a primeira foto do período quando houver duas." : "Sem dados da semana anterior: o comparativo aparece quando existir uma semana antes desta."}</p>{/if}

    <div class="bloco">
      <h2>Capa</h2>
      <p class="dica">O que sai na primeira página. Apague um campo para voltar ao texto do sistema. Mexer aqui não muda o modelo.</p>
      <label>Título
        <input value={tituloCapa} oninput={(e) => editarCapa('titulo', e.currentTarget.value)} />
      </label>
      <label>Projeto
        <input value={projetoCapa} oninput={(e) => editarCapa('projeto', e.currentTarget.value)} />
      </label>
      <label>Período
        <input value={periodoCapa} oninput={(e) => editarCapa('periodo', e.currentTarget.value)} />
      </label>
      <label>Número do documento
        <input value={numeroCapa} oninput={(e) => editarCapa('numero', e.currentTarget.value)} />
      </label>
      <label>Emissão
        <input type="date" value={emissaoCapa} oninput={(e) => editarCapa('emissao', e.currentTarget.value)} />
      </label>
      <label>Área <input bind:value={dados.identificacao.area} /></label>
      <label>Elaborado por <input bind:value={dados.identificacao.elaboradoPor} placeholder="Seu nome" /></label>
      <label>Cargo <input bind:value={dados.identificacao.cargo} /></label>
      <label>Destinatário <input bind:value={dados.identificacao.destinatario} placeholder="Nome do gestor" /></label>
      <label>Situação geral
        <select value={notas.semaforo ?? ''} onchange={(e) => anotar('semaforo', (e.currentTarget.value || undefined) as CorSemaforo | undefined)}>
          <option value="">Automático{semaforoAuto ? ` (${nomesSemaforo[semaforoAuto]})` : ''}</option>
          {#each Object.entries(nomesSemaforo) as [cor, nome] (cor)}<option value={cor}>{nome}</option>{/each}
        </select>
      </label>
      <p class="dica">Este é o texto da capa. A opção que você escolher substitui a leitura automática.</p>
    </div>

    {#if modelo.id === 'diretoria'}
      <div class="bloco">
        <h2>Ressalva da fila</h2>
        <p class="dica">Estes números vêm da foto da semana, antes de qualquer texto. O PDF usa os mesmos.</p>
        {#each frasesFila as frase (frase)}
          <p>{frase}</p>
        {/each}
        <p class="dica">{semanasLeitura >= 2 ? 'Há duas semanas com leitura. A telemetria entra antes da conclusão.' : 'A telemetria fica de fora até haver duas semanas com leitura.'}</p>
        <label class="marcavel"><input type="checkbox" checked={parteLigada('telemetria')} onchange={(e) => marcarParte('telemetria', e.currentTarget.checked)} /> Incluir a telemetria antes da conclusão</label>
        <label class="marcavel"><input type="checkbox" checked={parteLigada('fluxo')} onchange={(e) => marcarParte('fluxo', e.currentTarget.checked)} /> Incluir governança de fluxo e PDI (quando há plano congelado no Ritual)</label>
      </div>

      <div class="bloco">
        <h2>Tema e equipe</h2>
        <label>Tema técnico do período
          <textarea rows="3" value={notas.temaTecnico ?? ''} placeholder="Opcional. Vazio omite a seção." oninput={(e) => anotar('temaTecnico', e.currentTarget.value || undefined)}></textarea>
        </label>
        <label>Observação da equipe
          <textarea rows="3" value={notas.observacaoEquipe ?? ''} placeholder="Opcional. Entra no parágrafo da equipe." oninput={(e) => anotar('observacaoEquipe', e.currentTarget.value || undefined)}></textarea>
        </label>
      </div>

      <div class="bloco">
        <h2>Abertura e conclusão</h2>
        <p class="dica">Um texto no início e outro no fim do documento. Digite # para citar uma demanda pelo código ou pelo título. Um código escrito à mão também entra na conta.</p>
        <p class="rotulo">Abertura</p>
        <TextoComCitacoes
          valor={notas.abertura ?? ''}
          cards={demandasPdf}
          pessoas={dados.pessoas}
          placeholder="O que a gestão precisa ler antes do resumo."
          onmudar={(texto) => anotar('abertura', texto || undefined)}
        />
        <p class="rotulo">Conclusão</p>
        <TextoComCitacoes
          valor={notas.conclusao ?? ''}
          cards={demandasPdf}
          pessoas={dados.pessoas}
          rows={5}
          placeholder="O que mudou o planejado, e quais demandas isso atrasa."
          onmudar={(texto) => anotar('conclusao', texto || undefined)}
        />
        <label class="outro">Outro motivo (horas)
          <input type="number" min="0" step="0.5" value={notas.horasOutroMotivo ?? ''} oninput={(e) => {
            const n = Number(e.currentTarget.value);
            anotar('horasOutroMotivo', e.currentTarget.value === '' || !Number.isFinite(n) || n < 0 ? undefined : n);
          }} />
        </label>
        {#if citadosConclusao.length}
          <ul class="impacto">
            {#each citadosConclusao as codigo (codigo)}
              {@const card = demandasPdf.find((c) => c.codigo === codigo)}
              {@const causa = (notas.causas ?? []).includes(codigo)}
              {@const linha = impacto.afetadas.find((item) => item.codigo === codigo)}
              <li class:causa>
                <b class="maquina">{codigo}</b>
                <span>{card?.titulo || card?.assunto || 'Sem título'}</span>
                <span>{card ? (nomeDoDono(card, dados.pessoas) || 'sem responsável') : ''}</span>
                <span>{dataCurta(card ? dataDaDemanda(card) : undefined)}</span>
                <Button variant={causa ? 'secondary' : 'ghost'} size="compact" onclick={() => marcarCausa(codigo, !causa)}>{causa ? 'Causa' : 'Afetada'}</Button>
                {#if linha}
                  <span>+{linha.dias} {linha.dias === 1 ? 'dia útil' : 'dias úteis'}, novo prazo {dataCurta(linha.novoPrazo)}</span>
                  <label class="marcavel">
                    <input type="checkbox" checked={linha.necessario} onchange={(e) => marcarNecessario(codigo, e.currentTarget.checked)} />
                    atraso necessário
                  </label>
                {/if}
              </li>
            {/each}
          </ul>
          <p class="total">{fraseDoImpacto(impacto)}</p>
        {/if}
      </div>

      <div class="bloco">
        <h2>Redação dos blocos</h2>
        <p class="dica">A IA só redige números que a auditoria já contou. Sem chave, o PDF sai com as tabelas, os gráficos e o que você escreveu.</p>
        <Button variant="secondary" onclick={pedirRedacao} disabled={redigindo || !auditoriaDiretoria} loading={redigindo}>{redigindo ? 'Redigindo…' : 'Pedir a redação'}</Button>
        {#if erroRedacao}<p class="dica">{erroRedacao}</p>{/if}
        {#if notas.redacao}
          {#each camposRedacao as campo (campo.chave)}
            <label>{campo.rotulo}
              <textarea rows="3" value={notas.redacao?.[campo.chave] ?? ''} oninput={(e) => editarRedacao(campo.chave, e.currentTarget.value)}></textarea>
            </label>
          {/each}
          <Button variant="ghost" size="compact" onclick={() => anotar('redacao', undefined)}>Tirar a redação</Button>
        {/if}
      </div>
    {/if}

    <div class="bloco">
      <div class="titulo-bloco">
        <h2>Resumo executivo</h2>
        <Button variant="ghost" size="compact" onclick={() => anotar('resumo', resumoPronto)} disabled={!resumoPronto}>usar texto sugerido</Button>
      </div>
      <textarea
        rows="5"
        value={notas.resumo ?? resumoPronto}
        placeholder={resumoPronto || 'Em 2 ou 3 frases: como a semana está e o que muda para a gestão.'}
        oninput={(e) => editarPulso('resumo', e.currentTarget.value)}
      ></textarea>
      {#if pulsoCalculado}
        <label>O que andou
          <textarea rows="2" value={notas.pulso?.oQueAndou ?? pulsoCalculado.textos.oQueAndou} oninput={(e) => editarPulso('oQueAndou', e.currentTarget.value)}></textarea>
        </label>
        <label>Bloqueios e estagnação
          <textarea rows="3" value={notas.pulso?.bloqueios ?? pulsoCalculado.textos.bloqueios} oninput={(e) => editarPulso('bloqueios', e.currentTarget.value)}></textarea>
        </label>
        <label>Chance da semana
          <textarea rows="3" value={notas.pulso?.chance ?? pulsoCalculado.textos.chance} oninput={(e) => editarPulso('chance', e.currentTarget.value)}></textarea>
        </label>
        <div class="titulo-bloco">
          <Button variant="ghost" size="compact" onclick={atualizarPulso}>Atualizar da semana</Button>
          <Button variant="secondary" size="compact" loading={refinandoPulso} onclick={refinarPulso}>Refinar texto (IA)</Button>
        </div>
      {/if}
      <EscreverComIa instrucao="Escreva um resumo executivo de 3 a 4 frases sobre o período: como está o prazo contra a meta, o que mudou e o que pede atenção." fatos={() => textoPacote(dados, ctx, notas, true)} aceitar={(t) => editarPulso('resumo', t)} />
      <p class="dica">{executivo ? 'Este texto já entra no PDF. Apague uma frase só se quiser reescrever.' : 'Se ficar vazio, o PDF usa o texto sugerido pelo sistema.'}</p>
      {#if executivo}
        <label class="marcavel">
          <input type="checkbox" checked={!!notas.anexarPrints} onchange={(e) => anotar('anexarPrints', e.currentTarget.checked || undefined)} />
          Incluir anexos de prints no final
        </label>
        {#if modelo.id === 'fechamento-sexta'}
          <label>Qualidade (%)
            <input type="number" min="0" max="100" value={notas.qualidadePct ?? painel?.qualidade ?? ''} oninput={(e) => anotar('qualidadePct', e.currentTarget.value === '' ? undefined : Number(e.currentTarget.value))} />
          </label>
          <p class="dica">Meta de 95%. O número vem das entregas sem reabertura; ajuste se a leitura não bastar.</p>
        {/if}
      {/if}
    </div>

    <div class="bloco">
      <div class="titulo-bloco">
        <h2>Por que está {leitura.nome || 'assim'}</h2>
        <Button variant="ghost" size="compact" onclick={() => anotar('porqueSituacao', undefined)} disabled={notas.porqueSituacao === undefined}>usar a leitura</Button>
      </div>
      <p class="dica">Três linhas, logo depois do resumo. O detalhe de cada demanda fica na tabela. A IA só reescreve estes números.</p>
      <textarea
        rows="4"
        value={leitura.texto}
        oninput={(e) => anotar('porqueSituacao', e.currentTarget.value)}
      ></textarea>
      <EscreverComIa
        rotuloBotao="Reescrever a síntese com IA"
        maxTokens={280}
        fatos={() => leitura.fatos}
        instrucao={`A situação geral está «${leitura.nome || 'indefinida'}». Reescreva em exatamente 3 bullets, cada um começando com '- '. Bullet 1: total de demandas, quantas no ritmo e quantas em acompanhamento, citando no máximo 3 IDs críticos. Bullet 2: quem concentra a carga, com horas e capacidade, e a frente. Bullet 3: só os IDs com prazo ate 48h ou bloqueio crítico, sem descrição, horas ou etapas. Use somente os números do material. Não liste demanda por demanda.`}
        aceitar={(t) => anotar('porqueSituacao', t)}
      />
    </div>

    {#if executivo && demandasPdf.length}
      <div class="bloco">
        <h2>Demandas neste PDF</h2>
        <p class="dica">{demandasPdf.filter((c) => !notas.revisoes?.[c.codigo]?.fora).length} de {demandasPdf.length} no documento. Desmarque para tirar; toque na demanda para reescrever o texto.</p>
        <input class="busca-pdf" type="search" aria-label="Buscar demanda do PDF" placeholder="Buscar por código ou título" bind:value={buscaPdf} />
        <ul class="demandas-pdf">
          {#each demandasPdf as card (card.codigo)}
            {@const revisao = notas.revisoes?.[card.codigo]}
            {@const tituloCard = revisao?.titulo ?? card.titulo ?? ''}
            {@const aberta = cardPdfAberto === card.codigo}
            {#if `${card.codigo} ${tituloCard}`.toLowerCase().includes(buscaPdf.trim().toLowerCase())}
              <li class:fora={revisao?.fora}>
                <input type="checkbox" aria-label={`Incluir ${card.codigo} no PDF`} checked={!revisao?.fora} onchange={() => anotar('revisoes', { ...notas.revisoes, [card.codigo]: { ...revisao, fora: !revisao?.fora } })} />
                <button type="button" aria-expanded={aberta} onclick={() => (cardPdfAberto = aberta ? '' : card.codigo)}>
                  <span class="maquina">{card.codigo}</span>
                  <span class:cortado={!aberta}>{tituloCard || 'Sem título'}</span>
                </button>
                {#if aberta}
                  <div class="revisao">
                    <label>Título
                      <input value={tituloCard} oninput={(e) => anotar('revisoes', { ...notas.revisoes, [card.codigo]: { ...revisao, titulo: e.currentTarget.value } })} />
                    </label>
                    <label>Por quê
                      <textarea rows="3" value={revisao?.porque ?? card.porque ?? ''} oninput={(e) => anotar('revisoes', { ...notas.revisoes, [card.codigo]: { ...revisao, porque: e.currentTarget.value } })}></textarea>
                    </label>
                  </div>
                {/if}
              </li>
            {/if}
          {/each}
        </ul>
      </div>
    {/if}

    <div class="bloco">
      <h2>O que o sistema percebeu</h2>
      <p class="dica">Desmarque o que não quer no PDF.</p>
      {#each ctx.frases as f, i (i)}
        <label class="marcavel {f.tom}">
          <input type="checkbox" checked={!notas.frasesOcultas?.includes(f.texto)} onchange={() => alternar('frasesOcultas', f.texto)} />
          <span>{f.texto}</span>
        </label>
      {:else}
        <p class="dica">Nada para comparar ainda.</p>
      {/each}
    </div>

    <div class="bloco">
      <div class="titulo-bloco">
        <h2>Blocos deste relatório</h2>
        {#if mexido}<Button variant="ghost" size="compact" onclick={voltarAoModelo}>voltar ao modelo</Button>{/if}
      </div>
      <p class="dica">O PDF segue esta ordem. Adicione texto, gráfico ou tabela em qualquer ponto e suba ou desça. Mexer aqui não muda o modelo.</p>
      <ListaDeBlocos listas={dados.listas} fluxos={dados.fluxos} pessoas={dados.pessoas} {pastas} {registrosLista} {blocos} onmudar={mudarBlocos} />
      <Button variant="ghost" size="compact" onclick={salvarComoModelo}>salvar estes blocos como modelo novo</Button>
    </div>

    {#if registrosDoPeriodo.length}
      <div class="bloco destaque-material">
        <div class="titulo-bloco">
          <h2>Diário do painel neste período ({registrosDoPeriodo.length})</h2>
          <Button variant="ghost" size="compact" onclick={puxarDoDiario} disabled={blocos.some((b) => b.tipo === 'anotacao')}>incluir no relatório</Button>
        </div>
        {#each registrosDoPeriodo.slice(0, 6) as r (r.id)}
          <p class="dica"><b>{dataCurta(r.data)} · {r.pasta}</b> {r.motivo || r.resumo}</p>
        {/each}
        <p class="dica">Os registros entram antes dos anexos, com o texto e os prints. Para escolher só alguns, use o bloco "Diário do painel" acima.</p>
      </div>
    {/if}

    <div class="bloco">
      <h2>Texto da supervisão</h2>
      <p class="dica">Só entra no PDF o que você escrever aqui. Vazio fica de fora.</p>
      <EscreverComIa
        rotuloBotao="Escrever os 3 campos com IA"
        fatos={() => textoPacote(dados, ctx, notas, true)}
        lote={[
          { rotulo: 'Destaques da semana', instrucao: 'Liste de 3 a 5 destaques do período, uma linha cada, começando com \'- \'. Só o que o material sustenta: entregas concluídas, metas atingidas e melhoras.', aceitar: (t) => anotar('destaques', t) },
          { rotulo: 'Decisões e apoio necessários', instrucao: 'Liste o que a gestão precisa decidir ou destravar, uma linha cada, começando com \'- \'. Só o que o material sustenta (riscos abertos, decisões vencidas, alertas). Se não houver nada, escreva \'- Nenhuma decisão pendente.\'', aceitar: (t) => anotar('decisoes', t) },
          { rotulo: 'Próximos passos', instrucao: 'Liste os próximos passos, uma linha cada, começando com \'- \': o que será feito, por quem e até quando, usando só o plano e os alertas do material.', aceitar: (t) => anotar('proximosPassos', t) },
        ]}
      />
      <label>Destaques da semana
        <textarea rows="3" value={notas.destaques ?? ''} oninput={(e) => anotar('destaques', e.currentTarget.value || undefined)} placeholder="Entregas, avanços e o que deu certo."></textarea>
      </label>
      <label>Riscos e decisões
        <textarea rows="3" value={notas.decisoes ?? ''} oninput={(e) => anotar('decisoes', e.currentTarget.value || undefined)} placeholder="O que a gestão precisa decidir ou destravar, com prazo."></textarea>
      </label>
      <label>Próximos passos
        <textarea rows="3" value={notas.proximosPassos ?? ''} oninput={(e) => anotar('proximosPassos', e.currentTarget.value || undefined)} placeholder="O que será feito, por quem, até quando e para quê."></textarea>
      </label>
    </div>

    <div class="bloco">
      <h2>Checklist e tarefas do período</h2>
      {#if vivo}
        {@const pr = progressoVivo(vivo, hoje())}
        <p class="dica">{pr.feitos} de {pr.total} itens marcados hoje. <a href="/vivos?id={vivo.id}">abrir o checklist diário</a></p>
        {#each vivo.itens as item (item.id)}
          <label class="marcavel"><input type="checkbox" checked={itemFeito(item, hoje())} onchange={() => alternarItem(item, hoje())} /> {item.texto}{item.diario ? ' (todo dia)' : ''}</label>
        {/each}
        <div class="nova-tarefa">
          <input bind:value={itemNovo} placeholder="Nova tarefa para marcar" onkeydown={(e) => { if (e.key === 'Enter') { adicionarTarefa(itemNovo); itemNovo = ''; } }} />
          <Button variant="secondary" size="compact" disabled={!itemNovo.trim()} onclick={() => { adicionarTarefa(itemNovo); itemNovo = ''; }}>Adicionar</Button>
          <Button variant="ghost" size="compact" disabled={!notas.proximosPassos?.trim()} onclick={enviarProximosPassos} title="Cada linha dos próximos passos vira uma tarefa do checklist">Mandar os próximos passos para o checklist</Button>
        </div>
      {:else}
        <p class="dica">Crie o checklist diário deste período para ter um checklist de tarefas, marcar o que foi feito e registrar o dia.</p>
        <Button variant="secondary" onclick={criarVivo}>Criar checklist diário deste período</Button>
      {/if}
    </div>

    <div class="bloco">
      <h2>Link vivo interativo</h2>
      <p class="dica">Funciona com qualquer modelo. Gera um link público somente-leitura que se atualiza automaticamente quando você edita o Diário ou a Semana.</p>
      {#if nuvem.estado === 'desligada'}
        <p class="aviso">Precisa da nuvem ligada. Veja Meu perfil.</p>
      {:else if !logada}
        <p class="aviso">Entre na sua conta para publicar. <a href="/entrar">Entrar</a></p>
      {:else}
        <div class="saidas">
          <Button variant="secondary" disabled={publicando} loading={publicando} onclick={publicarLink}>
            <Icon name="copy" />
            {linkVivoAtivo ? 'Atualizar e copiar link vivo' : 'Publicar / Copiar link vivo'}
          </Button>
          {#if linkVivoAtivo && linkVivoAtual}
            <div class="linha-vivo">
              <StatusLozenge tone="brand">Link vivo ativo</StatusLozenge>
              <Button variant="ghost" size="compact" onclick={() => copiarSaida('link', linkDe(linkVivoAtual.codigo))}>
                <Icon name="copy" />
                {copiado === 'link' ? 'Link copiado!' : 'Copiar link'}
              </Button>
              <Button variant="ghost" size="compact" loading={desativandoLink} onclick={desativarLinkAtual}>
                Desativar link
              </Button>
            </div>
          {/if}
        </div>
        {#if avisoLink}<p class="aviso-ok">{avisoLink}</p>{/if}
        {#if erroLink}<p class="aviso">{erroLink}</p>{/if}
      {/if}
    </div>

    <div class="saidas">
      <Button variant="secondary" loading={emitindoExcel} onclick={exportarExcel}>
        <Icon name="sheet" />
        Exportar Excel (.xlsx)
      </Button>
    </div>
    <div class="saidas">
      <Button variant="ghost" size="compact" onclick={() => copiarSaida('teams', textoTeams(dados, ctx, notas))}>{copiado === 'teams' ? 'Copiado!' : 'Copiar mensagem do Teams'}</Button>
      <Button variant="ghost" size="compact" onclick={() => copiarSaida('pacote', textoPacote(dados, ctx, notas))}>{copiado === 'pacote' ? 'Copiado!' : 'Copiar pacote para IA'}</Button>
      <Button variant="ghost" size="compact" onclick={() => baixarTexto(textoPacote(dados, ctx, notas), `pacote-ia-${dados.prefixo}-${chave}.md`)}>Baixar pacote (.md)</Button>
    </div>
  </aside>

  <section class="previa" aria-label="Prévia viva do relatório">
    <header class="cabeca-previa">
      <div>
        <div class="selos-previa">
          <StatusLozenge tone="neutral">{projetoCapa}</StatusLozenge>
          <StatusLozenge tone={situacaoAtual.codigo === 'no_prazo' ? 'brand' : situacaoAtual.codigo === 'atencao' ? 'warn' : situacaoAtual.codigo === 'em_risco' ? 'danger' : 'neutral'}>{situacaoAtual.texto}</StatusLozenge>
          {#if linkVivoAtivo}
            <StatusLozenge tone="brand">Link vivo ativo</StatusLozenge>
          {/if}
        </div>
        <h2>{tituloCapa}</h2>
        <p class="dica">{periodoCapa} · Modelo {modelo.nome}</p>
      </div>
    </header>

    <div class="grade-kpis">
      <MetricCard
        label="Demandas ativas"
        value={String(totAnalise.totalDemandas)}
        detail={`Suporte: ${totAnalise.qtdSuporte} · Ajustes: ${totAnalise.qtdAjustes} · Sistema: ${totAnalise.qtdSistema}`}
        tone="brand"
      />
      <MetricCard
        label="Tempo hábil restante"
        value={`${horasFmt(totAnalise.tempoHabilRestante)}h`}
        detail={`Capacidade ${horasFmt(totAnalise.capacidade)}h · Alocado ${horasFmt(totAnalise.horasAlocadas)}h`}
        tone={totAnalise.tempoHabilRestante < 0 ? 'danger' : 'success'}
      />
      <MetricCard
        label="Entregas no prazo"
        value={linhaFilaAtual?.prazoPct !== undefined ? `${linhaFilaAtual.prazoPct}%` : '—'}
        detail={`Meta do mês: ≥ ${metaAtual}%`}
        progress={linhaFilaAtual?.prazoPct}
        tone={linhaFilaAtual?.prazoPct === undefined ? 'brand' : linhaFilaAtual.prazoPct >= metaAtual ? 'success' : 'danger'}
      />
    </div>

    <div class="selos-previa">
      {#if parteLigada('fila')}<StatusLozenge tone="neutral">Fila e prazos</StatusLozenge>{/if}
      {#if parteLigada('demandas')}<StatusLozenge tone="neutral">Demandas e riscos</StatusLozenge>{/if}
      {#if parteLigada('categorias')}<StatusLozenge tone="neutral">Suporte × Ajustes × Sistema</StatusLozenge>{/if}
      {#if parteLigada('capacidade')}<StatusLozenge tone="neutral">Capacidade</StatusLozenge>{/if}
      {#if parteLigada('movimentacoes')}<StatusLozenge tone="neutral">Movimentações</StatusLozenge>{/if}
      {#if parteLigada('graficos')}<StatusLozenge tone="neutral">Gráficos</StatusLozenge>{/if}
    </div>

    {#if cargaRelatorio.length || fluxoRelatorio.length || prazoRelatorio.length || backlogRelatorio.length}
      <div class="grade-graficos">
        {#if cargaRelatorio.length}
          <BarChart
            label="Carga por pessoa"
            unit="h"
            categories={cargaRelatorio.map((pessoa) => pessoa.nome)}
            series={[
              { id: 'planejado', label: 'Horas planejadas', values: cargaRelatorio.map((pessoa) => pessoa.planejado), tone: 'accent' },
              { id: 'capacidade', label: 'Capacidade semanal', values: cargaRelatorio.map((pessoa) => pessoa.capacidade), tone: 'muted' },
            ]}
          />
        {/if}
        {#if fluxoRelatorio.length}
          <BarChart
            label="Entradas × saídas por semana"
            categories={fluxoRelatorio.map((linha) => dataCurta(linha.semana))}
            series={[
              { id: 'entradas', label: 'Entradas', values: fluxoRelatorio.map((linha) => linha.entradas ?? 0), tone: 'accent' },
              { id: 'saidas', label: 'Saídas', values: fluxoRelatorio.map((linha) => linha.saidas ?? 0), tone: 'ink' },
            ]}
          />
        {/if}
        {#if prazoRelatorio.length}
          <LineChart
            label="Evolução semanal do percentual no prazo"
            unit="%"
            categories={prazoRelatorio.map((linha) => dataCurta(linha.semana))}
            series={[{ id: 'prazo', label: 'No prazo', values: prazoRelatorio.map((linha) => linha.prazoPct ?? 0), tone: 'accent' }]}
            reference={{ label: 'Meta do mês', values: prazoRelatorio.map((linha) => metaDoMes(linha.semana)) }}
          />
        {/if}
        {#if backlogRelatorio.length}
          <LineChart
            label="Evolução do backlog"
            categories={backlogRelatorio.map((linha) => dataCurta(linha.semana))}
            series={[{ id: 'backlog', label: 'Backlog', values: backlogRelatorio.map((linha) => linha.backlog ?? 0), tone: 'ink' }]}
          />
        {/if}
      </div>
    {/if}

    <span class="etiqueta">prévia do PDF{gerando ? ' · atualizando...' : ''}</span>
    {#if erro}<p class="aviso">{erro}</p>{/if}
    {#if previa}
      <iframe src={previa} title="Prévia do relatório"></iframe>
    {:else}
      <p class="dica">Gerando a prévia...</p>
    {/if}
  </section>
</main>

<style>
  main
  {
    display: grid;
    grid-template-columns: minmax(360px, 460px) 1fr;
    gap: var(--space-24);
    align-items: start;
    max-width: 1360px;
    margin: 0 auto;
    padding: var(--space-24) var(--space-16) var(--space-48);
  }
  aside
  {
    display: grid;
    align-content: start;
    gap: var(--space-12);
    min-width: 0;
  }
  h1, h2
  {
    margin: 0;
    color: var(--color-ink);
    font-family: var(--font-display);
    font-size: var(--font-size-md);
    font-weight: 600;
  }
  .saidas { justify-items: start; }
  .grupo, .bloco, .previa, .saidas
  {
    display: grid;
    gap: var(--space-8);
  }
  .bloco
  {
    padding-top: var(--space-16);
    border-top: 1px solid var(--color-line);
    border-radius: var(--radius-none);
  }
  .rotulo, .dica, .aviso, .etiqueta, .total
  {
    margin: 0;
    color: var(--color-muted);
    font-family: var(--font-ui);
    font-size: var(--font-size-sm);
  }
  .aviso { color: var(--color-danger); }
  .outro { max-width: 12rem; }
  .impacto
  {
    display: grid;
    gap: var(--space-8);
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .impacto li
  {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-8) var(--space-12);
    padding: var(--space-8) 0 var(--space-8) var(--space-12);
    border-top: 1px solid var(--color-line);
    border-radius: var(--radius-none);
    color: var(--color-ink);
    font-family: var(--font-ui);
    font-size: var(--font-size-ui);
  }
  .impacto li.causa { box-shadow: var(--shadow-deviation); }
  .titulo-bloco
  {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    justify-content: space-between;
    gap: var(--space-8);
  }
  textarea, .nova-tarefa input
  {
    width: 100%;
    box-sizing: border-box;
    padding: var(--space-8);
    border: 1px solid var(--color-line-strong);
    border-radius: var(--radius-control);
    background: var(--color-field);
    color: var(--color-ink);
    font-family: var(--font-ui);
    font-size: var(--font-size-ui);
    resize: vertical;
  }
  .bloco label:not(.marcavel)
  {
    display: grid;
    gap: var(--space-4);
    color: var(--color-muted);
    font-family: var(--font-ui);
    font-size: var(--font-size-label);
    font-weight: 600;
  }
  .marcavel
  {
    display: flex;
    gap: var(--space-8);
    align-items: flex-start;
    margin: 0;
    padding: var(--space-4) 0;
    border-radius: var(--radius-none);
    color: var(--color-ink);
    font-family: var(--font-ui);
    font-size: var(--font-size-ui);
    font-weight: 400;
  }
  .marcavel.atencao { box-shadow: var(--shadow-deviation); }
  .marcavel input { accent-color: var(--color-accent); }
  .busca-pdf, .revisao input
  {
    width: 100%;
    min-height: 40px;
    box-sizing: border-box;
    padding: 0 var(--space-8);
    border: 1px solid var(--color-line-strong);
    border-radius: var(--radius-control);
    background: var(--color-field);
    color: var(--color-ink);
    font-family: var(--font-ui);
    font-size: var(--font-size-label);
  }
  .demandas-pdf
  {
    max-height: 420px;
    margin: 0;
    padding: 0;
    overflow: auto;
    border-block: 1px solid var(--color-line);
    list-style: none;
    scrollbar-gutter: stable;
  }
  .demandas-pdf li
  {
    display: grid;
    grid-template-columns: var(--space-24) minmax(0, 1fr);
    align-items: center;
  }
  .demandas-pdf li + li { border-top: 1px solid var(--color-line); }
  .demandas-pdf li > input { margin: 0; accent-color: var(--color-accent); }
  .demandas-pdf button
  {
    display: grid;
    grid-template-columns: 76px minmax(0, 1fr);
    align-items: baseline;
    gap: var(--space-8);
    min-height: 40px;
    padding: var(--space-8) 0;
    border: 0;
    background: transparent;
    color: var(--color-ink);
    font-family: var(--font-ui);
    font-size: var(--font-size-label);
    text-align: left;
    cursor: pointer;
  }
  .demandas-pdf button:hover { color: var(--color-accent); }
  .demandas-pdf .cortado { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .demandas-pdf .fora button { color: var(--color-faint); text-decoration: line-through; }
  .revisao
  {
    grid-column: 2;
    display: grid;
    gap: var(--space-8);
    padding-bottom: var(--space-12);
  }
  .revisao input, .revisao textarea { font-weight: 400; }
  .datas
  {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: var(--space-12);
  }
  .maquina
  {
    font-family: var(--font-mono);
    font-size: var(--font-size-xs);
    font-variant-numeric: tabular-nums;
  }
  .previa
  {
    position: sticky;
    top: var(--space-16);
    align-content: start;
    gap: var(--space-16);
    max-height: calc(100vh - var(--space-32));
    overflow-y: auto;
    overscroll-behavior: contain;
    min-width: 0;
  }
  .topo
  {
    position: sticky;
    top: var(--header-altura);
    z-index: var(--z-status);
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-12);
    padding: var(--space-8) 0;
    background: var(--color-canvas);
  }
  .linha-vivo,
  .selos-previa
  {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-8);
  }
  .aviso-ok
  {
    margin: 0;
    color: var(--color-accent);
    font-family: var(--font-ui);
    font-size: var(--font-size-sm);
  }
  .cabeca-previa
  {
    display: grid;
    gap: var(--space-8);
    padding-bottom: var(--space-12);
    border-bottom: 1px solid var(--color-line);
  }
  .cabeca-previa h2 { margin-top: var(--space-8); }
  .grade-kpis
  {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
    gap: var(--space-12);
  }
  .grade-graficos
  {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(300px, 1fr));
    gap: var(--space-16);
  }
  iframe
  {
    width: 100%;
    min-height: 62vh;
    border: 1px solid var(--color-line);
    border-radius: var(--radius-panel);
    background: var(--color-surface);
  }
  .aviso a, .dica a
  {
    color: var(--color-accent);
  }
  .nova-tarefa
  {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-8);
  }
  .nova-tarefa input
  {
    flex: 1 1 14rem;
    resize: none;
  }
  @media (width <= 1000px)
  {
    main { grid-template-columns: 1fr; }
    .previa
    {
      position: static;
      max-height: none;
      overflow-y: visible;
    }
  }
</style>
