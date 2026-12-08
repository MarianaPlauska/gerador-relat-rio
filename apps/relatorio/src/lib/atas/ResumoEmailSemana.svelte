<script lang="ts">
  import pdfMake from 'pdfmake/build/pdfmake';
  import type { Content } from 'pdfmake/interfaces';
  import { higienizarDocumentoPdf, higienizarTextoPdf } from '#lib/exportacao/pdfHigiene.ts';
  import type { CardSnapshot } from '@supervisao/core';
  import { estaConcluido, segundaDaSemana, somarDias } from '@supervisao/core';
  import { BarChart, Button, Field, Input, LineChart } from '#lib/ui/index.ts';
  import { carregar, salvar, type Dados, type ResumoEmailSemana } from '#lib/armazenamento.ts';
  import { contextoDoRelatorio, hoje, periodoDaSemana } from '#lib/semana.ts';
  import { analisarExcedente } from '#lib/previsao/analiseTempo.ts';
  import { leituraParaPlanejar } from '#lib/visao.ts';
  import { lerContextoBarra } from '#lib/shell/contexto.ts';
  import SeletorDemandas from './SeletorDemandas.svelte';

  let dados = $state<Dados>(carregar());
  let projeto = $state(lerContextoBarra().projeto ?? dados.registros.at(-1)?.pasta ?? dados.prefixo ?? 'DEV');
  let semana = $state(lerContextoBarra().semana ?? segundaDaSemana(hoje()));
  let chave = $derived(`${projeto}|${semana}`);
  const vazio = (): ResumoEmailSemana => ({ objetivo: '', necessidade: '', prerequisitos: [], bloqueios: [], vinculadas: [], previsao: '', incluirFila: true, incluirPrazo: true, incluirCarga: true, incluirExcedente: true, incluirGraficoFila: false, incluirGraficoPrazo: false, atualizadoEm: new Date().toISOString() });
  let resumo = $state<ResumoEmailSemana>(vazio());
  let pronto = $state(false);
  let feedback = $state('');
  let buscaObjetivo = $state('');
  let buscaPrerequisitos = $state('');
  let buscaBloqueios = $state('');
  let buscaVinculada = $state('');
  let temporizador: ReturnType<typeof setTimeout> | undefined;

  $effect(() =>
  {
    const contexto = lerContextoBarra();
    if (contexto.projeto) projeto = contexto.projeto;
    if (contexto.semana) semana = contexto.semana;
    const ouvir = (evento: Event) =>
    {
      const detalhe = (evento as CustomEvent<{ projeto?: string; semana?: string }>).detail;
      if (detalhe.projeto) projeto = detalhe.projeto;
      if (detalhe.semana) semana = detalhe.semana;
    };
    window.addEventListener('orbis-contexto', ouvir);
    return () => window.removeEventListener('orbis-contexto', ouvir);
  });
  $effect(() =>
  {
    resumo = structuredClone(dados.resumosEmailSemana?.[chave] ?? vazio());
    pronto = true;
  });
  $effect(() =>
  {
    if (!pronto) return;
    const copia = $state.snapshot(resumo);
    copia.atualizadoEm = new Date().toISOString();
    dados.resumosEmailSemana ??= {};
    dados.resumosEmailSemana[chave] = copia;
    salvar($state.snapshot(dados));
  });
  $effect(() =>
  {
    const mensagem = feedback;
    if (!mensagem) return;
    clearTimeout(temporizador);
    temporizador = setTimeout(() => feedback = '', 2600);
  });

  const periodo = $derived(periodoDaSemana(semana));
  const leitura = $derived(contextoDoRelatorio(dados, periodo, projeto));
  const foto = $derived(leituraParaPlanejar(dados, semana, somarDias(semana, 4), projeto).foto);
  const cards = $derived(foto?.cards ?? []);
  const governanca = $derived(dados.governancaSemanal?.[semana] ?? {});
  const excedenteSemana = $derived(analisarExcedente(cards.filter((card) => !estaConcluido(card)), governanca.extrato, dados.pessoas));
  const metricas = $derived.by(() =>
  {
    const totais = leitura.atual.foto?.totais ?? {};
    const pessoas = leitura.atual.plano?.pessoas ?? [];
    const horas = pessoas.flatMap((p) => p.itens).reduce((soma, item) => soma + (item.horasEstimadas ?? 0), 0);
    const capacidade = dados.pessoas.filter((p) => !p.removidaDaOrganizacao).reduce((soma, p) => soma + p.capacidadeHorasSemana, 0);
    return { fila: totais.emAbertoAgora ?? totais.itensCronograma ?? cards.length, prazo: totais.dentroDoPrazoPct, carga: horas, excedente: excedenteSemana.totalHoras, capacidade };
  });
  const vinculadas = (lista: { codigo: string; nota?: string }[]) => lista.map((x) => cards.find((card) => card.codigo === x.codigo)).filter((card): card is CardSnapshot => !!card);
  const anteriores = $derived(dados.fotos.filter((f) => (f.pasta ?? dados.prefixo ?? 'DEV').toUpperCase() === projeto.toUpperCase() && f.data <= somarDias(semana, 4)).sort((a, b) => a.data.localeCompare(b.data)).slice(-6));
  const categorias = $derived(anteriores.map((f) => f.data.slice(5).replace('-', '/')));
  const seriesFila = $derived([{ id: 'fila', label: 'Demandas abertas', values: anteriores.map((f) => f.totais.emAbertoAgora ?? f.totais.itensCronograma ?? f.cards.length), tone: 'accent' as const }]);
  const seriesPrazo = $derived([{ id: 'prazo', label: 'No prazo', values: anteriores.map((f) => f.totais.dentroDoPrazoPct ?? 0), tone: 'ink' as const }]);

  const formatarDias = (card: CardSnapshot) =>
  {
    if (!card.abertura) return 'abertura sem data';
    const dias = Math.max(0, Math.floor((Date.parse(`${hoje()}T12:00:00`) - Date.parse(`${card.abertura}T12:00:00`)) / 86400000));
    return `${card.abertura} · ${dias} ${dias === 1 ? 'dia' : 'dias'} em aberto`;
  };
  const diasEmAberto = (card: CardSnapshot) => card.abertura ? Math.max(0, Math.floor((Date.parse(`${hoje()}T12:00:00`) - Date.parse(`${card.abertura}T12:00:00`)) / 86400000)) : undefined;
  const matchPorTexto = (texto: string) =>
  {
    const normalizar = (valor: string) => valor.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt-BR');
    const alvo = normalizar(texto);
    if (!alvo.trim()) return [] as CardSnapshot[];
    const codigo = alvo.match(/[a-z]{2,}-\d{2,}/)?.[0];
    return cards.filter((card) => codigo
      ? card.codigo.trim().toLocaleLowerCase('pt-BR') === codigo
      : (card.titulo ?? card.assunto ?? '').split(/\s+/).some((palavra) => palavra.length >= 3 && (alvo.includes(normalizar(palavra)) || normalizar(palavra).includes(alvo))))
      .slice(0, 3);
  };
  const sugestoes = (texto: string, campo: 'prerequisitos' | 'bloqueios' | 'vinculadas') =>
  {
    const vinculados = new Set(resumo[campo].map((item) => item.codigo.trim().toUpperCase()));
    return matchPorTexto(texto).filter((card) => !vinculados.has(card.codigo.trim().toUpperCase()));
  };
  function vincularAuto(campo: 'prerequisitos' | 'bloqueios' | 'vinculadas', card: CardSnapshot)
  {
    const atual = resumo[campo];
    if (atual.some((item) => item.codigo.trim().toUpperCase() === card.codigo.trim().toUpperCase())) return;
    resumo[campo] = [...atual, { codigo: card.codigo }];
  }
  function puxarDaSemana()
  {
    const abertas = cards.filter((card) => !estaConcluido(card));
    const codigosExcedentes = new Set(excedenteSemana.codigosExcedente.map((codigo) => codigo.trim().toUpperCase()));
    const bloqueados = abertas.filter((card) =>
    {
      const prazo = card.vencimento ?? card.previsao;
      return card.ritmoPainel === 'atrasado'
        || (!!prazo && prazo.slice(0, 10) < hoje())
        || card.comQuem === 'com_o_cliente'
        || card.comQuem === 'com_times_internos'
        || !!card.motivosRisco?.some((motivo) => /depend|bloque/i.test(motivo))
        || codigosExcedentes.has(card.codigo.trim().toUpperCase());
    });
    resumo.bloqueios = bloqueados.map((card) => ({ codigo: card.codigo }));
    resumo.bloqueiosTexto = bloqueados.map((card) =>
    {
      const causas = [
        card.ritmoPainel === 'atrasado' || (!!(card.vencimento ?? card.previsao) && (card.vencimento ?? card.previsao)!.slice(0, 10) < hoje()) ? 'prazo em atraso' : '',
        card.comQuem === 'com_o_cliente' ? 'dependência do cliente' : card.comQuem === 'com_times_internos' ? 'dependência interna' : '',
        card.motivosRisco?.find((motivo) => /depend|bloque/i.test(motivo)) ?? '',
        codigosExcedentes.has(card.codigo.trim().toUpperCase()) ? 'excedente da semana' : '',
      ].filter(Boolean);
      return `${card.codigo}: ${card.titulo ?? 'Sem título'} · ${card.responsavelEtapaAtual ?? card.responsaveis[0] ?? 'Sem responsável'} · ${diasEmAberto(card) ?? '-'} dias em aberto · ${causas.join(', ')}`;
    }).join('\n');
    resumo.resultadoSemana = [`Fila: ${metricas.fila}`, `Entregas no prazo: ${metricas.prazo === undefined ? 'sem leitura' : `${metricas.prazo}%`}`, `Carga da equipe: ${metricas.carga}h / ${metricas.capacidade}h`, `Excedente: ${metricas.excedente}h`].join('\n');
    resumo.incluirGraficoFila = anteriores.length > 0;
    resumo.incluirGraficoPrazo = anteriores.length > 0;
    feedback = `${bloqueados.length} cartões de prazo, dependência ou excedente adicionados ao resumo.`;
  }
  const escapar = (texto: string) => texto.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[c]!);
  const svgGrafico = (titulo: string, valores: number[], linhas: boolean) =>
  {
    const max = Math.max(1, ...valores);
    const pts = valores.map((valor, i) => `${80 + i * (920 / Math.max(1, valores.length - 1))},${150 - valor / max * 105}`);
    const desenhado = linhas
      ? `<polyline points="${pts.join(' ')}" fill="none" stroke="#315b68" stroke-width="4"/>${pts.map((p) => { const [x, y] = p.split(','); return `<circle cx="${x}" cy="${y}" r="5" fill="#315b68"/>`; }).join('')}`
      : valores.map((valor, i) => `<rect x="${90 + i * (900 / Math.max(1, valores.length))}" y="${150 - valor / max * 105}" width="${Math.min(56, 700 / Math.max(1, valores.length))}" height="${valueHeight(valor, max)}" fill="#315b68"/>`).join('');
    return `<svg xmlns="http://www.w3.org/2000/svg" width="1100" height="220" viewBox="0 0 1100 220"><text x="24" y="28" font-family="Arial,sans-serif" font-size="19" fill="#202a32">${escapar(titulo)}</text><line x1="70" y1="152" x2="1040" y2="152" stroke="#c4ccd0"/>${desenhado}${valores.map((v, i) => `<text x="${80 + i * (920 / Math.max(1, valores.length - 1))}" y="184" text-anchor="middle" font-family="Arial,sans-serif" font-size="13" fill="#59666f">${escapar(categorias[i] ?? '')}</text>`).join('')}</svg>`;
  };
  const valueHeight = (valor: number, max: number) => Math.max(1, valor / max * 105);
  const textoLimpo = () =>
  {
    const blocos = (titulo: string, lista: { codigo: string; nota?: string }[]) =>
    {
      const encontrados = vinculadas(lista);
      return encontrados.length ? `${titulo}\n${encontrados.map((c) => `• ${c.codigo}: ${higienizarTextoPdf(c.titulo ?? 'Sem título')} | ${c.responsavelEtapaAtual ?? c.responsaveis[0] ?? 'Sem responsável'} | ${formatarDias(c)}${lista.find((x) => x.codigo === c.codigo)?.nota ? `\n  ${higienizarTextoPdf(lista.find((x) => x.codigo === c.codigo)?.nota ?? '')}` : ''}`).join('\n')}` : '';
    };
    const m = [resumo.incluirFila && `Fila: ${metricas.fila}`, resumo.incluirPrazo && `Entregas no prazo: ${metricas.prazo === undefined ? 'sem leitura' : `${metricas.prazo}%`}`, resumo.incluirCarga && `Carga planejada: ${metricas.carga}h / ${metricas.capacidade}h`, resumo.incluirExcedente && `Excedente: ${metricas.excedente}h`].filter(Boolean);
    return [`${projeto} · Semana de ${semana}`, resumo.objetivo, resumo.necessidade && `Necessidade / por quê?\n${resumo.necessidade}`, resumo.prerequisitosTexto && `O que precisa ser feito antes\n${resumo.prerequisitosTexto}`, blocos('Pré-requisitos vinculados', resumo.prerequisitos), blocos('Bloqueios', resumo.bloqueios), resumo.bloqueiosTexto, blocos('Tarefas vinculadas à meta', resumo.vinculadas), resumo.previsao && `Semana seguinte e ganhos\n${resumo.previsao}`, resumo.resultadoSemana, m.length && `Métricas da semana\n${m.join('\n')}`].filter(Boolean).join('\n\n');
  };
  async function copiarResumo()
  {
    await navigator.clipboard.writeText(textoLimpo());
    feedback = 'Resumo copiado.';
  }
  async function baixarPdf()
  {
    const texto = textoLimpo();
    const blocos: Content[] = [{ text: resumo.objetivo || 'Resumo da semana', style: 'titulo' }, { text: `${projeto} · Semana de ${semana}`, style: 'subtitulo' }, { text: texto, style: 'corpo' }];
    if (resumo.incluirGraficoFila && anteriores.length) blocos.push({ svg: svgGrafico('Fila por leitura', seriesFila[0]!.values, false), width: 500 });
    if (resumo.incluirGraficoPrazo && anteriores.length) blocos.push({ svg: svgGrafico('Entregas no prazo', seriesPrazo[0]!.values, true), width: 500 });
    pdfMake.createPdf(higienizarDocumentoPdf({ content: blocos, styles: { titulo: { fontSize: 18, bold: true, color: '#202a32', margin: [0, 0, 0, 8] }, subtitulo: { fontSize: 10, color: '#59666f', margin: [0, 0, 0, 16] }, corpo: { fontSize: 10, lineHeight: 1.4 } }, defaultStyle: { font: 'Roboto' }, pageMargins: [42, 48, 42, 48] })).download(`resumo-${projeto}-${semana}.pdf`);
  }
  function baixarPng()
  {
    const largura = 1200;
    const linhas = textoLimpo().split('\n');
    const graficos = [resumo.incluirGraficoFila && anteriores.length ? svgGrafico('Fila por leitura', seriesFila[0]!.values, false) : '', resumo.incluirGraficoPrazo && anteriores.length ? svgGrafico('Entregas no prazo', seriesPrazo[0]!.values, true) : ''].filter(Boolean);
    const metricasTexto = [resumo.incluirFila && `Fila: ${metricas.fila}`, resumo.incluirPrazo && `No prazo: ${metricas.prazo === undefined ? 'sem leitura' : `${metricas.prazo}%`}`, resumo.incluirCarga && `Carga: ${metricas.carga}h / ${metricas.capacidade}h`, resumo.incluirExcedente && `Excedente: ${metricas.excedente}h`].filter(Boolean).join(' · ');
    const altura = Math.max(400, 150 + linhas.length * 32 + graficos.length * 190);
    const yMetricas = 120 + linhas.length * 32;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${largura}" height="${altura}" viewBox="0 0 ${largura} ${altura}"><rect width="100%" height="100%" fill="#fff"/><text x="52" y="64" font-family="Arial,sans-serif" font-size="30" fill="#202a32" font-weight="700">${escapar(resumo.objetivo || 'Resumo da semana')}</text>${linhas.map((linha, i) => `<text x="52" y="${120 + i * 32}" font-family="Arial,sans-serif" font-size="21" fill="#303c45">${escapar(linha)}</text>`).join('')}<text x="52" y="${yMetricas}" font-family="Arial,sans-serif" font-size="20" font-weight="700" fill="#202a32">${escapar(metricasTexto)}</text>${graficos.map((g, i) => g.replace('<svg xmlns="http://www.w3.org/2000/svg" width="1100" height="220" viewBox="0 0 1100 220">', `<svg x="40" y="${yMetricas + 24 + i * 190}" xmlns="http://www.w3.org/2000/svg" width="1100" height="190" viewBox="0 0 1100 220">`)).join('')}</svg>`;
    const imagem = new Image();
    imagem.onload = () =>
    {
      const escala = 2;
      const canvas = document.createElement('canvas');
      canvas.width = largura * escala; canvas.height = altura * escala;
      const contexto = canvas.getContext('2d');
      if (!contexto) return;
      contexto.scale(escala, escala); contexto.drawImage(imagem, 0, 0);
      const link = document.createElement('a'); link.href = canvas.toDataURL('image/png'); link.download = `resumo-${projeto}-${semana}.png`; link.click();
    };
    imagem.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  }
