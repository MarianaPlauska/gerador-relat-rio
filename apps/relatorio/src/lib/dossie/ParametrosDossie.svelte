<script lang="ts">
  import {
    ROTULOS_REGIME_CALENDARIO,
    type ParametrosSimulacao,
    type RegimeCalendario,
  } from './typesDossie.ts';

  interface Props
  {
    parametros: ParametrosSimulacao;
    dataReferencia: string;
    metricas: string[];
    desabilitado?: boolean;
    aoMudar: (parcial: Partial<ParametrosSimulacao>) => void;
    aoMudarData: (data: string) => void;
  }

  let { parametros, dataReferencia, metricas, desabilitado = false, aoMudar, aoMudarData }: Props = $props();
  let painelAberto = $state(false);

  const RESUMO_RECESSO: Record<RegimeCalendario, string> = {
    recesso_24_31: 'Recesso 24 a 31/12',
    sem_24_25_31: 'Folga 24, 25 e 31/12',
    so_natal: 'Natal 25/12',
    recesso_21_31: 'Recesso 21 a 31/12',
  };
  const dataBr = (iso: string) => iso.length >= 10 ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : iso;
  const resumo = $derived(
    `Base ${dataBr(dataReferencia)} · ${parametros.usarRecessoInformado && parametros.recessoInicio && parametros.recessoFim ? `Recesso ${dataBr(parametros.recessoInicio)} a ${dataBr(parametros.recessoFim)}` : RESUMO_RECESSO[parametros.regime]} · Suporte ${parametros.reservaSuportePct}% · Até ${parametros.limiteSimultaneasPorPessoa} frentes por pessoa · Confiança de ${parametros.metaConfiancaPct ?? 85}%`,
  );

  const REGIMES: RegimeCalendario[] = ['recesso_24_31', 'sem_24_25_31', 'so_natal', 'recesso_21_31'];
  function aoTrocarRegime(evento: Event): void
  {
    const valor = (evento.currentTarget as HTMLSelectElement).value;
    if (valor === 'informado')
    {
      aoMudar({
        usarRecessoInformado: true,
        recessoInicio: parametros.recessoInicio || `${dataReferencia.slice(0, 4)}-12-24`,
        recessoFim: parametros.recessoFim || `${dataReferencia.slice(0, 4)}-12-31`,
      });
      return;
    }
    aoMudar({ regime: valor as RegimeCalendario, usarRecessoInformado: false });
  }

  function aoTrocarReserva(evento: Event): void
  {
    const valor = Number((evento.currentTarget as HTMLInputElement).value);
    if (Number.isFinite(valor)) aoMudar({ reservaSuportePct: valor });
  }

  function aoTrocarWip(evento: Event): void
  {
    const valor = Number((evento.currentTarget as HTMLSelectElement).value);
    if (Number.isInteger(valor) && valor > 0) aoMudar({ limiteSimultaneasPorPessoa: valor });
  }
</script>

