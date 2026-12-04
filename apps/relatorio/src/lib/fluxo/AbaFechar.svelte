<script lang="ts">
  import { somarDias, type CardSnapshot, type Snapshot } from '@supervisao/core';
  import type { Dados, GovernancaSemana, MotivoDesvio, NotasRelatorio } from '#lib/armazenamento.ts';
  import { metaDoMes } from '#lib/governanca.ts';
  import { acharModelo, blocosDoRelatorio, chaveDoRelatorio } from '#lib/modelos.ts';
  import { baixarPdf } from '#lib/pdf.ts';
  import { contextoDoRelatorio, periodoDaSemana } from '#lib/semana.ts';
  import { painelExecutivo } from '#lib/textosExecutivo.ts';
  import Badge from '#lib/ui/Badge.svelte';
  import MetricCard from '#lib/ui/MetricCard.svelte';
  import { NOMES_MOTIVO, NOMES_NO_PRAZO, calibracao, fechamentoDaSemana, type ConfigFluxo, type NoPrazo } from './motorFluxo.ts';

  let { dados, semana, cards, foto, config, garantirGov, gravarAgora }: {
    dados: Dados;
    semana: string;
    cards: CardSnapshot[];
    foto: Snapshot | undefined;
    config: ConfigFluxo;
    garantirGov: () => GovernancaSemana;
    gravarAgora: () => void;
  } = $props();

  const gov = $derived<GovernancaSemana>(dados.governancaSemanal?.[semana] ?? {});
  const sexta = $derived(somarDias(semana, 4));
  const qualidadePainel = $derived(foto?.totais.qualidadePct ?? foto?.totais.eficienciaQualidade);
  const fechamento = $derived(fechamentoDaSemana(gov.extrato, cards, gov, sexta, metaDoMes(sexta), qualidadePainel));
  const kpis = $derived(fechamento.kpis);
  const calibrar = $derived(calibracao(dados.governancaSemanal, semana, config));
  const tons: Record<NoPrazo, 'success' | 'danger' | 'neutral'> = { sim: 'success', renegociado: 'success', nao: 'danger', aberto: 'neutral' };
  let emitindo = $state(false);
  let erro = $state('');

  function anotar(codigo: string, campo: 'voltouPr' | 'motivo', valor: boolean | MotivoDesvio | undefined)
  {
    const g = garantirGov();
    g.fechamento = { ...g.fechamento, [codigo]: { ...g.fechamento?.[codigo], [campo]: valor } };
  }

  async function fecharEEmitir()
  {
    emitindo = true;
    erro = '';
    try
    {
      garantirGov().revisaoSextaFeita = true;
      dados.governancaSemanal = { ...dados.governancaSemanal };
      gravarAgora();
      const instantaneo = $state.snapshot(dados) as Dados;
      const periodo = periodoDaSemana(semana);
      const ctx = contextoDoRelatorio(instantaneo, periodo);
      const modelo = acharModelo(instantaneo, 'diretoria');
      const notas: NotasRelatorio = instantaneo.relatorios[chaveDoRelatorio(periodo)] ?? {};
      const resumo = notas.resumo ?? painelExecutivo(instantaneo, ctx, notas.qualidadePct, notas.revisoes).resumoExtrato;
      await baixarPdf({ dados: instantaneo, ctx, notas, resumo, modelo, blocos: blocosDoRelatorio(modelo, notas) });
    }
    catch (x)
    {
      erro = `Não consegui emitir o PDF: ${String(x)}`;
    }
    finally
    {
      emitindo = false;
    }
  }
</script>

