<script lang="ts">
  import {
    ROTULOS_REGIME_CALENDARIO,
    type FatorMargemDossie,
    type ParametrosSimulacao,
    type RegimeCalendario,
  } from './typesDossie.ts';

  interface Props
  {
    parametros: ParametrosSimulacao;
    desabilitado?: boolean;
    aoMudar: (parcial: Partial<ParametrosSimulacao>) => void;
  }

  let { parametros, desabilitado = false, aoMudar }: Props = $props();

  const REGIMES: RegimeCalendario[] = ['recesso_24_31', 'sem_24_25_31', 'so_natal', 'recesso_21_31'];
  const LIMITES_PESSOA = [1, 2, 3, 4] as const;
  const FATORES_MARGEM: Array<{ valor: FatorMargemDossie; rotulo: string }> = [
    { valor: 2.5, rotulo: 'Conservadora (2,5x)' },
    { valor: 1.8, rotulo: 'Moderada (1,8x)' },
    { valor: 1, rotulo: 'Justa (1x)' },
  ];

  function aoTrocarRegime(evento: Event): void
  {
    const valor = (evento.currentTarget as HTMLSelectElement).value as RegimeCalendario;
    aoMudar({ regime: valor });
  }

  function aoTrocarFeriadoRj(evento: Event): void
  {
    const marcado = (evento.currentTarget as HTMLInputElement).checked;
    aoMudar({ incluirFeriadoRj: marcado });
  }

  function aoTrocarReserva(evento: Event): void
  {
    const valor = Number((evento.currentTarget as HTMLInputElement).value);
    if (Number.isFinite(valor)) aoMudar({ reservaSuportePct: valor });
  }
</script>

<section class="parametros-dossie sem-impressao" aria-label="Parâmetros de simulação do dossiê">
  <div class="grade-controles">
    <div class="bloco-controle">
      <label class="rotulo-controle" for="dossie-regime-calendario">Calendário de fim de ano</label>
      <select
        id="dossie-regime-calendario"
        class="campo-select"
        value={parametros.regime}
        disabled={desabilitado}
        onchange={aoTrocarRegime}
      >
        {#each REGIMES as regime (regime)}
          <option value={regime}>{ROTULOS_REGIME_CALENDARIO[regime]}</option>
        {/each}
      </select>
      <label class="check-rj">
        <input
          type="checkbox"
          checked={parametros.incluirFeriadoRj}
          disabled={desabilitado}
          onchange={aoTrocarFeriadoRj}
        />
        <span>Considerar feriado RJ (20/01)</span>
      </label>
    </div>

    <div class="bloco-controle">
      <div class="topo-slider">
        <label class="rotulo-controle" for="dossie-reserva-suporte">Reserva para suporte e imprevistos</label>
        <span class="valor-destaque">{parametros.reservaSuportePct}%</span>
      </div>
      <input
        id="dossie-reserva-suporte"
        class="campo-range"
        type="range"
        min="15"
        max="45"
        step="5"
        value={parametros.reservaSuportePct}
        disabled={desabilitado}
        oninput={aoTrocarReserva}
      />
      <div class="escala-slider">
        <span>15%</span>
        <span>30% (padrão)</span>
        <span>45%</span>
      </div>
    </div>

    <div class="bloco-controle">
      <span class="rotulo-controle">Tarefas ao mesmo tempo por pessoa</span>
      <div class="grupo-botoes" role="group" aria-label="Tarefas ao mesmo tempo por pessoa">
        {#each LIMITES_PESSOA as limite (limite)}
          <button
            type="button"
            class="opcao-btn"
            class:ativa={parametros.limiteSimultaneasPorPessoa === limite}
            disabled={desabilitado}
            onclick={() => aoMudar({ limiteSimultaneasPorPessoa: limite })}
          >
            {limite === 2 ? '2 (rec.)' : limite}
          </button>
        {/each}
      </div>
    </div>

    <div class="bloco-controle">
      <span class="rotulo-controle">Margem para imprevistos nas estimativas</span>
      <div class="grupo-botoes" role="group" aria-label="Margem para imprevistos nas estimativas">
        {#each FATORES_MARGEM as opcao (opcao.valor)}
          <button
            type="button"
            class="opcao-btn"
            class:ativa={parametros.fatorMargem === opcao.valor}
            disabled={desabilitado}
            onclick={() => aoMudar({ fatorMargem: opcao.valor })}
          >
            {opcao.rotulo}
          </button>
        {/each}
      </div>
    </div>
  </div>
</section>

<style>
  .parametros-dossie
  {
    background: var(--color-surface);
    border: 1px solid var(--color-line);
    border-radius: var(--radius-panel);
    padding: var(--space-16);
  }

  .grade-controles
  {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
    gap: var(--space-16);
    align-items: start;
  }

  .bloco-controle
  {
    display: flex;
    flex-direction: column;
    gap: var(--space-8);
    min-width: 0;
  }

  .rotulo-controle
  {
    font-family: var(--font-ui);
    font-size: var(--font-size-xs);
    font-weight: 600;
    color: var(--color-muted);
    letter-spacing: 0.01em;
  }

  .campo-select
  {
    height: var(--size-control);
    padding: 0 var(--space-8);
    background: var(--color-field);
    color: var(--color-ink);
    border: 1px solid var(--color-line-strong);
    border-radius: var(--radius-control);
    font-family: var(--font-ui);
    font-size: var(--font-size-label);
  }

  .campo-select:focus-visible
  {
    outline: none;
    box-shadow: var(--shadow-focus);
  }

  .check-rj
  {
    display: inline-flex;
    align-items: center;
    gap: var(--space-8);
    font-family: var(--font-ui);
    font-size: var(--font-size-xs);
    color: var(--color-muted);
    cursor: pointer;
  }

  .topo-slider
  {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    gap: var(--space-8);
  }

  .valor-destaque
  {
    font-family: var(--font-mono);
    font-size: var(--font-size-sm);
    font-weight: 600;
    color: var(--color-ink);
    font-variant-numeric: tabular-nums;
  }

  .campo-range
  {
    width: 100%;
    accent-color: var(--color-accent);
    cursor: pointer;
  }

  .escala-slider
  {
    display: flex;
    justify-content: space-between;
    font-family: var(--font-mono);
    font-size: var(--font-size-2xs);
    color: var(--color-muted);
    font-variant-numeric: tabular-nums;
  }

  .grupo-botoes
  {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-4);
  }

  .opcao-btn
  {
    flex: 1 1 auto;
    min-height: var(--size-control);
    padding: var(--space-4) var(--space-8);
    background: var(--color-field);
    color: var(--color-ink);
    border: 1px solid var(--color-line-strong);
    border-radius: var(--radius-control);
    font-family: var(--font-ui);
    font-size: var(--font-size-xs);
    font-weight: 500;
    font-variant-numeric: tabular-nums;
    cursor: pointer;
    transition: background var(--motion-fast) var(--motion-ease), border-color var(--motion-fast) var(--motion-ease);
  }

  .opcao-btn:hover:not(:disabled)
  {
    background: var(--color-hover);
  }

  .opcao-btn.ativa
  {
    background: var(--marca-suave);
    border-color: var(--color-accent);
    color: var(--color-ink);
    font-weight: 600;
  }

  .opcao-btn:focus-visible
  {
    outline: none;
    box-shadow: var(--shadow-focus);
  }

  .opcao-btn:disabled,
  .campo-select:disabled,
  .campo-range:disabled
  {
    opacity: 0.6;
    cursor: not-allowed;
  }

  @media print
  {
    .parametros-dossie
    {
      display: none;
    }
  }
</style>