<section class="parametros-dossie" aria-label="Parâmetros da simulação">
  <div class="faixa-resumo">
    {#each metricas as metrica (metrica)}<p>{metrica}</p>{/each}
    <button type="button" class="sem-impressao" aria-expanded={painelAberto} onclick={() => (painelAberto = !painelAberto)}>{painelAberto ? 'Fechar ajustes' : 'Ajustar a conta'}</button>
  </div>
  {#if painelAberto}
  <p class="tecnico sem-impressao">{resumo}</p>
  <div class="grade-controles sem-impressao">
    <label class="bloco-controle">
      <span class="rotulo-controle">Data base</span>
      <input class="campo-select" type="date" value={dataReferencia} disabled={desabilitado} onchange={(e) => aoMudarData((e.currentTarget as HTMLInputElement).value)} />
      <span class="efeito">Início da conta da janela.</span>
    </label>

    <label class="bloco-controle largo">
      <span class="rotulo-controle">Recesso</span>
      <select
        class="campo-select"
        value={parametros.usarRecessoInformado ? 'informado' : parametros.regime}
        disabled={desabilitado}
        onchange={aoTrocarRegime}
      >
        {#each REGIMES as regime (regime)}
          <option value={regime}>{ROTULOS_REGIME_CALENDARIO[regime]}</option>
        {/each}
        <option value="informado">Outro período</option>
      </select>
      <span class="efeito">Dias fora do expediente saem do teto.</span>
    </label>

    {#if parametros.usarRecessoInformado}
      <label class="bloco-controle">
        <span class="rotulo-controle">Início</span>
        <input class="campo-select" type="date" value={parametros.recessoInicio ?? ''} disabled={desabilitado} onchange={(e) => aoMudar({ recessoInicio: (e.currentTarget as HTMLInputElement).value, usarRecessoInformado: true })} />
      </label>
      <label class="bloco-controle">
        <span class="rotulo-controle">Fim</span>
        <input class="campo-select" type="date" value={parametros.recessoFim ?? ''} disabled={desabilitado} onchange={(e) => aoMudar({ recessoFim: (e.currentTarget as HTMLInputElement).value, usarRecessoInformado: true })} />
      </label>
    {/if}

    <label class="bloco-controle">
      <span class="rotulo-controle">Reserva para suporte (%)</span>
      <input
        class="campo-select"
        type="number"
        min="15"
        max="40"
        step="1"
        value={parametros.reservaSuportePct}
        disabled={desabilitado}
        oninput={aoTrocarReserva}
      />
      <span class="efeito">Folga guardada para suporte.</span>
    </label>

    <label class="bloco-controle">
      <span class="rotulo-controle">Frentes por pessoa</span>
      <select class="campo-select" value={parametros.limiteSimultaneasPorPessoa} disabled={desabilitado} onchange={aoTrocarWip}>
        {#each [1, 2, 3, 4] as limite (limite)}<option value={limite}>{limite}</option>{/each}
      </select>
      <span class="efeito">Frentes abertas ao mesmo tempo.</span>
    </label>

    <label class="bloco-controle">
      <span class="rotulo-controle">Confiança da conta</span>
      <select class="campo-select" value={parametros.metaConfiancaPct ?? 85} disabled={desabilitado} onchange={(e) => aoMudar({ metaConfiancaPct: Number((e.currentTarget as HTMLSelectElement).value) as 50 | 85 })}>
        <option value="85">85%, com folga</option>
        <option value="50">50%, sem folga</option>
      </select>
      <span class="efeito">Quanto maior, menos entregas cabem.</span>
    </label>
  </div>
  {/if}
</section>

<style>
  .parametros-dossie
  {
    min-width: 0;
  }

  .faixa-resumo
  {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-4) var(--space-24);
    min-height: var(--size-control);
  }

  .faixa-resumo p
  {
    margin: 0;
    min-width: 0;
    font-family: var(--font-ui);
    font-size: var(--font-size-ui);
    font-variant-numeric: tabular-nums;
    color: var(--color-ink);
  }

  .tecnico
  {
    margin: 0 0 var(--space-12);
    color: var(--color-muted);
    font-size: var(--font-size-label);
  }

  .faixa-resumo button
  {
    padding: 0;
    border: 0;
    background: transparent;
    min-height: var(--size-control);
    color: var(--color-muted);
    font-family: var(--font-ui);
    font-size: var(--font-size-label);
    text-decoration: underline;
    text-underline-offset: 3px;
    cursor: pointer;
  }

  .faixa-resumo button:hover { color: var(--color-ink); }
  .faixa-resumo button:focus-visible { outline: 2px solid var(--color-accent); outline-offset: 2px; }

  .grade-controles
  {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-12);
    align-items: start;
  }

  .bloco-controle
  {
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
    min-width: 9.5rem;
    flex: 1 1 9.5rem;
  }

  .bloco-controle.largo
  {
    min-width: 18rem;
    flex: 2 1 18rem;
  }

  .efeito
  {
    font-family: var(--font-ui);
    font-size: var(--font-size-2xs);
    font-weight: 400;
    color: var(--color-muted);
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
    width: 100%;
    height: var(--space-32);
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

  .campo-select:disabled
  {
    opacity: 0.6;
    cursor: not-allowed;
  }

  @media print
  {
    .sem-impressao { display: none; }
  }
</style>
