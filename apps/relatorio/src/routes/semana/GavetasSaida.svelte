<script lang="ts">
  import type { CardSnapshot, CorSemaforo, Snapshot } from '@supervisao/core';
  import type { Dados, NotasRelatorio } from '#lib/armazenamento.ts';
  import { chaveLinkVivo, desativarLinkVivo, publicarOuAtualizarLinkVivo } from '#lib/exportacao/linkVivo.ts';
  import { baixarXlsxSemana } from '#lib/exportacao/xlsxSemana.ts';
  import { normalizarAutorPdf } from '#lib/exportacao/pdfHigiene.ts';
  import { analisarSemanaPorCategoria, fotoAnteriorDoProjeto } from '#lib/governanca/classificacao.ts';
  import { linkDe, nuvemLigada } from '#lib/links.ts';
  import { acharModelo, blocosDoRelatorio, chaveDoRelatorio } from '#lib/modelos.ts';
  import { nuvem } from '#lib/nuvem.svelte.ts';
  import { baixarPdf } from '#lib/pdf.ts';
  import { contextoDoRelatorio, dataCurta, periodoDaSemana } from '#lib/semana.ts';
  import { lerSessao } from '#lib/sessao.ts';
  import { painelExecutivo } from '#lib/textosExecutivo.ts';
  import { Button, Icon, Input, Select, SideDrawer, StatusLozenge } from '#lib/ui/index.ts';
  import { comDonoCadastrado } from './fila.ts';

  let {
    dados,
    semana,
    sexta,
    projeto,
    foto,
    cards,
    gavetaPdf = $bindable(false),
    gavetaLinkVivo = $bindable(false),
    gravarAgora,
  }: {
    dados: Dados;
    semana: string;
    sexta: string;
    projeto: string;
    foto: Snapshot | undefined;
    cards: CardSnapshot[];
    gavetaPdf?: boolean;
    gavetaLinkVivo?: boolean;
    gravarAgora: () => void | Promise<void>;
  } = $props();

  const PARTES_PDF = [
    { id: 'fila', label: 'Resumo da fila e prazos' },
    { id: 'demandas', label: 'Tabela de demandas e riscos' },
    { id: 'capacidade', label: 'Capacidade e carga da equipe' },
    { id: 'graficos', label: 'Gráficos de barras e linhas' },
    { id: 'categorias', label: 'Separação Suporte, Ajustes e Sistema' },
    { id: 'movimentacoes', label: 'Movimentações da semana (inclusões e saídas)' },
  ] as const;
  type ParteFormatador = (typeof PARTES_PDF)[number]['id'];

  const OPCOES_SITUACAO = [
    { id: 'no_prazo', label: 'No prazo' },
    { id: 'atencao', label: 'Atenção' },
    { id: 'em_risco', label: 'Em risco' },
    { id: 'personalizado', label: 'Personalizado' },
  ];
  type SituacaoFormatador = 'no_prazo' | 'atencao' | 'em_risco' | 'personalizado';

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

  let emitindoGestao = $state(false);
  let emitindoExcel = $state(false);
  let publicandoLink = $state(false);
  let desativandoLink = $state(false);
  let erroPdf = $state('');
  let avisoLink = $state('');

  const chaveVivo = $derived(chaveLinkVivo(projeto, semana));
  const linkVivoAtual = $derived(dados.linksVivosSemana?.[chaveVivo]);
  const linkVivoAtivo = $derived(!!linkVivoAtual?.ativo && !!linkVivoAtual?.codigo);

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
    const escolhido = candidatos.find((nome) => /\s+/.test(nome)) ?? candidatos[0] ?? '';
    return normalizarAutorPdf(escolhido);
  }

  function carregarFormulario()
  {
    const notas = dados.relatorios[chaveDoRelatorio(periodoDaSemana(semana))] ?? {};
    const salvoVivo = dados.linksVivosSemana?.[chaveVivo];
    pdfTitulo = salvoVivo?.titulo || notas.capa?.titulo || acharModelo(dados, 'diretoria').titulo;
    pdfElaboradoPor = normalizarAutorPdf(salvoVivo?.elaboradoPor || sugerirElaboradoPor());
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

  $effect(() =>
  {
    if (gavetaPdf || gavetaLinkVivo) carregarFormulario();
  });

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

{#snippet camposSaida(placeholderNota: string, legendaPartes: string)}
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
    <textarea rows="4" bind:value={pdfNota} placeholder={placeholderNota}></textarea>
  </label>
  <label class="texto">
    <span>Destaques / Próximos passos (opcional)</span>
    <textarea rows="4" bind:value={pdfDestaques} placeholder="Um item por linha ou texto curto."></textarea>
  </label>
  <fieldset class="partes">
    <legend>{legendaPartes}</legend>
    {#each PARTES_PDF as parte (parte.id)}
      <label class="marcar">
        <input type="checkbox" bind:checked={pdfPartes[parte.id]} />
        {parte.label}
      </label>
    {/each}
  </fieldset>
{/snippet}

<SideDrawer bind:open={gavetaPdf} title="Formatar PDF da Gestão">
  <div class="formatar">
    {@render camposSaida('Aparece na abertura do PDF.', 'O que incluir no PDF')}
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
      <p class="nota">Link público somente leitura, sem login para quem lê, atualizado ao editar o Diário ou a Semana.</p>
    </div>
    {#if linkVivoAtivo && linkVivoAtual}
      <div class="bloco-vivo">
        <p class="url-link">{linkDe(linkVivoAtual.codigo)}</p>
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
    {@render camposSaida('Aparece na abertura da página pública.', 'O que mostrar no link ao vivo')}
    {#if erroPdf}<p class="erro">{erroPdf}</p>{/if}
    {#if avisoLink}<p class="aviso-link">{avisoLink}</p>{/if}
    <Button variant="primary" loading={publicandoLink} onclick={publicarLinkVivo}>
      <Icon name="copy" />
      {linkVivoAtivo ? 'Atualizar e copiar link' : 'Publicar e copiar link'}
    </Button>
  </div>
</SideDrawer>

<style>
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
  .nota
  {
    margin: 0;
    color: var(--color-muted);
    font-family: var(--font-ui);
    font-size: var(--font-size-sm);
  }
  .url-link
  {
    margin: 0;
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
</style>
