<script lang="ts">
  import { page } from '$app/state';
  import { agoraLocal, alternarItem, filtrarRegistros, idCurto, itemFeito, novoVivo, progressoVivo, resumoSugerido, segundaDaSemana, somarDias, type Bloco, type CorSemaforo } from '@supervisao/core';
  import { carregar, hidratarImagens, salvar, type Dados, type NotasRelatorio } from '#lib/armazenamento.ts';
  import { montarInterativo } from '#lib/interativo.ts';
  import EscreverComIa from '#lib/EscreverComIa.svelte';
  import ListaDeBlocos from '#lib/ListaDeBlocos.svelte';
  import { atualizarConteudo, linkDe, publicar } from '#lib/links.ts';
  import { nuvem, textoDoErro } from '#lib/nuvem.svelte.ts';
  import { acharModelo, blocosDoRelatorio, chaveDoRelatorio, ehPronto, novoId, todosModelos } from '#lib/modelos.ts';
  import { baixarPdf, gerarPdf, numeroDoRelatorio } from '#lib/pdf.ts';
  import { baixarTexto, copiar, textoPacote, textoTeams } from '#lib/saidas.ts';
  import { contextoDoRelatorio, dataCurta, dataMedia, hoje, periodoDaSemana, semaforoDoRelatorio, semanasDisponiveis, type Periodo } from '#lib/semana.ts';
  import { explicarSituacao, NOMES_SITUACAO } from '#lib/situacao.ts';
  import type { CapaRelatorio, PartesPdf, RedacaoDiretoria } from '#lib/armazenamento.ts';
  import { auditarFila, frasesDaAuditoria, semanasComLeitura } from '#lib/auditoriaFila.ts';
  import { MODELOS_EXECUTIVOS, painelExecutivo } from '#lib/textosExecutivo.ts';
  import TextoComCitacoes from '#lib/TextoComCitacoes.svelte';
  import { citadosNoTexto, fraseDoImpacto, impactoDaConclusao } from '#lib/impacto.ts';
  import { dataDaDemanda, nomeDoDono } from '#lib/visao.ts';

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

  // link interativo: o mesmo conteúdo do relatório, em página web com marcas e comentários
  const logada = $derived(nuvem.estado === 'ok' || nuvem.estado === 'sincronizando' || nuvem.estado === 'erro');
  const codigoLink = $derived(notas.links?.[modelo.id]);
  let publicando = $state(false);
  let erroLink = $state('');
  let ignoradas = $state<string[]>([]);

  async function publicarLink()
  {
    publicando = true;
    erroLink = '';
    try
    {
      const { relatorio, ignoradas: fora } = montarInterativo(entrada());
      ignoradas = fora;
      if (!relatorio.secoes.length) throw new Error('Este modelo não tem nenhum ponto que dê para publicar. Use o modelo Interativo.');
      if (codigoLink) await atualizarConteudo(codigoLink, relatorio);
      else anotar('links', { ...notas.links, [modelo.id]: await publicar(relatorio) });
      await copiarSaida('link', linkDe((notas.links ?? {})[modelo.id] ?? codigoLink ?? ''));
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
    <h1>Gerador de PDF</h1>

    <div class="grupo">
      <label>Modelo
        <select value={modelo.id} onchange={(e) => trocarModelo(e.currentTarget.value)}>
          {#each todosModelos(dados) as m (m.id)}<option value={m.id}>{m.nome}{ehPronto(m.id) ? '' : ' (meu)'}</option>{/each}
        </select>
      </label>
      <p class="dica">{modelo.descricao} <a href="/modelos">gerenciar modelos</a></p>
      {#if modelo.periodo === 'livre'}
        <div class="datas">
          <label>De <input type="date" bind:value={de} max={ate} /></label>
          <label>Até <input type="date" bind:value={ate} min={de} /></label>
        </div>
      {:else}
        <label>Semana
          <select value={semana} onchange={(e) => trocarSemana(e.currentTarget.value)}>
            {#each semanas as s (s)}<option value={s}>{dataCurta(s)} a {dataCurta(somarDias(s, 4))}</option>{/each}
          </select>
        </label>
        <label>Comparar com
          <select bind:value={semanaAnterior}>
            {#each opcoesAnteriores as s (s)}<option value={s}>{dataCurta(s)} a {dataCurta(somarDias(s, 4))}</option>{/each}
          </select>
        </label>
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
              <li>
                <b class="maquina">{codigo}</b>
                <span>{card?.titulo || card?.assunto || 'Sem título'}</span>
                <span>{card ? (nomeDoDono(card, dados.pessoas) || 'sem responsável') : ''}</span>
                <span>{dataCurta(card ? dataDaDemanda(card) : undefined)}</span>
                <button type="button" class:causa onclick={() => marcarCausa(codigo, !causa)}>{causa ? 'Causa' : 'Afetada'}</button>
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
        <button type="button" onclick={pedirRedacao} disabled={redigindo || !auditoriaDiretoria}>{redigindo ? 'Redigindo…' : 'Pedir a redação'}</button>
        {#if erroRedacao}<p class="dica">{erroRedacao}</p>{/if}
        {#if notas.redacao}
          {#each camposRedacao as campo (campo.chave)}
            <label>{campo.rotulo}
              <textarea rows="3" value={notas.redacao?.[campo.chave] ?? ''} oninput={(e) => editarRedacao(campo.chave, e.currentTarget.value)}></textarea>
            </label>
          {/each}
          <button type="button" class="link" onclick={() => anotar('redacao', undefined)}>Tirar a redação</button>
        {/if}
      </div>
    {/if}

    <div class="bloco">
      <div class="titulo-bloco">
        <h2>Resumo executivo</h2>
        <button class="link" onclick={() => anotar('resumo', resumoPronto)} disabled={!resumoPronto}>usar texto sugerido</button>
      </div>
      <textarea
        rows="5"
        value={notas.resumo ?? resumoPronto}
        placeholder={resumoPronto || 'Em 2 ou 3 frases: como a semana está e o que muda para a gestão.'}
        oninput={(e) => anotar('resumo', e.currentTarget.value || undefined)}
      ></textarea>
      <EscreverComIa instrucao="Escreva um resumo executivo de 3 a 4 frases sobre o período: como está o prazo contra a meta, o que mudou e o que pede atenção." fatos={() => textoPacote(dados, ctx, notas, true)} aceitar={(t) => anotar('resumo', t)} />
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
        <button class="link" onclick={() => anotar('porqueSituacao', undefined)} disabled={notas.porqueSituacao === undefined}>usar a leitura</button>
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
        <p class="dica">Desmarque para tirar do documento. O título e o porquê podem ser reescritos antes de baixar.</p>
        {#each demandasPdf as card (card.codigo)}
          {@const revisao = notas.revisoes?.[card.codigo]}
          <label class="marcavel">
            <input type="checkbox" checked={!revisao?.fora} onchange={() => anotar('revisoes', { ...notas.revisoes, [card.codigo]: { ...revisao, fora: !revisao?.fora } })} />
            <span class="maquina">{card.codigo}</span>
          </label>
          {#if !revisao?.fora}
            <label>Título
              <input value={revisao?.titulo ?? card.titulo ?? ''} oninput={(e) => anotar('revisoes', { ...notas.revisoes, [card.codigo]: { ...revisao, titulo: e.currentTarget.value } })} />
            </label>
            <label>Por quê
              <textarea rows="2" value={revisao?.porque ?? card.porque ?? ''} oninput={(e) => anotar('revisoes', { ...notas.revisoes, [card.codigo]: { ...revisao, porque: e.currentTarget.value } })}></textarea>
            </label>
          {/if}
        {/each}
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
        {#if mexido}<button class="link" onclick={voltarAoModelo}>voltar ao modelo</button>{/if}
      </div>
      <p class="dica">O PDF segue esta ordem. Adicione texto, gráfico ou tabela em qualquer ponto e suba ou desça. Mexer aqui não muda o modelo.</p>
      <ListaDeBlocos listas={dados.listas} fluxos={dados.fluxos} pessoas={dados.pessoas} {pastas} {registrosLista} {blocos} onmudar={mudarBlocos} />
      <button class="link salvar-modelo" onclick={salvarComoModelo}>salvar estes blocos como modelo novo</button>
    </div>

    {#if registrosDoPeriodo.length}
      <div class="bloco destaque-material">
        <div class="titulo-bloco">
          <h2>Diário do painel neste período ({registrosDoPeriodo.length})</h2>
          <button class="link" onclick={puxarDoDiario} disabled={blocos.some((b) => b.tipo === 'anotacao')}>incluir no relatório</button>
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
          <button disabled={!itemNovo.trim()} onclick={() => { adicionarTarefa(itemNovo); itemNovo = ''; }}>Adicionar</button>
          <button disabled={!notas.proximosPassos?.trim()} onclick={enviarProximosPassos} title="Cada linha dos próximos passos vira uma tarefa do checklist">Mandar os próximos passos para o checklist</button>
        </div>
      {:else}
        <p class="dica">Crie o checklist diário deste período para ter um checklist de tarefas, marcar o que foi feito e registrar o dia.</p>
        <button onclick={criarVivo}>Criar checklist diário deste período</button>
      {/if}
    </div>

    <div class="bloco">
      <h2>Enviar por link (interativo)</h2>
      <p class="dica">Quem receber lê no navegador, marca Ciente, Concordo ou Dúvida em cada ponto e comenta. As respostas chegam em <a href="/retornos">Retornos</a>. Sem conta para quem recebe.</p>
      {#if nuvem.estado === 'desligada'}
        <p class="aviso">Precisa da nuvem ligada. Veja Meu perfil.</p>
      {:else if !logada}
        <p class="aviso">Entre na sua conta para publicar. <a href="/entrar">Entrar</a></p>
      {:else}
        <div class="saidas">
          <button class="principal" disabled={publicando} onclick={publicarLink}>{publicando ? 'Publicando...' : codigoLink ? 'Atualizar o link' : 'Publicar link'}</button>
          {#if codigoLink}
            <button onclick={() => copiarSaida('link', linkDe(codigoLink))}>{copiado === 'link' ? 'Link copiado!' : 'Copiar link'}</button>
            <a class="botao" href="/retornos?c={codigoLink}">Ver retornos</a>
          {/if}
        </div>
        {#if codigoLink}<p class="dica">Atualizar troca o conteúdo e mantém o mesmo link e as respostas já recebidas.</p>{/if}
        {#if ignoradas.length}<p class="dica">Só no PDF, fora do link: {ignoradas.join(', ')}.</p>{/if}
        {#if erroLink}<p class="aviso">{erroLink}</p>{/if}
      {/if}
    </div>

    <button class="principal grande" onclick={async () => { try { erro = ''; await baixarPdf(entrada()); } catch (x) { erro = `Não consegui baixar o PDF: ${String(x)}`; } }}>Baixar PDF</button>
    <div class="saidas">
      <button onclick={() => copiarSaida('teams', textoTeams(dados, ctx, notas))}>{copiado === 'teams' ? 'Copiado!' : 'Copiar mensagem do Teams'}</button>
      <button onclick={() => copiarSaida('pacote', textoPacote(dados, ctx, notas))}>{copiado === 'pacote' ? 'Copiado!' : 'Copiar pacote para IA'}</button>
      <button onclick={() => baixarTexto(textoPacote(dados, ctx, notas), `pacote-ia-${dados.prefixo}-${chave}.md`)}>Baixar pacote (.md)</button>
    </div>
  </aside>

  <section class="previa">
    <span class="etiqueta">prévia{gerando ? ' · atualizando...' : ''}</span>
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
    grid-template-columns: 440px 1fr;
    gap: var(--size-5);
    height: calc(100vh - 68px);
  }
  aside
  {
    overflow-y: auto;
    padding-right: 6px;
  }
  h1
  {
    margin: 4px 0 14px;
  }
  .grupo
  {
    display: grid;
    gap: 10px;
  }
  .grupo label, .bloco label:not(.marcavel)
  {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
  .bloco
  {
    background: var(--superficie);
    border: 1px solid var(--borda);
    border-radius: var(--raio);
    padding: 16px;
    margin-top: 14px;
  }
  .bloco h2
  {
    font-size: 1rem;
    margin-bottom: 8px;
  }
  .rotulo
  {
    margin: 12px 0 4px;
    font-size: 0.86rem;
  }
  .outro
  {
    display: block;
    max-width: 180px;
    margin-top: 12px;
  }
  .impacto
  {
    list-style: none;
    margin: 12px 0 0;
    padding: 0;
  }
  .impacto li
  {
    display: flex;
    flex-wrap: wrap;
    gap: 8px 12px;
    align-items: center;
    padding: 8px 0;
    border-top: 1px solid var(--borda);
  }
  .impacto button.causa
  {
    border-color: var(--marca);
    background: var(--marca-suave);
  }
  .total
  {
    margin: 8px 0 0;
    font-size: 0.9rem;
  }
  .titulo-bloco
  {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
  }
  textarea
  {
    width: 100%;
    resize: vertical;
  }
  .bloco label + label
  {
    margin-top: 10px;
  }
  .marcavel
  {
    display: flex;
    gap: 8px;
    align-items: flex-start;
    padding: 6px 8px;
    border-radius: 8px;
    background: none;
    color: var(--texto);
    font-size: 0.86rem;
    cursor: var(--cursor-clique);
  }
  .marcavel:hover
  {
    background: var(--superficie-2);
  }
  .marcavel.atencao
  {
    border-left: 3px solid var(--amarelo);
  }
  .marcavel.positivo
  {
    border-left: 3px solid var(--verde);
  }
  .marcavel.neutro
  {
    border-left: 3px solid var(--borda);
  }
  .marcavel input
  {
    margin-top: 3px;
    accent-color: var(--marca);
  }
  .datas
  {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 10px;
  }
  .salvar-modelo
  {
    margin-top: 10px;
  }
  .grande
  {
    width: 100%;
    margin: 16px 0 8px;
    padding: 12px;
    font-size: 1rem;
  }
  .saidas
  {
    display: grid;
    gap: 8px;
    margin-bottom: 16px;
  }
  .link
  {
    border: none;
    background: none;
    color: var(--marca);
    text-decoration: underline;
    padding: 0;
    font-size: 0.82rem;
  }
  .previa
  {
    display: flex;
    flex-direction: column;
    gap: 8px;
    min-height: 0;
  }
  iframe
  {
    flex: 1;
    width: 100%;
    border: 1px solid var(--borda);
    border-radius: var(--raio);
    background: #fff;
    box-shadow: var(--sombra);
  }
  .aviso a
  {
    color: var(--marca);
  }
  @media (max-width: 1000px)
  {
    main
    {
      grid-template-columns: 1fr;
      height: auto;
    }
    iframe
    {
      height: 80vh;
    }
  }
  .nova-tarefa
  {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin-top: 12px;
  }
  .nova-tarefa input
  {
    flex: 1 1 220px;
  }
</style>
