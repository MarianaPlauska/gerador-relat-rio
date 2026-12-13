<script lang="ts">
  import { estaConcluido, somarDias, type CardSnapshot, type Snapshot } from '@supervisao/core';
  import type { Dados, GovernancaSemana, MotivoDesvio } from '#lib/armazenamento.ts';
  import { metaDoMes } from '#lib/governanca.ts';
  import { acharModelo, blocosDoRelatorio, chaveDoRelatorio } from '#lib/modelos.ts';
  import { baixarPdf } from '#lib/pdf.ts';
  import { registrarMemoriaSemana } from '#lib/previsao/memoriaHistorica.ts';
  import { contextoDoRelatorio, dataCurta, periodoDaSemana } from '#lib/semana.ts';
  import { painelExecutivo } from '#lib/textosExecutivo.ts';
  import { Button, EmptyState, Select } from '#lib/ui/index.ts';
  import { NOMES_MOTIVO, calibracao, fechamentoDaSemana, type ConfigFluxo } from '#lib/fluxo/motorFluxo.ts';

  let {
    dados,
    semana,
    projeto,
    cards,
    foto,
    config,
    garantirGov,
    publicarGov,
    gravarAgora,
  }: {
    dados: Dados;
    semana: string;
    projeto: string;
    cards: CardSnapshot[];
    foto: Snapshot | undefined;
    config: ConfigFluxo;
    garantirGov: () => GovernancaSemana;
    publicarGov: () => void;
    gravarAgora: () => void;
  } = $props();

  const gov = $derived<GovernancaSemana>(dados.governancaSemanal?.[semana] ?? {});
  const sexta = $derived(somarDias(semana, 4));
  const meta = $derived(metaDoMes(sexta));
  const qualidadePainel = $derived(foto?.totais.qualidadePct ?? foto?.totais.eficienciaQualidade);
  const fechamento = $derived(fechamentoDaSemana(gov.extrato, cards, gov, sexta, meta, qualidadePainel));
  const calibrar = $derived(calibracao(dados.governancaSemanal, semana, config));
  const motivos = Object.entries(NOMES_MOTIVO).map(([id, label]) => ({ id, label }));

  let emitindo = $state(false);
  let erro = $state('');
  let feedback = $state('');

  const linhas = $derived.by(() =>
  {
    const mapa = new Map<string, { codigo: string; titulo: string; concluida: boolean; passou: boolean; voltou: boolean; motivo: string }>();
    if (gov.extrato)
    {
      for (const linha of fechamento.linhas)
      {
        mapa.set(linha.codigo, {
          codigo: linha.codigo,
          titulo: linha.titulo,
          concluida: linha.concluido,
          passou: !!gov.saiuDaMeta?.[linha.codigo],
          voltou: !!linha.voltouPr,
          motivo: linha.motivo ?? gov.saiuDaMeta?.[linha.codigo]?.motivo ?? 'bloqueio_externo',
        });
      }
    }
    for (const card of cards)
    {
      if (/cancel/.test((card.statusCard ?? '').toLowerCase()) || mapa.has(card.codigo)) continue;
      mapa.set(card.codigo, {
        codigo: card.codigo,
        titulo: card.titulo || card.assunto || 'Sem título',
        concluida: estaConcluido(card),
        passou: !!gov.saiuDaMeta?.[card.codigo] || gov.acoesQuarta?.[card.codigo]?.status === 'adiado',
        voltou: !!gov.fechamento?.[card.codigo]?.voltouPr,
        motivo: gov.fechamento?.[card.codigo]?.motivo ?? 'bloqueio_externo',
      });
    }
    return [...mapa.values()];
  });

  function patchCard(codigo: string, patch: Partial<CardSnapshot>)
  {
    const codUp = codigo.trim().toUpperCase();
    const pastaAlvo = (projeto || dados.prefixo || 'DEV').toUpperCase();
    const indice = foto
      ? dados.fotos.findIndex((item) => item === foto || (item.data === foto.data && (item.pasta ?? dados.prefixo ?? 'DEV').toUpperCase() === pastaAlvo))
      : -1;
    const atualizar = (lista: CardSnapshot[]) => lista.map((card) => (card.codigo.trim().toUpperCase() === codUp ? { ...card, ...patch } : card));
    if (indice >= 0)
    {
      const snap = dados.fotos[indice]!;
      dados.fotos = dados.fotos.map((item, i) => (i === indice ? { ...snap, cards: atualizar(snap.cards ?? []) } : item));
    }
  }

  function alternarConcluida(codigo: string, concluida: boolean)
  {
    if (concluida)
    {
      patchCard(codigo, { situacao: 'em_execucao', statusCard: 'Em andamento', concluidoEm: undefined });
      feedback = `${codigo} voltou para aberta.`;
    }
    else
    {
      patchCard(codigo, { situacao: 'concluido', statusCard: 'Concluído', concluidoEm: sexta });
      feedback = `${codigo} marcada como concluída.`;
    }
    gravarAgora();
  }

  function alternarPassou(codigo: string, passou: boolean, motivo: MotivoDesvio)
  {
    const g = garantirGov();
    if (passou)
    {
      const saida = { ...g.saiuDaMeta };
      delete saida[codigo];
      g.saiuDaMeta = saida;
      if (g.acoesQuarta?.[codigo]?.status === 'adiado')
      {
        const acoes = { ...g.acoesQuarta };
        delete acoes[codigo];
        g.acoesQuarta = acoes;
      }
      feedback = `${codigo} permanece nesta semana.`;
    }
    else
    {
      const em = new Date().toISOString();
      g.fechamento = { ...g.fechamento, [codigo]: { ...g.fechamento?.[codigo], motivo } };
      g.saiuDaMeta = { ...g.saiuDaMeta, [codigo]: { em, motivo } };
      g.acoesQuarta = { ...g.acoesQuarta, [codigo]: { status: 'adiado', em, nota: motivo } };
      const proxima = somarDias(semana, 7);
      dados.governancaSemanal ??= {};
      const seguinte = dados.governancaSemanal[proxima] ?? {};
      dados.governancaSemanal[proxima] = {
        ...seguinte,
        prazoAssumido: { ...seguinte.prazoAssumido, [codigo]: somarDias(proxima, 4) },
      };
      feedback = `${codigo} foi para a semana de ${dataCurta(proxima)}.`;
    }
    publicarGov();
    gravarAgora();
  }

  function definirMotivo(codigo: string, motivo: MotivoDesvio)
  {
    const g = garantirGov();
    g.fechamento = { ...g.fechamento, [codigo]: { ...g.fechamento?.[codigo], motivo } };
    if (g.saiuDaMeta?.[codigo]) g.saiuDaMeta = { ...g.saiuDaMeta, [codigo]: { ...g.saiuDaMeta[codigo], motivo } };
    publicarGov();
    gravarAgora();
  }

  function alternarPr(codigo: string, voltou: boolean)
  {
    const g = garantirGov();
    g.fechamento = { ...g.fechamento, [codigo]: { ...g.fechamento?.[codigo], voltouPr: !voltou } };
    publicarGov();
    gravarAgora();
  }

  async function baixarFechamento()
  {
    const instantaneo = $state.snapshot(dados) as Dados;
    const periodo = periodoDaSemana(semana);
    const ctx = contextoDoRelatorio(instantaneo, periodo, projeto);
    const modelo = acharModelo(instantaneo, 'fechamento-sexta');
    const notas = instantaneo.relatorios[chaveDoRelatorio(periodo)] ?? {};
    const resumo = notas.resumo ?? painelExecutivo(instantaneo, ctx, notas.qualidadePct, notas.revisoes).resumoFechamento;
    await baixarPdf({ dados: instantaneo, ctx, notas, resumo, modelo, blocos: blocosDoRelatorio(modelo, notas) });
  }

  async function fecharEEmitir()
  {
    emitindo = true;
    erro = '';
    try
    {
      const g = garantirGov();
      g.revisaoSextaFeita = true;
      publicarGov();
      registrarMemoriaSemana({ dados, semana, projeto, cards, gov: g, evento: 'fechamento' });
      gravarAgora();
      await baixarFechamento();
      feedback = 'Semana fechada. A calibração foi salva e o PDF começou a baixar.';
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

<section class="fecho" aria-label="Fechamento da semana">
  <header>
    <h2>Sexta</h2>
    <p>
      {gov.extrato ? `Extrato de ${dataCurta(gov.extrato.em.slice(0, 10))} comparado com a fila atual.` : 'Fila atual, sem extrato congelado.'}
    </p>
  </header>
  {#if erro}<p class="erro">{erro}</p>{/if}
  {#if feedback}<p role="status">{feedback}</p>{/if}
  {#if calibrar.length}<p class="nota">{calibrar[0]?.recomendacao}</p>{/if}

  {#if !linhas.length}
    <EmptyState title="Nenhuma demanda nesta semana" text="Importe o CSV ou use a fila já carregada. O fechamento salva a calibração mesmo assim." />
  {:else}
    <ul>
      {#each linhas as linha (linha.codigo)}
        <li>
          <p><strong>{linha.codigo}</strong> {linha.titulo}</p>
          <div class="acoes">
            <button type="button" aria-pressed={linha.concluida} onclick={() => alternarConcluida(linha.codigo, linha.concluida)}>Concluída</button>
            <button type="button" aria-pressed={linha.passou} onclick={() => alternarPassou(linha.codigo, linha.passou, (linha.motivo || 'bloqueio_externo') as MotivoDesvio)}>Passou p/ próxima</button>
            <Select
              label={`Motivo de ${linha.codigo}`}
              value={linha.motivo || 'bloqueio_externo'}
              options={motivos}
              aomudar={(valor) => definirMotivo(linha.codigo, valor as MotivoDesvio)}
            />
            <button type="button" aria-pressed={linha.voltou} onclick={() => alternarPr(linha.codigo, linha.voltou)}>Voltou em PR</button>
          </div>
        </li>
      {/each}
    </ul>
  {/if}

  <footer>
    <Button type="button" variant="primary" loading={emitindo} onclick={fecharEEmitir}>Fechar semana e baixar PDF</Button>
  </footer>
</section>

<style>
  .fecho
  {
    display: grid;
    gap: var(--space-12);
    padding-bottom: var(--space-64);
  }
  header
  {
    display: grid;
    gap: var(--space-4);
  }
  h2
  {
    margin: 0;
    color: var(--color-ink);
    font-family: var(--font-display);
    font-size: var(--font-size-md);
    font-weight: 600;
  }
  p
  {
    margin: 0;
    color: var(--color-ink);
    font-family: var(--font-ui);
    font-size: var(--font-size-ui);
  }
  .nota, header p
  {
    color: var(--color-muted);
    font-size: var(--font-size-sm);
  }
  .erro { color: var(--color-danger); }
  strong
  {
    font-family: var(--font-mono);
    font-weight: 500;
  }
  ul
  {
    display: grid;
    gap: var(--space-12);
    margin: 0;
    padding: 0;
    list-style: none;
  }
  li
  {
    display: grid;
    gap: var(--space-8);
    padding-bottom: var(--space-12);
    border-bottom: 1px solid var(--color-line);
  }
  .acoes
  {
    display: flex;
    flex-wrap: wrap;
    align-items: end;
    gap: var(--space-8);
  }
  .acoes > button
  {
    height: var(--space-32);
    padding: 0 var(--space-12);
    border: 1px solid var(--color-line-strong);
    border-radius: var(--radius-control);
    background: transparent;
    color: var(--color-ink);
    font-family: var(--font-ui);
    font-size: var(--font-size-sm);
    cursor: pointer;
  }
  .acoes > button[aria-pressed='true']
  {
    background: var(--color-accent);
    color: var(--color-on-accent);
  }
  footer
  {
    position: sticky;
    bottom: var(--status-altura);
    display: flex;
    justify-content: flex-end;
    padding: var(--space-12) 0;
    background: var(--color-canvas);
  }
</style>
