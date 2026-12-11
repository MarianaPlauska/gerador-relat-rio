<script lang="ts">
  import {
    atualizarBetaBinomial,
    atualizarGammaPoisson,
    auditarLeiDeLittle,
    calcularCurvaFila,
    compararEmpiricoBayesiano,
    compararFluxos,
    ESTADOS_TRANSIENTES,
    REFERENCIA_DEV_KITU as REF,
  } from '../inteligencia/index.ts';
  import { contarDiasUteisDossie } from './parserAvantExpandido.ts';
  import { janelasDasOndas, resumirOndas } from './pdfVetorial/ondas.ts';
  import type { DossieVivo } from './typesDossie.ts';

  let { dossie }: { dossie: DossieVivo } = $props();

  const fmt = (n: number, casas = 1) => n.toLocaleString('pt-BR', { maximumFractionDigits: casas, minimumFractionDigits: casas });
  const pct = (n: number) => `${fmt(n * 100)}%`;

  const abertos = $derived(Object.values(dossie.itens).filter((i) => i.onda !== 'pausado_p2'));
  const idades = $derived(
    abertos.filter((i) => i.inicio && i.inicio <= dossie.dataReferencia)
      .map((i) => contarDiasUteisDossie(i.inicio!, dossie.dataReferencia, { incluirFeriadoRj: dossie.parametros.incluirFeriadoRj })),
  );
  const suporte = $derived(abertos.filter((i) => /suporte/i.test(i.modulo)).length);
  const little = $derived(auditarLeiDeLittle({
    chegadasPorSemana: REF.chegadasPorSemana,
    saidasPorSemana: REF.saidasPorSemana,
    encerrados: REF.encerrados,
    cancelados: REF.cancelados,
    wipPorJanela: [...REF.wipPorJanela],
    idadesWipDias: idades,
    p85IdadeHistoricaDias: REF.p85IdadeDias,
    classesServico: [
      { nome: 'Suporte Kitu', p50Horas: REF.p50HorasSuporte, itensNaFila: suporte },
      { nome: 'Kitu Sistema', p50Horas: REF.p50HorasSistema, itensNaFila: abertos.length - suporte },
    ],
    filaSegmentada: false,
  }));
  const fonteDaPremissa: Record<string, string> = { P1: 'referência', P2: 'referência', P3: 'referência', P4: 'dossiê', P5: 'dossiê' };

  const markov = compararFluxos();
  const fila = calcularCurvaFila();

  const gamma = atualizarGammaPoisson(REF.priorGamma.alfa, REF.priorGamma.beta, [...REF.entregasSemanais]);
  const beta = atualizarBetaBinomial(REF.priorBeta.a, REF.priorBeta.b, REF.retornosRetrabalho, REF.entregasAuditadas, REF.qualidadeAparente);
  const dezembro = $derived(resumirOndas(dossie).find((r) => r.onda === 'DEZ')!);
  const diasDez = $derived(janelasDasOndas(dossie).DEZ.diasUteis);
  const comparativo = $derived(compararEmpiricoBayesiano([...REF.entregasSemanais], gamma, diasDez, Math.max(1, dezembro.itens.length)));
</script>