</script>

<main class="resumo-semana">
  <header class="topo"><div><a href="/atas">Atas e combinados</a><h1>Resumo / E-mail da semana</h1><p>{projeto} · {semana} a {somarDias(semana, 4)}</p></div><div class="acoes"><Button onclick={puxarDaSemana}>Puxar da semana</Button><Button onclick={copiarResumo}>Copiar para E-mail / Teams</Button><Button onclick={baixarPdf}>Baixar PDF</Button><Button onclick={baixarPng}>Baixar Imagem (PNG)</Button></div></header>
  {#if feedback}<p class="feedback" role="status">{feedback}</p>{/if}
  <div class="colunas">
    <section class="edicao" aria-label="Edição do resumo">
      <div class="campo-auto"><Input label="Objetivo maior e meta até sexta-feira" bind:value={resumo.objetivo} aodigitar={(valor) => buscaObjetivo = valor} placeholder="Ex.: Processo de Staging" />{#if sugestoes(buscaObjetivo, 'vinculadas').length}<div class="sugestoes">{#each sugestoes(buscaObjetivo, 'vinculadas') as card (card.codigo)}<Button size="compact" onclick={() => vincularAuto('vinculadas', card)}>{card.codigo} · {card.responsavelEtapaAtual ?? card.responsaveis[0] ?? 'Sem responsável'} · {formatarDias(card)}</Button>{/each}</div>{/if}</div>
      <Field label="Necessidade / Por quê?"><textarea rows="3" bind:value={resumo.necessidade} placeholder="Qual contexto ou necessidade esta meta atende?"></textarea></Field>
      <fieldset><legend>O que precisa ser feito antes · Pré-requisitos</legend><Field label="Escreva o que precisa estar pronto"><textarea rows="2" bind:value={resumo.prerequisitosTexto} oninput={(event) => buscaPrerequisitos = event.currentTarget.value} placeholder="Um código ou parte do nome sugere o vínculo automaticamente"></textarea></Field>{#if sugestoes(buscaPrerequisitos, 'prerequisitos').length}<div class="sugestoes">{#each sugestoes(buscaPrerequisitos, 'prerequisitos') as card (card.codigo)}<Button size="compact" onclick={() => vincularAuto('prerequisitos', card)}>{card.codigo} · {card.responsavelEtapaAtual ?? card.responsaveis[0] ?? 'Sem responsável'} · {formatarDias(card)}</Button>{/each}</div>{/if}<SeletorDemandas rotulo="Adicionar demanda" cards={cards} selecionadas={resumo.prerequisitos.map((x) => x.codigo)} onSelecionadas={(codigos) => resumo.prerequisitos = codigos.map((codigo) => ({ codigo, nota: resumo.prerequisitos.find((x) => x.codigo === codigo)?.nota }))} /><div class="notas">{#each resumo.prerequisitos as item (item.codigo)}<Input label="Nota · {item.codigo}" bind:value={item.nota} placeholder="Nota opcional" />{/each}</div></fieldset>
      <fieldset><legend>O que trava · Bloqueios</legend><Field label="Detalhes dos bloqueios"><textarea rows="2" bind:value={resumo.bloqueiosTexto} oninput={(event) => buscaBloqueios = event.currentTarget.value} placeholder="Dependências, decisões ou impedimentos"></textarea></Field>{#if sugestoes(buscaBloqueios, 'bloqueios').length}<div class="sugestoes">{#each sugestoes(buscaBloqueios, 'bloqueios') as card (card.codigo)}<Button size="compact" onclick={() => vincularAuto('bloqueios', card)}>{card.codigo} · {card.responsavelEtapaAtual ?? card.responsaveis[0] ?? 'Sem responsável'} · {formatarDias(card)}</Button>{/each}</div>{/if}<SeletorDemandas rotulo="Adicionar demanda" cards={cards} selecionadas={resumo.bloqueios.map((x) => x.codigo)} onSelecionadas={(codigos) => resumo.bloqueios = codigos.map((codigo) => ({ codigo, nota: resumo.bloqueios.find((x) => x.codigo === codigo)?.nota }))} /></fieldset>
      <fieldset><legend>Tarefas vinculadas a essa meta</legend><Input label="Digite código ou parte do título" bind:value={buscaVinculada} placeholder="DEV-042 ou Staging" />{#if sugestoes(buscaVinculada, 'vinculadas').length}<div class="sugestoes">{#each sugestoes(buscaVinculada, 'vinculadas') as card (card.codigo)}<Button size="compact" onclick={() => { vincularAuto('vinculadas', card); buscaVinculada = ''; }}>{card.codigo} · {card.responsavelEtapaAtual ?? card.responsaveis[0] ?? 'Sem responsável'} · {formatarDias(card)}</Button>{/each}</div>{/if}<SeletorDemandas rotulo="Buscar na leitura" cards={cards} selecionadas={resumo.vinculadas.map((x) => x.codigo)} onSelecionadas={(codigos) => resumo.vinculadas = codigos.map((codigo) => ({ codigo }))} /></fieldset>
      <Field label="Previsão para a semana seguinte e ganhos"><textarea rows="3" bind:value={resumo.previsao} placeholder="Próximas entregas e resultados esperados"></textarea></Field>
      <fieldset><legend>Métricas e resultado da semana</legend><p>Dados da semana ativa, calculados a partir da leitura e do plano do projeto.</p><Field label="Resumo numérico"><textarea rows="3" bind:value={resumo.resultadoSemana} placeholder="Use Puxar da semana para preencher métricas e riscos"></textarea></Field><div class="checks"><label><input type="checkbox" bind:checked={resumo.incluirFila} /> Fila</label><label><input type="checkbox" bind:checked={resumo.incluirPrazo} /> Entregas no prazo</label><label><input type="checkbox" bind:checked={resumo.incluirCarga} /> Carga da equipe</label><label><input type="checkbox" bind:checked={resumo.incluirExcedente} /> Excedente</label><label><input type="checkbox" bind:checked={resumo.incluirGraficoFila} /> Gráfico da fila</label><label><input type="checkbox" bind:checked={resumo.incluirGraficoPrazo} /> Gráfico de prazo</label></div></fieldset>
    </section>
    <aside class="previa" aria-label="Prévia viva"><div class="cabecalho-previa"><h2>Prévia do envio</h2><span>{projeto} · {semana}</span></div><article class="folha"><h3>{resumo.objetivo || 'Objetivo da semana'}</h3><p class="subtitulo">{projeto} · semana de {semana}</p>{#if resumo.necessidade}<h4>Necessidade</h4><p>{resumo.necessidade}</p>{/if}
      {#each [{ titulo: 'Pré-requisitos', lista: resumo.prerequisitos }, { titulo: 'Bloqueios', lista: resumo.bloqueios }, { titulo: 'Tarefas da meta', lista: resumo.vinculadas }] as grupo (grupo.titulo)}
        {#if grupo.lista.length}<h4>{grupo.titulo}</h4><ul>{#each vinculadas(grupo.lista) as card (card.codigo)}<li><b>{card.codigo}</b> · {card.titulo ?? 'Sem título'}<small>{card.responsavelEtapaAtual ?? card.responsaveis[0] ?? 'Sem responsável'} · {formatarDias(card)}{grupo.lista.find((x) => x.codigo === card.codigo)?.nota ? ` · ${grupo.lista.find((x) => x.codigo === card.codigo)?.nota}` : ''}</small></li>{/each}</ul>{/if}
      {/each}
      {#if resumo.bloqueiosTexto}<p>{resumo.bloqueiosTexto}</p>{/if}{#if resumo.previsao}<h4>Semana seguinte e ganhos</h4><p>{resumo.previsao}</p>{/if}
      {#if resumo.resultadoSemana}<h4>Resultado da semana</h4><p>{resumo.resultadoSemana}</p>{/if}<div class="metricas">{#if resumo.incluirFila}<div><small>Fila</small><strong>{metricas.fila}</strong></div>{/if}{#if resumo.incluirPrazo}<div><small>No prazo</small><strong>{metricas.prazo === undefined ? '-' : `${metricas.prazo}%`}</strong></div>{/if}{#if resumo.incluirCarga}<div><small>Carga</small><strong>{metricas.carga}h / {metricas.capacidade}h</strong></div>{/if}{#if resumo.incluirExcedente}<div><small>Excedente</small><strong>{metricas.excedente}h</strong></div>{/if}</div>
      {#if resumo.incluirGraficoFila}<BarChart label="Fila por leitura" categories={categorias} series={seriesFila} />{/if}{#if resumo.incluirGraficoPrazo}<LineChart label="Entregas no prazo" categories={categorias} series={seriesPrazo} unit="%" />{/if}
    </article></aside>
  </div>
</main>

<style>
  @layer primitives {
    .resumo-semana { display: grid; gap: var(--space-16); color: var(--color-ink); }
    .topo { display: flex; justify-content: space-between; align-items: end; gap: var(--space-16); border-bottom: 1px solid var(--color-line); padding-bottom: var(--space-16); }
    .topo h1 { margin: var(--space-4) 0; font-family: var(--font-display); font-size: var(--font-size-xl); font-weight: 500; }
    .topo p, .topo a { margin: 0; color: var(--color-muted); font-size: var(--font-size-sm); }
    .acoes { display: flex; gap: var(--space-8); flex-wrap: wrap; }
    .colunas { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); align-items: start; gap: var(--space-16); }
    .campo-auto { display: grid; gap: var(--space-8); }
    .sugestoes { display: flex; flex-wrap: wrap; gap: var(--space-4); }
    .edicao { display: grid; gap: var(--space-16); min-width: 0; }
    .edicao fieldset { display: grid; gap: var(--space-8); min-width: 0; margin: 0; padding: var(--space-12); border: 1px solid var(--color-line); }
    legend { padding: 0 var(--space-4); color: var(--color-ink); font-size: var(--font-size-sm); font-weight: 600; }
    .edicao textarea { width: 100%; box-sizing: border-box; padding: var(--space-8) var(--space-12); border: 1px solid var(--color-line-strong); border-radius: var(--radius-control); background: var(--color-field); color: var(--color-ink); font: inherit; resize: vertical; }
    .edicao textarea:hover { border-color: var(--color-ink); }
    .edicao textarea:focus-visible { outline: 2px solid var(--color-accent); outline-offset: 2px; }
    .checks, .notas { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--space-8); }
    .checks label { display: flex; align-items: center; gap: var(--space-8); color: var(--color-ink); font-size: var(--font-size-sm); }
    .edicao fieldset p { margin: 0; color: var(--color-muted); font-size: var(--font-size-sm); }
    .previa { position: sticky; top: var(--space-16); display: grid; gap: var(--space-8); padding: var(--space-12); border: 1px solid var(--color-line-strong); background: var(--color-canvas); }
    .cabecalho-previa { display: flex; justify-content: space-between; align-items: baseline; gap: var(--space-8); }
    .cabecalho-previa h2 { margin: 0; font-size: var(--font-size-md); }
    .cabecalho-previa span, .subtitulo { color: var(--color-muted); font-size: var(--font-size-xs); }
    .folha { display: grid; gap: var(--space-8); padding: var(--space-16); border: 1px solid var(--color-line); background: var(--color-surface); }
    .folha h3, .folha h4, .folha p { margin: 0; }
    .folha h3 { font-family: var(--font-display); font-size: var(--font-size-lg); font-weight: 500; }
    .folha h4 { margin-top: var(--space-8); font-size: var(--font-size-sm); }
    .folha p, .folha li { white-space: pre-wrap; font-size: var(--font-size-sm); line-height: 1.5; }
    .folha ul { display: grid; gap: var(--space-8); margin: 0; padding-left: var(--space-16); }
    .folha li small { display: block; color: var(--color-muted); font-size: var(--font-size-xs); }
    .metricas { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); border: 1px solid var(--color-line); }
    .metricas div { display: grid; gap: var(--space-4); padding: var(--space-8); border: 1px solid var(--color-line); }
    .metricas small { color: var(--color-muted); font-size: var(--font-size-xs); }
    .metricas strong { font-family: var(--font-mono); font-size: var(--font-size-md); font-weight: 500; }
    .feedback { margin: 0; color: var(--color-success); }
    @media (width <= 900px) { .topo { align-items: start; flex-direction: column; } .colunas { grid-template-columns: 1fr; } .previa { position: static; } }
    @media (width <= 540px) { .checks, .notas { grid-template-columns: 1fr; } }
  }
</style>
