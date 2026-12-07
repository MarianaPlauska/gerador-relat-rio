<script lang="ts">
  import { agoraLocal, estaConcluido, somarDias, type CardSnapshot } from '@supervisao/core';
  import type { Dados, GovernancaSemana } from '#lib/armazenamento.ts';
  import type { EtapaItem } from '#lib/governanca.ts';
  import { linhaDoExtrato } from '#lib/governanca.ts';
  import { acharModelo, blocosDoRelatorio, chaveDoRelatorio } from '#lib/modelos.ts';
  import { baixarPdf } from '#lib/pdf.ts';
  import { contextoDoRelatorio, dataCurta, periodoDaSemana } from '#lib/semana.ts';
  import { painelExecutivo } from '#lib/textosExecutivo.ts';
  import Button from '#lib/ui/Button.svelte';
  import DataTable from '#lib/ui/DataTable.svelte';
  import EmptyState from '#lib/ui/EmptyState.svelte';
  import ExpandableRow from '#lib/ui/ExpandableRow.svelte';
  import Input from '#lib/ui/Input.svelte';
  import MetricBar from '#lib/ui/MetricBar.svelte';
  import SegmentedControl from '#lib/ui/SegmentedControl.svelte';
  import StatusLozenge from '#lib/ui/StatusLozenge.svelte';
  import { horasDaDemanda } from '#lib/visao.ts';
  import
  {
    NOMES_CATEGORIA, RECOMENDACAO_FATIAR, bufferPeloHistorico, calibracao, capacidadeComBuffer, rightSizing, sugerirPrazoSLE, wipPorPessoa,
    type ConfigFluxo, type MapaSle,
  } from '#lib/fluxo/motorFluxo.ts';
  import { aplicarEtapas, etapasVisiveis } from './etapas.ts';

  let {
    dados,
    semana,
    projeto,
    cards,
    sle,
    config,
    hoje,
    avisoLeitura,
    garantirGov,
    publicarGov,
    gravarAgora,
  }: {
    dados: Dados;
    semana: string;
    projeto: string;
    cards: CardSnapshot[];
    sle: MapaSle;
    config: ConfigFluxo;
    hoje: string;
    avisoLeitura: string;
    garantirGov: () => GovernancaSemana;
    publicarGov: () => void;
    gravarAgora: () => void;
  } = $props();

  const gov = $derived<GovernancaSemana>(dados.governancaSemanal?.[semana] ?? {});
  const pessoas = $derived(dados.pessoas.filter((pessoa) => !pessoa.removidaDaOrganizacao));
  const abertas = $derived(aplicarEtapas(cards.filter((card) => !estaConcluido(card)), gov));
  const capacidades = $derived(pessoas.map((pessoa) => capacidadeComBuffer(pessoa, abertas, config)));
  const wips = $derived(new Map(wipPorPessoa(cards, pessoas, config.wipMax).map((wip) => [wip.pessoaId, wip])));
  const calibrar = $derived(calibracao(dados.governancaSemanal, somarDias(semana, -7), config));
  const dono = (card: CardSnapshot) => card.responsavelEtapaAtual ?? card.responsaveis[0];
  const nome = (id?: string) => dados.pessoas.find((pessoa) => pessoa.id === id)?.nome ?? id ?? 'Sem responsável';
  const prazoCsv = (card: CardSnapshot) => card.vencimento ?? card.previsao;
  const prazoSle = (card: CardSnapshot) => sugerirPrazoSLE(card.sistema, card.abertura && card.abertura > semana ? card.abertura : semana, sle);
  const linhas = $derived([...abertas]
    .sort((a, b) => nome(dono(a)).localeCompare(nome(dono(b))) || (prazoCsv(a) ?? '9999').localeCompare(prazoCsv(b) ?? '9999'))
    .map((card) => ({ card, sugerido: prazoSle(card), tamanho: rightSizing(card, sle, config) })));
  const riscos = $derived(linhas.filter(({ card, sugerido, tamanho }) =>
  {
    const assumido = (gov.prazoAssumido?.[card.codigo] ?? prazoCsv(card) ?? '').slice(0, 10);
    return tamanho.fatiar || (!!assumido && assumido < sugerido);
  }));
  const horas = (n: number) => n.toLocaleString('pt-BR', { maximumFractionDigits: 1 });
  const colunas = [
    { id: 'codigo', label: 'Card', kind: 'code' as const },
    { id: 'demanda', label: 'Demanda', kind: 'text' as const },
    { id: 'pessoa', label: 'Quem', kind: 'text' as const },
    { id: 'prioridade', label: 'Prioridade', kind: 'text' as const },
    { id: 'horas', label: 'Horas', kind: 'metric' as const },
    { id: 'p85', label: 'Prazo P85', kind: 'date' as const },
    { id: 'alerta', label: 'Right-sizing', kind: 'text' as const },
  ];
  const tabela = $derived(linhas.map(({ card, sugerido, tamanho }) => ({
    id: card.codigo,
    deviation: tamanho.fatiar,
    cells: {
      codigo: card.codigo,
      demanda: card.titulo || card.assunto || 'Sem título',
      pessoa: nome(dono(card)),
      prioridade: card.prioridadeCard || '—',
      horas: horasDaDemanda(card) ? `${horas(horasDaDemanda(card))}h` : '—',
      p85: dataCurta(sugerido),
      alerta: tamanho.fatiar ? 'Fatiar' : 'Cabe',
    },
  })));
  const tabelaRiscos = $derived(riscos.map(({ card, sugerido, tamanho }) => ({
    id: card.codigo,
    deviation: true,
    cells: {
      codigo: card.codigo,
      demanda: card.titulo || card.assunto || 'Sem título',
      pessoa: nome(dono(card)),
      prioridade: card.prioridadeCard || '—',
      horas: horasDaDemanda(card) ? `${horas(horasDaDemanda(card))}h` : '—',
      p85: dataCurta(sugerido),
      alerta: tamanho.motivos[0] ?? 'Antes do P85',
    },
  })));

  let emitindo = $state(false);
  let erro = $state('');

  function numeroDe(texto: string): number | undefined
  {
    if (texto.trim() === '') return undefined;
    const n = Number(texto.replace(',', '.'));
    return Number.isFinite(n) ? Math.max(0, n) : undefined;
  }

  function gravarEtapas(codigo: string, lista: EtapaItem[])
  {
    const g = garantirGov();
    g.etapasPorItem = { ...g.etapasPorItem, [codigo]: lista };
    publicarGov();
  }

  function editarEtapa(card: CardSnapshot, indice: number, patch: Partial<EtapaItem>)
  {
    const base = etapasVisiveis(card, gov);
    gravarEtapas(card.codigo, base.map((etapa, i) => (i === indice ? { ...etapa, ...patch } : etapa)));
  }

  function definirPrazo(codigo: string, valor: string)
  {
    const g = garantirGov();
    g.prazoAssumido = { ...g.prazoAssumido };
    if (valor) g.prazoAssumido[codigo] = valor;
    else delete g.prazoAssumido[codigo];
    publicarGov();
  }

  function marcarFatiar(codigo: string, valor: boolean)
  {
    const g = garantirGov();
    g.fatiar = { ...g.fatiar, [codigo]: valor };
    publicarGov();
  }

  function definirBuffer(pessoaId: string, valor: string)
  {
    const n = Number(valor);
    const bufferPorPessoa = { ...dados.fluxo?.bufferPorPessoa };
    if (valor === '' || !Number.isFinite(n)) delete bufferPorPessoa[pessoaId];
    else bufferPorPessoa[pessoaId] = Math.min(80, Math.max(0, n));
    dados.fluxo = { ...dados.fluxo, bufferPorPessoa };
  }

  function definirAjuste(campo: 'bufferPct' | 'wipMax', valor: string)
  {
    const n = Number(valor);
    dados.fluxo = { ...dados.fluxo, [campo]: valor === '' || !Number.isFinite(n) ? undefined : n };
  }

  function marcarApresentado(sim: boolean)
  {
    const g = garantirGov();
    g.extratoSegundaApresentado = sim;
    if (sim) g.extratoApresentadoEm = agoraLocal();
    else delete g.extratoApresentadoEm;
    publicarGov();
    gravarAgora();
  }

  function congelarSnapshot()
  {
    const g = garantirGov();
    if (g.extrato) return;
    g.extrato = {
      em: hoje,
      linhas: linhas.map(({ card, sugerido, tamanho }) =>
      {
        const prazo = g.prazoAssumido?.[card.codigo] ?? prazoCsv(card);
        return {
          ...linhaDoExtrato(card, dados.pessoas),
          ...(prazo ? { prazo } : {}),
          prazoSle: sugerido,
          ...(tamanho.fatiar || g.fatiar?.[card.codigo] ? { fatiar: true } : {}),
        };
      }),
    };
    publicarGov();
    gravarAgora();
  }

  async function emitirPdf()
  {
    const instantaneo = $state.snapshot(dados) as Dados;
    const periodo = periodoDaSemana(semana);
    const ctx = contextoDoRelatorio(instantaneo, periodo, projeto);
    const modelo = acharModelo(instantaneo, 'extrato-segunda');
    const notas = instantaneo.relatorios[chaveDoRelatorio(periodo)] ?? {};
    const resumo = notas.resumo ?? painelExecutivo(instantaneo, ctx, notas.qualidadePct, notas.revisoes).resumoExtrato;
    await baixarPdf({ dados: instantaneo, ctx, notas, resumo, modelo, blocos: blocosDoRelatorio(modelo, notas) });
  }

  async function congelar()
  {
    emitindo = true;
    erro = '';
    try
    {
      congelarSnapshot();
      await emitirPdf();
    }
    catch (falha)
    {
      erro = `Não consegui emitir o PDF: ${String(falha)}`;
    }
    finally
    {
      emitindo = false;
    }
  }