<div class="auditoria">
  <p class="nota">
    Camada técnica. Números marcados como referência vêm da base DEV/KITU de {REF.posicao.split('-').reverse().join('/')}
    até o OrbisOS acumular histórico próprio; os marcados como dossiê são calculados agora.
  </p>

  <section>
    <h3>Lei de Little: estabilidade {little.scoreEstabilidade}/5</h3>
    <p class="nota">
      {little.bloquearPrevisaoLinear
        ? 'Abaixo de 4/5: a previsão por data única fica bloqueada e valem os modelos de Markov, fila e Monte Carlo.'
        : 'Fluxo estável: a previsão linear pode ser usada.'}
    </p>
    <table>
      <thead><tr><th>Premissa</th><th>Medido</th><th>Limite</th><th>Fonte</th><th>Status</th></tr></thead>
      <tbody>
        {#each little.premissas as p (p.id)}
          <tr>
            <td><strong>{p.id}</strong> {p.titulo}<br /><span class="nota">{p.detalhe}</span></td>
            <td class="num">{fmt(p.medido)}{p.unidade === '%' ? '%' : 'x'}</td>
            <td class="num">{fmt(p.limiar)}{p.unidade === '%' ? '%' : 'x'}</td>
            <td>{fonteDaPremissa[p.id]}</td>
            <td class:ok={p.atendida} class:risco={!p.atendida}>{p.atendida ? 'Atendida' : 'Violada'}</td>
          </tr>
        {/each}
      </tbody>
    </table>
  </section>

  <section>
    <h3>Markov absorvente: dias úteis até concluir</h3>
    <p class="nota">N = (I - Q)^-1, t = N·1, desvio = raiz((2N - I)t - t²). Matrizes de referência até haver log diário de transições.</p>
    <table>
      <thead><tr><th>Estado</th><th>Fluxo atual</th><th>Controlado (até 2 por pessoa)</th><th>Redução</th><th>Chance de concluir</th></tr></thead>
      <tbody>
        {#each ESTADOS_TRANSIENTES as estado, i (estado)}
          <tr>
            <td>{estado}</td>
            <td class="num">{fmt(markov.atual.tempoEsperado[i]!)} (± {fmt(markov.atual.desvioPadrao[i]!)})</td>
            <td class="num">{fmt(markov.controlado.tempoEsperado[i]!)} (± {fmt(markov.controlado.desvioPadrao[i]!)})</td>
            <td class="num ok">{fmt(markov.reducaoPct[i]!)}%</td>
            <td class="num">{pct(markov.atual.B[i]![0]!)}</td>
          </tr>
        {/each}
      </tbody>
    </table>
  </section>

  <section>
    <h3>Fila M/G/1 com interrupção de suporte</h3>
    <p class="nota">Suporte interrompe evolução; cada interrupção custa 27 min de retomada. Inflexão a partir de 6 chamados por semana por pessoa.</p>
    <table>
      <thead><tr><th>Chamados/sem</th><th>Ocupação</th><th>Prazo de uma evolução</th><th>Perda de contexto</th></tr></thead>
      <tbody>
        {#each fila as p (p.chamadosSemana)}
          <tr class:inflexao={p.pontoInflexao}>
            <td class="num">{p.chamadosSemana}</td>
            <td class="num">{fmt(p.rhoTotal * 100)}%</td>
            <td class="num" class:risco={p.pontoInflexao}>{p.instavel ? 'instável' : `${fmt(p.tempoSistemaDiasUteis)} d.u.`}</td>
            <td class="num">{fmt(p.perdaContextoHorasSemana)} h/sem</td>
          </tr>
        {/each}
      </tbody>
    </table>
  </section>

  <section>
    <h3>Empírico x bayesiano</h3>
    <dl>
      <dt>Ritmo de entregas (Gamma-Poisson)</dt>
      <dd>Gamma({gamma.alfa}, {gamma.beta}): média {fmt(gamma.media, 2)} por semana, IC 90% de {fmt(gamma.ic90[0], 2)} a {fmt(gamma.ic90[1], 2)} (referência)</dd>
      <dt>Dezembro: {dezembro.itens.length} demandas em {diasDez} dias úteis</dt>
      <dd>
        Teto com 85% de confiança: {comparativo.p85Empirico} pelo histórico puro, {comparativo.p85Bayesiano} pelo bayesiano.
        Chance de entregar tudo: {comparativo.empiricoPct}% x {comparativo.bayesianoPct}%.
      </dd>
      <dt>Retrabalho real (Beta-Binomial)</dt>
      <dd>
        Beta({beta.a}, {beta.b}): {pct(beta.taxaMedia)} de retrabalho (IC 90% de {pct(beta.ic90[0])} a {pct(beta.ic90[1])}).
        Qualidade real {pct(beta.qualidadeReal)} contra {pct(beta.qualidadeAparente)} aparente no painel (referência).
      </dd>
    </dl>
  </section>
</div>

<style>
  .auditoria
  {
    display: flex;
    flex-direction: column;
    gap: var(--space-24);
    font-family: var(--font-ui);
    font-size: var(--font-size-xs);
    color: var(--color-ink);
  }

  section
  {
    display: flex;
    flex-direction: column;
    gap: var(--space-8);
  }

  h3
  {
    margin: 0;
    font-family: var(--font-display);
    font-size: var(--font-size-md);
  }

  .nota
  {
    margin: 0;
    color: var(--color-muted);
    font-size: var(--font-size-2xs);
  }

  table
  {
    width: 100%;
    border-collapse: collapse;
    font-size: var(--font-size-2xs);
  }

  th,
  td
  {
    padding: var(--space-4) var(--space-8);
    text-align: left;
    vertical-align: top;
    border-bottom: 1px solid var(--color-line);
  }

  th
  {
    color: var(--color-muted);
    font-weight: 600;
    font-size: var(--font-size-2xs);
  }

  .num
  {
    font-family: var(--font-mono);
    font-size: var(--font-size-2xs);
    font-variant-numeric: tabular-nums;
  }

  tr.inflexao
  {
    background: var(--color-hover);
  }

  .ok
  {
    color: var(--color-ok);
  }

  .risco
  {
    color: var(--color-danger);
  }

  dl
  {
    margin: 0;
  }

  dt
  {
    font-weight: 600;
  }

  dd
  {
    margin: 0 0 var(--space-8);
    color: var(--color-muted);
  }
</style>