{#if !gov.extrato}
  <section class="bloco">
    <h2>Sem plano congelado nesta semana</h2>
    <p class="apoio">O fechamento compara com o extrato de segunda. Congele o plano na aba Planejar semana, ou na Mesa semanal.</p>
  </section>
{:else}
  <div class="kpis">
    <MetricCard
      label="Entregas no prazo"
      value={kpis.prazoPct !== undefined ? `${kpis.prazoPct}%` : '-'}
      detail={`Meta do mês: ${kpis.meta}%`}
      progress={kpis.prazoPct}
      tone={kpis.prazoPct === undefined ? 'brand' : kpis.prazoPct >= kpis.meta ? 'success' : 'danger'}
    />
    <MetricCard
      label="Qualidade real (sem retorno em PR)"
      value={kpis.qualidadeReal !== undefined ? `${kpis.qualidadeReal}%` : '-'}
      detail={`Aparente no painel (AVANT): ${kpis.qualidadeAparente !== undefined ? `${kpis.qualidadeAparente}%` : '-'}. Meta 95%.`}
      progress={kpis.qualidadeReal}
      tone={kpis.qualidadeReal === undefined ? 'brand' : kpis.qualidadeReal >= 95 ? 'success' : 'danger'}
    />
    <MetricCard
      label="Renegociações com 48h"
      value={String(kpis.renegociacoes)}
      detail={kpis.protecaoPct !== undefined ? `${kpis.protecaoPct}% entregues no prazo novo` : 'Nenhuma renegociada já medida'}
    />
    <MetricCard
      label="Diagnóstico de calibração"
      value={calibrar.length ? `${calibrar.length} ${calibrar.length === 1 ? 'motivo repetido' : 'motivos repetidos'}` : 'Sem repetição'}
      detail={calibrar.length ? calibrar.map((c) => NOMES_MOTIVO[c.motivo]).join(', ') : 'Nenhum motivo em 2 semanas seguidas'}
      tone={calibrar.length ? 'warning' : 'success'}
    />
  </div>

  {#if calibrar.length}
    <section class="aviso-calibracao">
      {#each calibrar as c (c.motivo)}<p>{c.recomendacao}</p>{/each}
    </section>
  {/if}

  <section class="bloco">
    <header class="cab">
      <div>
        <h2>Estimado x realizado</h2>
        <p class="apoio">Plano de {semana.slice(8, 10)}/{semana.slice(5, 7)} contra a leitura de {foto ? `${foto.data.slice(8, 10)}/${foto.data.slice(5, 7)}` : '-'}. Marque o retorno em PR e o motivo de cada desvio.</p>
      </div>
      <button type="button" class="ui-button" data-variant="primary" disabled={emitindo} onclick={fecharEEmitir}>{emitindo ? 'Emitindo...' : 'Fechar semana e emitir PDF para a gestão'}</button>
    </header>
    {#if erro}<p class="erro">{erro}</p>{/if}
    <div class="tabela" role="table">
      <div class="th" role="row"><span>Card</span><span>Estimado</span><span>Realizado</span><span>No prazo?</span><span>Voltou em outro PR?</span><span>Motivo do desvio</span></div>
      {#each fechamento.linhas as l (l.codigo)}
        <div class="tr" role="row">
          <span><b class="mono">{l.codigo}</b> {l.titulo}<small>{l.responsavel}</small></span>
          <span class="num">{l.estimado}</span>
          <span class="num">{l.realizado}</span>
          <span><Badge tone={tons[l.noPrazo]}>{NOMES_NO_PRAZO[l.noPrazo]}</Badge></span>
          <span class="alternar" role="group" aria-label="Voltou em outro PR? {l.codigo}">
            <button type="button" aria-pressed={!l.voltouPr} disabled={!l.concluido} onclick={() => anotar(l.codigo, 'voltouPr', false)}>Não</button>
            <button type="button" aria-pressed={!!l.voltouPr} disabled={!l.concluido} onclick={() => anotar(l.codigo, 'voltouPr', true)}>Sim</button>
          </span>
          <span>
            <select class="ui-control" value={l.motivo ?? ''} onchange={(e) => anotar(l.codigo, 'motivo', (e.currentTarget.value || undefined) as MotivoDesvio | undefined)} aria-label="Motivo do desvio de {l.codigo}">
              <option value="">Sem desvio</option>
              {#each Object.entries(NOMES_MOTIVO) as [valor, texto] (valor)}<option value={valor}>{texto}</option>{/each}
            </select>
          </span>
        </div>
      {/each}
    </div>
  </section>
{/if}

<style>
  .bloco, .aviso-calibracao
  {
    display: grid;
    gap: 10px;
    padding: 14px;
    border: 1px solid var(--l-divisor);
    border-radius: var(--raio);
    background: var(--s-painel);
  }
  .aviso-calibracao { border-color: var(--alerta); background: var(--alerta-fundo); }
  .aviso-calibracao p { margin: 0; font-size: 0.84rem; }
  .kpis { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 10px; }
  h2 { margin: 0; font-size: 1rem; }
  .cab { display: flex; flex-wrap: wrap; align-items: end; gap: 10px 16px; }
  .cab > div { flex: 1; min-width: 240px; }
  .apoio { margin: 0; color: var(--t-3); font-size: 0.76rem; }
  .erro { margin: 0; color: var(--erro); font-size: 0.8rem; }
  .num { font-variant-numeric: tabular-nums; }
  .mono { font-family: var(--fonte-mono); }
  .tabela { display: grid; font-size: 0.8rem; }
  .th, .tr
  {
    display: grid;
    grid-template-columns: minmax(200px, 2fr) 130px 140px 160px 110px 170px;
    gap: 8px;
    align-items: center;
    padding: 8px 0;
    border-bottom: 1px solid var(--l-divisor);
  }
  .th { color: var(--t-3); font-size: 0.68rem; text-transform: uppercase; }
  .tr small { display: block; color: var(--t-3); font-size: 0.7rem; }
  .alternar { display: inline-flex; border: 1px solid var(--l-controle); border-radius: var(--raio-controle); overflow: hidden; width: fit-content; }
  .alternar button { min-height: 28px; padding: 0 10px; border: 0; border-radius: 0; background: transparent; color: var(--t-2); font-size: 0.76rem; }
  .alternar button[aria-pressed='true'] { background: var(--marca-suave); color: var(--t-1); }
  .alternar button:disabled { opacity: 0.45; }
  @media (max-width: 1000px)
  {
    .kpis { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    .th { display: none; }
    .tr { grid-template-columns: 1fr 1fr; }
  }
</style>