</script>

<p class="nota">{avisoLeitura}</p>

{#if calibrar.length}
  {#each calibrar as item (item.motivo)}
    <p class="nota">{item.recomendacao}</p>
  {/each}
{/if}

<section class="bloco" aria-label="Capacidade da equipe">
  <header class="cabeca">
    <div>
      <h2>Capacidade semanal</h2>
      <p class="nota">A marca da barra é o corte 70/30. O que passa dela fica reservado para suporte e urgência. O teto compara o que está em andamento com o limite de {config.wipMax} demandas ao mesmo tempo.</p>
    </div>
    <Input
      label="Buffer padrão (%)"
      type="number"
      min="0"
      max="80"
      step="5"
      value={dados.fluxo?.bufferPct !== undefined ? String(dados.fluxo.bufferPct) : ''}
      placeholder={String(config.bufferPct)}
      aodigitar={(valor) => definirAjuste('bufferPct', valor)}
    />
    <Input
      label="Máx. simultâneas"
      type="number"
      min="1"
      max="6"
      step="1"
      value={dados.fluxo?.wipMax !== undefined ? String(dados.fluxo.wipMax) : ''}
      placeholder={String(config.wipMax)}
      aodigitar={(valor) => definirAjuste('wipMax', valor)}
    />
  </header>
  {#each capacidades as pessoa (pessoa.pessoaId)}
    {@const wip = wips.get(pessoa.pessoaId)}
    {@const cadastro = pessoas.find((item) => item.id === pessoa.pessoaId)}
    {@const historico = cadastro ? bufferPeloHistorico(cards, cadastro, hoje) : undefined}
    <div class="pessoa">
      <MetricBar
        label={`${pessoa.nome} · ${wip?.wip ?? 0}/${wip?.limite ?? config.wipMax} em paralelo`}
        used={pessoa.planejado}
        capacity={pessoa.capacidade}
      />
      <p class="nota">Buffer {pessoa.bufferPct}%: {horas(pessoa.buffer)}h reservadas, {horas(pessoa.suporte)}h de suporte aberto. Planejável {horas(pessoa.planejavel)}h de {horas(pessoa.capacidade)}h.</p>
      <div class="selos">
        {#if pessoa.risco}<StatusLozenge tone="warn">Acima do buffer</StatusLozenge>{/if}
        {#if wip?.alerta}<StatusLozenge tone="danger">{wip.wip}/{wip.limite} em paralelo</StatusLozenge>{/if}
      </div>
      <div class="ajuste">
        <Input
          label={`Buffer de ${pessoa.nome} (%)`}
          type="number"
          min="0"
          max="80"
          step="5"
          value={dados.fluxo?.bufferPorPessoa?.[pessoa.pessoaId] !== undefined ? String(dados.fluxo.bufferPorPessoa[pessoa.pessoaId]) : ''}
          placeholder={String(config.bufferPct)}
          aodigitar={(valor) => definirBuffer(pessoa.pessoaId, valor)}
        />
        {#if historico !== undefined && historico !== pessoa.bufferPct}
          <Button variant="ghost" size="compact" onclick={() => definirBuffer(pessoa.pessoaId, String(historico))}>
            Usar o histórico de suporte ({historico}%)
          </Button>
        {/if}
      </div>
    </div>
  {:else}
    <EmptyState title="Sem equipe cadastrada" text="Cadastre a capacidade semanal de cada pessoa em Meu perfil. A barra usa essa capacidade e o buffer 70/30." />
  {/each}
</section>

<section class="bloco" aria-label="Compromisso da semana">
  <header class="cabeca">
    <div>
      <h2>O que entra na semana</h2>
      <p class="referencia">
        {#each Object.values(sle) as tipo (tipo.categoria)}
          <span>{NOMES_CATEGORIA[tipo.categoria]} P50 {tipo.p50Dias}d · P85 {tipo.p85Dias}d</span>
        {/each}
      </p>
      {#if gov.extrato}
        <p class="nota">Extrato congelado em {dataCurta(gov.extrato.em)} com {gov.extrato.linhas.length} demandas. A sexta compara com este snapshot.</p>
      {/if}
    </div>
    <Button variant="primary" loading={emitindo} disabled={emitindo || (!gov.extrato && !linhas.length)} onclick={congelar}>
      {gov.extrato ? 'Gerar PDF do extrato' : 'Congelar extrato de segunda'}
    </Button>
  </header>
  {#if erro}<p class="erro">{erro}</p>{/if}
  <div class="rito">
    <p>Extrato apresentado na reunião de segunda</p>
    <SegmentedControl
      label="Extrato apresentado na reunião de segunda"
      value={gov.extratoSegundaApresentado ? 'sim' : 'nao'}
      emphasis="sim"
      options={[{ id: 'nao', label: 'Ainda não' }, { id: 'sim', label: 'Apresentado' }]}
      onchange={(valor) => marcarApresentado(valor === 'sim')}
    />
    {#if gov.extratoApresentadoEm}
      <p class="nota">Registrado em {dataCurta(gov.extratoApresentadoEm.slice(0, 10))} {gov.extratoApresentadoEm.slice(11, 16)}</p>
    {/if}
  </div>

  {#if !linhas.length}
    <EmptyState title="Nenhuma demanda aberta" text="Esta leitura não tem demanda em aberto. Importe o CSV no Diário do painel para montar o extrato." />
  {:else}
    <DataTable columns={colunas} rows={tabela} caption="Demandas, responsáveis, horas e prazo P85" />
    <h2>Riscos de prazo</h2>
    {#if tabelaRiscos.length}
      <DataTable columns={colunas} rows={tabelaRiscos} caption="Demandas acima do teto ou com prazo antes do P85" />
    {:else}
      <p class="nota">Nenhum risco de prazo acima de 5 dias úteis, de etapa com mais de 8h, ou de prazo assumido antes do P85.</p>
    {/if}
    <h2>Quebra em etapas</h2>
    {#each linhas as { card, sugerido, tamanho } (card.codigo)}
      {@const assumido = (gov.prazoAssumido?.[card.codigo] ?? prazoCsv(card) ?? '').slice(0, 10)}
      {@const etapas = etapasVisiveis(card, gov)}
      <ExpandableRow
        title={`${card.codigo} ${card.titulo || card.assunto || 'Sem título'}`}
        meta={`${horasDaDemanda(card) ? `${horas(horasDaDemanda(card))}h` : 'sem hora'} · P85 ${dataCurta(sugerido)} · ${nome(dono(card))}`}
      >
        <div class="miolo">
          {#if tamanho.fatiar}
            <StatusLozenge tone="warn">{tamanho.motivos[0]}</StatusLozenge>
            <p class="nota">{tamanho.motivos.join(' ')} {RECOMENDACAO_FATIAR}.</p>
            <div class="rito">
              <p>Vou fatiar</p>
              <SegmentedControl
                label={`Vou fatiar ${card.codigo}`}
                value={gov.fatiar?.[card.codigo] ? 'sim' : 'nao'}
                emphasis="sim"
                options={[{ id: 'nao', label: 'Ainda não' }, { id: 'sim', label: 'Vou fatiar' }]}
                onchange={(valor) => marcarFatiar(card.codigo, valor === 'sim')}
              />
            </div>
          {/if}
          <Input
            label={`Prazo assumido de ${card.codigo}`}
            type="date"
            value={assumido}
            error={assumido && assumido < sugerido ? 'Antes do P85' : ''}
            aodigitar={(valor) => definirPrazo(card.codigo, valor)}
          />
          {#each etapas as etapa, indice (`${card.codigo}-${indice}`)}
            <div class="etapa">
              <Input
                label={`Etapa ${indice + 1} de ${card.codigo}`}
                value={etapa.texto}
                aodigitar={(valor) => editarEtapa(card, indice, { texto: valor })}
              />
              <Input
                label={`Horas da etapa ${indice + 1}`}
                type="number"
                min="0"
                step="0.5"
                value={etapa.horasEstimadas !== undefined ? String(etapa.horasEstimadas) : ''}
                aodigitar={(valor) =>
                {
                  const horasEtapa = numeroDe(valor);
                  editarEtapa(card, indice, horasEtapa === undefined ? { horasEstimadas: undefined } : { horasEstimadas: horasEtapa });
                }}
              />
              <Button variant="ghost" size="compact" onclick={() => editarEtapa(card, indice, { feita: !etapa.feita })}>
                {etapa.feita ? 'Feita' : 'Aberta'}
              </Button>
              <Button variant="ghost" size="compact" onclick={() => gravarEtapas(card.codigo, etapas.filter((_, i) => i !== indice))}>
                Tirar
              </Button>
            </div>
          {/each}
          <Button
            variant="ghost"
            size="compact"
            onclick={() => gravarEtapas(card.codigo, [...etapas, { texto: 'Nova etapa', feita: false }])}
          >
            Incluir etapa
          </Button>
        </div>
      </ExpandableRow>
    {/each}
  {/if}
</section>

<style>
  .nota,
  .erro,
  .referencia
  {
    margin: 0;
    color: var(--color-muted);
    font-family: var(--font-ui);
    font-size: var(--font-size-sm);
  }
  .erro { color: var(--color-danger); }
  .referencia
  {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-8) var(--space-16);
  }
  .bloco
  {
    display: grid;
    gap: var(--space-12);
  }
  .cabeca,
  .ajuste,
  .selos,
  .rito,
  .etapa
  {
    display: flex;
    flex-wrap: wrap;
    align-items: end;
    gap: var(--space-12);
  }
  .cabeca > div { flex: 1; min-width: 16rem; }
  h2
  {
    margin: 0;
    color: var(--color-ink);
    font-family: var(--font-display);
    font-size: var(--font-size-md);
    font-weight: 600;
  }
  .pessoa
  {
    display: grid;
    gap: var(--space-8);
    padding-top: var(--space-12);
    border-top: 1px solid var(--color-line);
  }
  .miolo
  {
    display: grid;
    gap: var(--space-12);
  }
  .etapa > :global(label) { flex: 1; min-width: 8rem; }
  @media (width <= 800px)
  {
    .etapa { display: grid; }
  }
</style>
