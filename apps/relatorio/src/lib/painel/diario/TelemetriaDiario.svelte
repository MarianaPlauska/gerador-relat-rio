<script lang="ts">
  import MetricCard from '#lib/ui/MetricCard.svelte';
  import ProgressBar from '#lib/ui/ProgressBar.svelte';
  import { horasTexto, SEM_RESPONSAVEL, type LeituraViva } from './leitura.ts';

  let {
    arquivos,
    conferidos,
    coberturaPct,
    leitura,
  }: {
    arquivos: number;
    conferidos: number;
    coberturaPct: number | null;
    leitura: LeituraViva;
  } = $props();

  const cobertura = $derived(coberturaPct ?? null);
  const conferidosPct = $derived(arquivos ? Math.round((conferidos / arquivos) * 100) : 0);
  const pessoas = $derived(leitura.pessoas.filter((p) => p.id !== SEM_RESPONSAVEL || p.horas > 0 || p.demandas > 0));
  const cargaEquipe = $derived(
    pessoas.length
      ? { horas: leitura.horas, capacidade: leitura.capacidade, pct: leitura.capacidade > 0 ? Math.round((leitura.horas / leitura.capacidade) * 100) : 0 }
      : null,
  );
  const desvios = $derived(leitura.emRisco + leitura.atrasadas);
  const ocupacao = (horas: number, capacidade: number) => capacidade > 0 ? Math.min(100, Math.round((horas / capacidade) * 100)) : (horas > 0 ? 100 : 0);
</script>

<section class="telemetria" aria-label="Telemetria do diário">
  <div class="grade">
    <MetricCard
      label="Cobertura da leitura"
      value={cobertura === null ? '—' : `${cobertura}%`}
      progress={cobertura ?? undefined}
      tone={cobertura !== null && cobertura < 70 ? 'warning' : 'brand'}
      detail={cobertura === null ? 'Cole um print ou CSV para medir' : 'Linhas reconhecidas na captura atual'}
    />
    <MetricCard
      label="Arquivos conferidos"
      value={arquivos ? `${conferidos}/${arquivos}` : '0'}
      progress={arquivos ? conferidosPct : undefined}
      tone={arquivos && conferidos < arquivos ? 'warning' : 'success'}
      detail={arquivos ? 'Arquivos com contexto preenchido' : 'Nenhum arquivo nesta sessão'}
    />
    <MetricCard
      label="Carga da equipe"
      value={cargaEquipe === null ? '—' : `${cargaEquipe.pct}%`}
      progress={cargaEquipe?.pct}
      tone={(cargaEquipe?.pct ?? 0) > 90 ? 'danger' : (cargaEquipe?.pct ?? 0) > 75 ? 'warning' : 'brand'}
      detail={cargaEquipe ? `${horasTexto(cargaEquipe.horas)}h de ${horasTexto(cargaEquipe.capacidade)}h` : 'Sem equipe no projeto'}
    />
    <MetricCard
      label="Desvios reais"
      value={String(desvios)}
      tone={leitura.atrasadas > 0 ? 'danger' : leitura.emRisco > 0 ? 'warning' : 'success'}
      detail={desvios === 0 ? 'Nenhum desvio na leitura' : `${leitura.atrasadas} atrasadas · ${leitura.emRisco} em risco`}
    />
  </div>

  {#if pessoas.length}
    <div class="equipe">
      <h3>Carga por pessoa</h3>
      <ul>
        {#each pessoas as p (p.id)}
          {@const pct = ocupacao(p.horas, p.capacidade)}
          <li>
            <div class="linha">
              <span>{p.nome}</span>
              <span class="maquina">{horasTexto(p.horas)}h / {p.capacidade ? `${horasTexto(p.capacidade)}h` : '—'}</span>
            </div>
            <ProgressBar
              value={pct}
              label={`Carga de ${p.nome}`}
              tone={pct > 90 ? 'danger' : pct > 75 ? 'warning' : 'brand'}
            />
          </li>
        {/each}
      </ul>
    </div>
  {:else}
    <p class="vazio">Sem telemetria de equipe neste projeto.</p>
  {/if}
</section>

<style>
  .telemetria
  {
    display: grid;
    gap: 20px;
  }
  .grade
  {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 10px;
  }
  .equipe
  {
    display: grid;
    gap: 12px;
  }
  h3
  {
    margin: 0;
    color: var(--t-1);
    font-size: var(--font-size-label);
    font-weight: 600;
  }
  ul
  {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: 12px;
  }
  li
  {
    display: grid;
    gap: 6px;
  }
  .linha
  {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 8px;
    color: var(--t-2);
    font-size: var(--font-size-label);
  }
  .maquina
  {
    color: var(--t-3);
    font-family: var(--fonte-mono);
    font-variant-numeric: tabular-nums;
  }
  .vazio
  {
    margin: 0;
    color: var(--t-3);
    font-size: var(--font-size-label);
  }
  @media (width <= 560px)
  {
    .grade
    {
      grid-template-columns: 1fr;
    }
  }
</style>
