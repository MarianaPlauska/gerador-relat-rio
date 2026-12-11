<script lang="ts">
  import { somarDias, type LinhaHistorico } from '@supervisao/core';
  import { metaDoMes } from '#lib/governanca.ts';

  let { historico, semana }: { historico: LinhaHistorico[]; semana: string } = $props();

  // a semana que começa em novembro e fecha em dezembro conta no mês da sexta
  const fim = $derived(somarDias(semana, 4));

  const NOMES_MES = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];

  // ciclo do PDI: novembro e dezembro de um ano e janeiro do seguinte
  const meses = $derived.by(() =>
  {
    const ano = Number(semana.slice(0, 4)) - (Number(semana.slice(5, 7)) >= 11 ? 0 : 1);
    return [`${ano}-11`, `${ano}-12`, `${ano + 1}-01`].map((mes) =>
    {
      const medido = historico.filter((h) => h.semana.startsWith(mes) && h.prazoPct !== undefined).at(-1)?.prazoPct;
      const meta = metaDoMes(`${mes}-01`);
      return { mes, nome: NOMES_MES[Number(mes.slice(5, 7)) - 1], meta: mes === fim.slice(0, 7) ? metaDoMes(fim) : meta, medido, atual: fim.startsWith(mes) };
    });
  });
  const qualidade = $derived(historico.filter((h) => h.qualidadePct !== undefined).at(-1)?.qualidadePct);
  const tom = (valor: number | undefined, meta: number) => (valor === undefined ? 'vazio' : valor >= meta ? 'ok' : 'abaixo');
</script>

<div class="pdi" aria-label="Progresso do PDI">
  <span class="rotulo">PDI</span>
  {#each meses as m (m.mes)}
    <div class="marco" class:atual={m.atual} data-tom={tom(m.medido, m.meta)}>
      <span>{m.nome} &ge;{m.meta}%</span>
      <strong>{m.medido !== undefined ? `${m.medido}%` : '-'}</strong>
      <i style:width="{Math.min(100, ((m.medido ?? 0) / m.meta) * 100)}%"></i>
    </div>
  {/each}
  <div class="marco" data-tom={tom(qualidade, 95)}>
    <span>Qualidade &ge;95%</span>
    <strong>{qualidade !== undefined ? `${qualidade}%` : '-'}</strong>
    <i style:width="{Math.min(100, ((qualidade ?? 0) / 95) * 100)}%"></i>
  </div>
</div>

<style>
  .pdi
  {
    display: grid;
    grid-template-columns: auto repeat(4, minmax(0, 1fr));
    align-items: center;
    gap: 8px;
    padding: 10px 12px;
    border: 1px solid var(--l-divisor);
    border-radius: var(--raio);
    background: var(--s-painel);
  }
  .rotulo { color: var(--t-3); font-size: var(--font-size-2xs); letter-spacing: 0.06em; text-transform: uppercase; }
  .marco
  {
    position: relative;
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 8px;
    padding: 6px 8px 9px;
    border-radius: var(--raio-pequeno);
    background: var(--s-elevada);
    overflow: hidden;
  }
  .marco.atual { outline: 1px solid var(--marca); }
  .marco span { color: var(--t-2); font-size: var(--font-size-sm); }
  .marco strong { font-family: var(--fonte-mono); font-size: var(--font-size-label); font-variant-numeric: tabular-nums; }
  .marco i { position: absolute; left: 0; bottom: 0; height: 3px; background: var(--l-forte); }
  .marco[data-tom='ok'] i { background: var(--marca); }
  .marco[data-tom='abaixo'] i { background: var(--alerta); }
  .marco[data-tom='abaixo'] strong { color: var(--alerta); }
  @media (width <= 760px)
  {
    .pdi { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    .rotulo { grid-column: 1 / -1; }
  }
</style>
