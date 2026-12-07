<script lang="ts">
  import { codigoValido, type Publicacao } from '@supervisao/core';
  import { page } from '$app/state';
  import { ouvirPublicacao } from '#lib/links.ts';
  import { ehEspelhoSemana, type EspelhoSemanaPublico } from '#lib/semana/linkVivo.ts';
  import { baixarPdfEspelho } from '#lib/semana/pdfEspelho.ts';
  import
  {
    BarChart, Button, DataTable, EmptyState, Icon, IconButton, LineChart, MetricBar, MetricCard, SegmentedControl, StatusLozenge,
  } from '#lib/ui/index.ts';

  const codigo = $derived(page.url.searchParams.get('c') ?? page.url.searchParams.get('id'));

  let estado = $state<'carregando' | 'ok' | 'indisponivel' | 'erro'>('carregando');
  let publicacao = $state<Publicacao>();
  let escuro = $state(false);
  let baixandoPdf = $state(false);
  let erroPdf = $state('');

  // modo claro padrão no link público, com alternância discreta de tema
  $effect(() =>
  {
    if (typeof document === 'undefined') return;
    document.documentElement.dataset.tema = 'claro';
    escuro = false;
  });

  function alternarTema()
  {
    escuro = !escuro;
    if (escuro) delete document.documentElement.dataset.tema;
    else document.documentElement.dataset.tema = 'claro';
  }

  $effect(() =>
  {
    const id = codigo;
    if (!codigoValido(id))
    {
      estado = 'indisponivel';
      return;
    }
    estado = 'carregando';
    let cancelar: (() => void) | undefined;
    let desmontado = false;
    ouvirPublicacao(
      id,
      (p) =>
      {
        if (desmontado) return;
        publicacao = p;
        estado = p?.ativo ? 'ok' : 'indisponivel';
      },
      (e) =>
      {
        if (desmontado) return;
        estado = String((e as { code?: string }).code).includes('permission') ? 'indisponivel' : 'erro';
      },
    )
      .then((unsub) =>
      {
        if (desmontado) unsub();
        else cancelar = unsub;
      })
      .catch((e) =>
      {
        if (desmontado) return;
        estado = String((e as { code?: string }).code).includes('permission') ? 'indisponivel' : 'erro';
      });
    return () =>
    {
      desmontado = true;
      cancelar?.();
    };
  });

  const espelho = $derived<EspelhoSemanaPublico | undefined>(
    publicacao && ehEspelhoSemana(publicacao.conteudo) ? publicacao.conteudo : undefined,
  );

  let filtroPessoa = $state('todos');
  let filtroCategoria = $state('todas');

  const opcoesPessoa = $derived.by(() =>
  {
    if (!espelho) return [{ id: 'todos', label: 'Todos' }];
    const nomes = [...new Set(espelho.analise.demandas.map((d) => d.responsavel))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
    return [
      { id: 'todos', label: 'Todos' },
      ...nomes.map((nome) => ({ id: nome, label: nome.split(' ')[0] ?? nome })),
    ];
  });

  const opcoesCategoria = $derived.by(() =>
  {
    const tot = espelho?.analise.totais;
    return [
      { id: 'todas', label: `Todas (${tot?.totalDemandas ?? 0})` },
      { id: 'suporte', label: `Suporte (${tot?.qtdSuporte ?? 0})` },
      { id: 'ajustes', label: `Ajustes (${tot?.qtdAjustes ?? 0})` },
      { id: 'sistema', label: `Sistema (${tot?.qtdSistema ?? 0})` },
    ];
  });

  const demandasFiltradas = $derived.by(() =>
  {
    if (!espelho) return [];
    return espelho.analise.demandas.filter((d) =>
      (filtroPessoa === 'todos' || d.responsavel === filtroPessoa)
      && (filtroCategoria === 'todas' || d.categoria === filtroCategoria));
  });

  const horas = (n: number) => n.toLocaleString('pt-BR', { maximumFractionDigits: 1 });
  const hora = (iso?: string) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)} ${iso.slice(11, 16)}` : '—');
  const num = (v?: number, sinal = false) => (v === undefined ? '—' : sinal && v > 0 ? `+${v}` : String(v));

  const colunasDemandas = [
    { id: 'codigo', label: 'Card', kind: 'code' as const },
    { id: 'demanda', label: 'Demanda', kind: 'text' as const },
    { id: 'categoria', label: 'Tipo', kind: 'text' as const },
    { id: 'pessoa', label: 'Quem', kind: 'text' as const },
    { id: 'prioridade', label: 'Prioridade', kind: 'text' as const },
    { id: 'horas', label: 'Horas', kind: 'metric' as const },
    { id: 'prazo', label: 'Prazo', kind: 'date' as const },
  ];

  const linhasDemandas = $derived(demandasFiltradas.map((d) => ({
    id: d.codigo,
    cells: {
      codigo: d.codigo,
      demanda: d.titulo,
      categoria: d.categoriaLabel,
      pessoa: d.responsavel,
      prioridade: d.prioridade,
      horas: d.horas ? `${horas(d.horas)}h` : '—',
      prazo: d.prazo,
    },
  })));

  const colunasCategorias = [
    { id: 'pessoa', label: 'Pessoa', kind: 'text' as const },
    { id: 'capacidade', label: 'Capacidade', kind: 'metric' as const },
    { id: 'suporte', label: 'Suporte', kind: 'metric' as const },
    { id: 'ajustes', label: 'Ajustes', kind: 'metric' as const },
    { id: 'sistema', label: 'Sistema', kind: 'metric' as const },
    { id: 'restante', label: 'Tempo hábil', kind: 'metric' as const },
  ];

  const linhasCategorias = $derived.by(() =>
  {
    if (!espelho) return [];
    const tot = espelho.analise.totais;
    return [
      ...espelho.analise.pessoas.map((p) => ({
        id: p.pessoaId,
        deviation: p.tempoHabilRestante < 0,
        cells: {
          pessoa: p.nome,
          capacidade: `${horas(p.capacidade)}h`,
          suporte: `${horas(p.horasSuporte)}h (${p.qtdSuporte})`,
          ajustes: `${horas(p.horasAjustes)}h (${p.qtdAjustes})`,
          sistema: `${horas(p.horasSistema)}h (${p.qtdSistema})`,
          restante: `${horas(p.tempoHabilRestante)}h`,
        },
      })),
      {
        id: '__total__',
        selected: true,
        deviation: tot.tempoHabilRestante < 0,
        cells: {
          pessoa: 'Total da equipe',
          capacidade: `${horas(tot.capacidade)}h`,
          suporte: `${horas(tot.horasSuporte)}h (${tot.qtdSuporte})`,
          ajustes: `${horas(tot.horasAjustes)}h (${tot.qtdAjustes})`,
          sistema: `${horas(tot.horasSistema)}h (${tot.qtdSistema})`,
          restante: `${horas(tot.tempoHabilRestante)}h`,
        },
      },
    ];
  });

  const colunasCompromissos = [
    { id: 'codigo', label: 'Card', kind: 'code' as const },
    { id: 'demanda', label: 'Demanda', kind: 'text' as const },
    { id: 'prazo', label: 'Prazo', kind: 'date' as const },
    { id: 'dependencia', label: 'Dependência', kind: 'text' as const },
    { id: 'causa', label: 'Causa', kind: 'text' as const },
    { id: 'atraso', label: 'Atraso', kind: 'metric' as const },
  ];

  const linhasCompromissos = $derived((espelho?.compromissos ?? []).map((c) => ({
    id: c.codigo,
    deviation: c.atraso !== '—',
    cells: {
      codigo: c.codigo,
      demanda: c.titulo,
      prazo: c.prazo,
      dependencia: c.dependencia,
      causa: c.causa,
      atraso: c.atraso,
    },
  })));

  const colunasMovimentacoes = [
    { id: 'tipo', label: 'Movimentação', kind: 'text' as const },
    { id: 'codigo', label: 'Card', kind: 'code' as const },
    { id: 'demanda', label: 'Demanda', kind: 'text' as const },
    { id: 'categoria', label: 'Tipo', kind: 'text' as const },
    { id: 'pessoa', label: 'Responsável', kind: 'text' as const },
    { id: 'detalhe', label: 'Detalhe', kind: 'text' as const },
  ];

  const linhasMovimentacoes = $derived((espelho?.analise.movimentacoes ?? []).map((m) => ({
    id: `${m.tipo}-${m.codigo}`,
    cells: {
      tipo: m.tipoLabel,
      codigo: m.codigo,
      demanda: m.titulo,
      categoria: m.categoriaLabel,
      pessoa: m.responsavel,
      detalhe: m.detalhe,
    },
  })));

  const colunasFila = [
    { id: 'semana', label: 'Semana', kind: 'date' as const },
    { id: 'entradas', label: 'Entradas', kind: 'metric' as const },
    { id: 'saidas', label: 'Saídas', kind: 'metric' as const },
    { id: 'saldo', label: 'Saldo', kind: 'metric' as const },
    { id: 'backlog', label: 'Backlog', kind: 'metric' as const },
  ];

  const linhasFila = $derived((espelho?.historicoFila ?? []).map((l) => ({
    id: l.semana,
    deviation: l.desvio,
    cells: {
      semana: l.semana,
      entradas: l.entradas,
      saidas: l.saidas,
      saldo: l.saldo,
      backlog: l.backlog,
    },
  })));

  async function baixarPdf()
  {
    if (!espelho) return;
    baixandoPdf = true;
    erroPdf = '';
    try
    {
      await baixarPdfEspelho(espelho);
    }
    catch (falha)
    {
      erroPdf = `Não consegui gerar o PDF: ${String(falha)}`;
    }
    finally
    {
      baixandoPdf = false;
    }
  }
</script>

<svelte:head>
  <title>{espelho?.titulo ?? publicacao?.conteudo.titulo ?? 'Relatório'}</title>
  <meta name="robots" content="noindex" />
</svelte:head>

<div class="pagina-publica">
  <header class="barra-topo">
    <div class="contexto-topo">
      {#if espelho}
        <span class="eyebrow">Projeto {espelho.projeto}</span>
        <span class="separador">·</span>
        <span class="atualizacao">Atualizado ao vivo em {hora(espelho.atualizadoEm)}</span>
      {:else}
        <span class="eyebrow">Relatório compartilhado</span>
      {/if}
    </div>
    <div class="controles-topo">
      {#if espelho}
        <Button variant="secondary" size="compact" loading={baixandoPdf} onclick={baixarPdf}>
          <Icon name="pdf" />
          Baixar PDF
        </Button>
      {/if}
      <IconButton label={escuro ? 'Usar modo claro' : 'Usar modo escuro'} variant="ghost" size="compact" onclick={alternarTema}>
        {#snippet icon()}<Icon name={escuro ? 'sun' : 'moon'} />{/snippet}
      </IconButton>
    </div>
  </header>

  <main class="conteudo">
    {#if estado === 'carregando'}
      <EmptyState title="Carregando relatório" text="Buscando a leitura mais recente..." />
    {:else if estado === 'indisponivel'}
      <EmptyState title="Link indisponível" text="Este link não existe ou foi desativado por quem compartilhou." />
    {:else if estado === 'erro'}
      <EmptyState title="Não consegui abrir o relatório" text="Verifique sua conexão e recarregue a página." />
    {:else if espelho}
      {@const p = espelho.partes}
      {@const tot = espelho.analise.totais}
      {@const fr = espelho.filaResumo}
      {#if erroPdf}<p class="erro">{erroPdf}</p>{/if}

      <section class="cabecalho-executivo" aria-label="Identificação do relatório">
        <div class="titulo-bloco">
          <div class="selos-topo">
            <StatusLozenge tone={espelho.situacaoTom}>{espelho.situacaoTexto}</StatusLozenge>
            <StatusLozenge tone="neutral">{espelho.periodo}</StatusLozenge>
          </div>
          <h1>{espelho.titulo}</h1>
        </div>
        <dl class="metadados">
          <div><dt>Projeto</dt><dd>{espelho.projeto}</dd></div>
          <div><dt>Elaborado por</dt><dd>{espelho.elaboradoPor}</dd></div>
          <div><dt>Destinatário</dt><dd>{espelho.destinatario}</dd></div>
          <div><dt>Atualização</dt><dd>{hora(espelho.atualizadoEm)}</dd></div>
        </dl>
      </section>

      {#if espelho.nota}
        <section class="secao" aria-label="Nota executiva">
          <h2>Nota executiva</h2>
          {#each espelho.nota.split(/\n+/).map((l) => l.trim()).filter(Boolean) as paragrafo, i (i)}
            <p class="corpo">{paragrafo}</p>
          {/each}
        </section>
      {/if}

      {#if espelho.destaques.length}
        <section class="secao" aria-label="Destaques e próximos passos">
          <h2>Destaques e próximos passos</h2>
          <ul class="destaques">
            {#each espelho.destaques as item, i (i)}
              <li>{item}</li>
            {/each}
          </ul>
        </section>
      {/if}

      <section class="kpis" aria-label="Indicadores principais">
        <MetricCard
          label="Demandas ativas"
          value={String(tot.totalDemandas)}
          detail={`Suporte: ${tot.qtdSuporte} · Ajustes: ${tot.qtdAjustes} · Sistema: ${tot.qtdSistema}`}
          tone="brand"
        />
        <MetricCard
          label="Tempo hábil restante"
          value={`${horas(tot.tempoHabilRestante)}h`}
          detail={`Capacidade ${horas(tot.capacidade)}h · Alocado ${horas(tot.horasAlocadas)}h`}
          tone={tot.tempoHabilRestante < 0 ? 'danger' : 'success'}
        />
        <MetricCard
          label="Entradas / Saídas"
          value={`${num(fr.entradas)} / ${num(fr.saidas)}`}
          detail={`Saldo ${num(fr.saldo, true)}${fr.cresceu2Seguidas ? ' · Backlog cresceu 2 semanas' : ''}`}
          tone={fr.cresceu2Seguidas ? 'danger' : 'brand'}
        />
        <MetricCard
          label="Entregas no prazo"
          value={fr.prazoPct !== undefined ? `${fr.prazoPct}%` : '—'}
          detail={`Meta do mês: ≥ ${fr.metaPrazo}%`}
          progress={fr.prazoPct}
          tone={fr.prazoPct === undefined ? 'brand' : fr.prazoPct >= fr.metaPrazo ? 'success' : 'danger'}
        />
      </section>

      {#if p.categorias && espelho.analise.pessoas.length}
        <section class="secao" aria-label="Distribuição Suporte, Ajustes e Sistema por pessoa">
          <h2>Suporte, Ajustes e Sistema por pessoa</h2>
          <p class="nota">Capacidade semanal frente às horas distribuídas por tipo de demanda e tempo hábil restante.</p>
          <DataTable
            columns={colunasCategorias}
            rows={linhasCategorias}
            caption="Distribuição por pessoa e categoria"
          />
        </section>
      {/if}

      {#if (p.demandas || p.categorias) && espelho.analise.demandas.length}
        <section class="secao" aria-label="Tabela de demandas">
          <header class="cabeca-secao">
            <div>
              <h2>Demandas da semana</h2>
              <p class="nota">Filtre por pessoa ou por categoria (Suporte, Ajustes, Sistema).</p>
            </div>
          </header>
          <div class="filtros">
            <SegmentedControl label="Filtrar por categoria" bind:value={filtroCategoria} options={opcoesCategoria} />
            <SegmentedControl label="Filtrar por pessoa" bind:value={filtroPessoa} options={opcoesPessoa} />
          </div>
          <DataTable
            columns={colunasDemandas}
            rows={linhasDemandas}
            caption={`${demandasFiltradas.length} de ${espelho.analise.demandas.length} demandas abertas`}
          >
            {#snippet empty()}Nenhuma demanda neste filtro.{/snippet}
          </DataTable>
        </section>
      {/if}

      {#if p.demandas && espelho.compromissos.length}
        <section class="secao" aria-label="Compromissos com prazo e causa">
          <h2>Compromissos com prazo, dependência e causa</h2>
          <DataTable
            columns={colunasCompromissos}
            rows={linhasCompromissos}
            caption="Demandas com prazo assumido, dependência ou atraso"
          />
        </section>
      {/if}

      {#if p.capacidade && espelho.capacidades.length}
        <section class="secao" aria-label="Capacidade da equipe">
          <h2>Capacidade da equipe</h2>
          <div class="lista-capacidade">
            {#each espelho.capacidades as pessoa (pessoa.nome)}
              <div class="item-capacidade">
                <MetricBar
                  label={`${pessoa.nome} · ${pessoa.wip} em paralelo (limite ${pessoa.limiteWip})`}
                  used={pessoa.utilizado}
                  capacity={pessoa.capacidade}
                />
                {#if pessoa.risco || pessoa.alertaWip}
                  <div class="selos-topo">
                    {#if pessoa.risco}<StatusLozenge tone="warn">Acima do planejável</StatusLozenge>{/if}
                    {#if pessoa.alertaWip}<StatusLozenge tone="danger">Acima do limite em paralelo</StatusLozenge>{/if}
                  </div>
                {/if}
              </div>
            {/each}
          </div>
        </section>
      {/if}

      {#if p.movimentacoes}
        <section class="secao" aria-label="Movimentações da semana">
          <h2>Movimentações da semana</h2>
          <p class="nota">
            {espelho.analise.inclusoes.length} inclusões e {espelho.analise.exclusoes.length} exclusões/saídas frente à leitura anterior.
          </p>
          {#if linhasMovimentacoes.length}
            <DataTable
              columns={colunasMovimentacoes}
              rows={linhasMovimentacoes}
              caption="Cards que entraram e saíram da fila nesta semana"
            />
          {:else}
            <p class="nota">Nenhuma inclusão ou exclusão registrada nesta semana.</p>
          {/if}
        </section>
      {/if}

      {#if p.graficos}
        {@const g = espelho.graficos}
        {@const temGrafico = g.carga.categorias.length || g.fluxo.categorias.length || g.prazo.categorias.length || g.backlog.categorias.length || g.qualidade.categorias.length}
        {#if temGrafico}
          <section class="secao" aria-label="Gráficos e telemetria">
            <h2>Gráficos e telemetria</h2>
            <div class="grade-graficos">
              {#if p.capacidade && g.carga.categorias.length}
                <div class="bloco-grafico">
                  <BarChart
                    label="Carga por pessoa"
                    unit="h"
                    categories={g.carga.categorias}
                    series={[
                      { id: 'estimado', label: 'Horas estimadas', values: g.carga.estimado, tone: 'accent' },
                      { id: 'capacidade', label: 'Capacidade semanal', values: g.carga.capacidade, tone: 'muted' },
                    ]}
                  />
                  <p class="legenda-grafico">Horas planejadas na semana frente à capacidade disponível de cada pessoa.</p>
                </div>
              {/if}
              {#if g.fluxo.categorias.length}
                <div class="bloco-grafico">
                  <BarChart
                    label="Entradas × saídas por semana"
                    categories={g.fluxo.categorias}
                    series={[
                      { id: 'entradas', label: 'Entradas', values: g.fluxo.entradas, tone: 'accent' },
                      { id: 'saidas', label: 'Saídas', values: g.fluxo.saidas, tone: 'ink' },
                    ]}
                  />
                  <p class="legenda-grafico">Quantidade de demandas que entraram na fila em comparação com as concluídas em cada semana.</p>
                </div>
              {/if}
              {#if g.prazo.categorias.length}
                <div class="bloco-grafico">
                  <LineChart
                    label="Evolução do percentual no prazo"
                    unit="%"
                    categories={g.prazo.categorias}
                    series={[{ id: 'prazo', label: 'No prazo', values: g.prazo.valores, tone: 'accent' }]}
                    reference={{ label: 'Meta do mês', values: g.prazo.metas }}
                  />
                  <p class="legenda-grafico">Percentual de entregas feitas dentro do prazo combinado frente à meta mensal da área.</p>
                </div>
              {/if}
              {#if g.backlog.categorias.length}
                <div class="bloco-grafico">
                  <LineChart
                    label="Evolução do backlog"
                    categories={g.backlog.categorias}
                    series={[{ id: 'backlog', label: 'Backlog', values: g.backlog.valores, tone: 'ink' }]}
                  />
                  <p class="legenda-grafico">Total de demandas em aberto acumuladas ao final de cada semana.</p>
                </div>
              {/if}
              {#if g.qualidade.categorias.length}
                <div class="bloco-grafico">
                  <LineChart
                    label="Evolução da qualidade"
                    unit="%"
                    categories={g.qualidade.categorias}
                    series={[{ id: 'qualidade', label: 'Qualidade', values: g.qualidade.valores, tone: 'accent' }]}
                  />
                  <p class="legenda-grafico">Percentual de entregas concluídas sem retrabalho registrado.</p>
                </div>
              {/if}
            </div>
          </section>
        {/if}
      {/if}

      {#if p.fila && linhasFila.length}
        <section class="secao" aria-label="Resumo da fila e histórico">
          <h2>Histórico da fila</h2>
          <div class="selos-topo">
            <StatusLozenge tone={fr.medidasFilaCount === 0 ? 'neutral' : fr.saidasNaMaioria ? 'brand' : 'warn'}>
              Saídas ≥ Entradas na maioria das semanas{fr.medidasFilaCount ? ` (${fr.saidasOkCount} de ${fr.medidasFilaCount})` : ''}
            </StatusLozenge>
            <StatusLozenge tone={fr.cresceu2Seguidas ? 'danger' : 'neutral'}>
              {fr.cresceu2Seguidas ? 'Backlog cresceu por 2 semanas seguidas' : 'Backlog sem 2 semanas seguidas de crescimento'}
            </StatusLozenge>
          </div>
          <DataTable
            columns={colunasFila}
            rows={linhasFila}
            caption="Entradas, saídas, saldo e backlog por semana"
          />
        </section>
      {/if}
    {:else if publicacao}
      {@const legado = publicacao.conteudo}
      <section class="cabecalho-executivo">
        <div class="titulo-bloco">
          <div class="selos-topo">
            {#if legado.situacao}<StatusLozenge tone="neutral">{legado.situacao}</StatusLozenge>{/if}
            <StatusLozenge tone="neutral">{legado.periodo}</StatusLozenge>
          </div>
          <h1>{legado.titulo}</h1>
        </div>
      </section>
      {#each legado.secoes as secao (secao.id)}
        <section class="secao">
          <h2>{secao.titulo}</h2>
          {#if secao.tipo === 'texto'}
            {#each secao.paragrafos as par, idx (idx)}<p class="corpo">{par}</p>{/each}
          {:else if secao.tipo === 'itens'}
            {#if secao.intro}<p class="nota">{secao.intro}</p>{/if}
            <ul class="destaques">
              {#each secao.itens as item (item.id)}
                <li>{item.texto}{item.detalhe ? ` — ${item.detalhe}` : ''}</li>
              {/each}
            </ul>
          {/if}
        </section>
      {/each}
    {/if}
  </main>

  <footer class="rodape-discreto">
    <span>OrbisOS</span>
  </footer>
</div>

<style>
  .pagina-publica
  {
    min-height: 100vh;
    display: flex;
    flex-direction: column;
    background: var(--color-canvas);
    color: var(--color-ink);
  }
  .barra-topo
  {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-12);
    max-width: 1180px;
    width: 100%;
    margin: 0 auto;
    padding: var(--space-16) var(--space-16) var(--space-12);
    border-bottom: 1px solid var(--color-line);
  }
  .contexto-topo,
  .controles-topo,
  .selos-topo,
  .filtros
  {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-8);
  }
  .eyebrow
  {
    color: var(--color-ink);
    font-family: var(--font-mono);
    font-size: var(--font-size-xs);
    font-weight: 500;
  }
  .separador,
  .atualizacao,
  .nota,
  .legenda-grafico
  {
    margin: 0;
    color: var(--color-muted);
    font-family: var(--font-ui);
    font-size: var(--font-size-sm);
  }
  .conteudo
  {
    flex: 1;
    display: grid;
    align-content: start;
    gap: var(--space-24);
    max-width: 1180px;
    width: 100%;
    margin: 0 auto;
    padding: var(--space-24) var(--space-16) var(--space-48);
  }
  .cabecalho-executivo
  {
    display: grid;
    gap: var(--space-16);
    padding-bottom: var(--space-20);
    border-bottom: 1px solid var(--color-line);
  }
  .titulo-bloco
  {
    display: grid;
    gap: var(--space-8);
  }
  h1
  {
    margin: 0;
    color: var(--color-ink);
    font-family: var(--font-display);
    font-size: var(--font-size-xl);
    font-weight: 600;
    line-height: 1.15;
  }
  h2
  {
    margin: 0;
    color: var(--color-ink);
    font-family: var(--font-display);
    font-size: var(--font-size-md);
    font-weight: 600;
  }
  .metadados
  {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
    gap: var(--space-12);
    margin: 0;
  }
  .metadados dt
  {
    color: var(--color-muted);
    font-family: var(--font-ui);
    font-size: var(--font-size-xs);
    font-weight: 600;
  }
  .metadados dd
  {
    margin: var(--space-4) 0 0;
    color: var(--color-ink);
    font-family: var(--font-ui);
    font-size: var(--font-size-ui);
    font-variant-numeric: tabular-nums;
  }
  .secao
  {
    display: grid;
    gap: var(--space-12);
  }
  .cabeca-secao
  {
    display: flex;
    flex-wrap: wrap;
    align-items: end;
    justify-content: space-between;
    gap: var(--space-12);
  }
  .corpo
  {
    margin: 0;
    max-width: 72ch;
    color: var(--color-ink);
    font-family: var(--font-ui);
    font-size: var(--font-size-ui);
    line-height: 1.6;
  }
  .destaques
  {
    display: grid;
    gap: var(--space-8);
    margin: 0;
    padding-left: var(--space-20);
    max-width: 72ch;
    color: var(--color-ink);
    font-family: var(--font-ui);
    font-size: var(--font-size-ui);
    line-height: 1.5;
  }
  .kpis
  {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
    gap: var(--space-12);
  }
  .lista-capacidade
  {
    display: grid;
    gap: var(--space-12);
  }
  .item-capacidade
  {
    display: grid;
    gap: var(--space-8);
    padding-top: var(--space-12);
    border-top: 1px solid var(--color-line);
  }
  .grade-graficos
  {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(340px, 1fr));
    gap: var(--space-20);
  }
  .bloco-grafico
  {
    display: grid;
    gap: var(--space-8);
    align-content: start;
  }
  .erro
  {
    margin: 0;
    color: var(--color-danger);
    font-family: var(--font-ui);
    font-size: var(--font-size-sm);
  }
  .rodape-discreto
  {
    max-width: 1180px;
    width: 100%;
    margin: 0 auto;
    padding: var(--space-16);
    border-top: 1px solid var(--color-line);
    color: var(--color-faint);
    font-family: var(--font-ui);
    font-size: var(--font-size-xs);
  }
</style>
