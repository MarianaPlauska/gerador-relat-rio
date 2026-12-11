<script lang="ts">
  import { horasTexto, SEM_RESPONSAVEL, tomDaPessoa, type LeituraViva } from './leitura.ts';

  let { leitura }: { leitura: LeituraViva } = $props();

  const pessoas = $derived(leitura.pessoas.filter((p) => p.id !== SEM_RESPONSAVEL || p.horas > 0 || p.demandas > 0));
  const eixo = (horas: number, capacidade: number) => Math.max(horas, capacidade, 1);
  const tom = (horas: number, capacidade: number) =>
  {
    if (capacidade <= 0) return horas > 0 ? 'danger' : 'brand';
    const pct = (horas / capacidade) * 100;
    if (pct > 90) return 'danger';
    if (pct > 75) return 'warning';
    return 'brand';
  };
</script>

<section class="grafico" aria-label="Gráfico de esforço da leitura">
  <header>
    <h3>Esforço da semana</h3>
    <p>
      {#if leitura.demandas}
        {horasTexto(leitura.horas)}h de {horasTexto(leitura.capacidade)}h · {leitura.demandas} {leitura.demandas === 1 ? 'demanda' : 'demandas'}
      {:else}
        Sem demandas nesta leitura
      {/if}
    </p>
  </header>

  {#if !leitura.demandas}
    <p class="vazio">Quando você mudar responsável ou horas à esquerda, o gráfico acompanha.</p>
  {:else}
    <p class="legenda"><i></i> Esforço <i class="limite"></i> Capacidade</p>
    <div class="colunas" role="list">
      {#each pessoas as pessoa, i (pessoa.id)}
        {@const topo = eixo(pessoa.horas, pessoa.capacidade)}
        <div class="coluna" role="listitem">
          <span class="valor">{horasTexto(pessoa.horas)}h</span>
          <div class="eixo" aria-hidden="true">
            {#if pessoa.capacidade > 0}
              <span class="marca" style:bottom={`${(pessoa.capacidade / topo) * 100}%`}></span>
            {/if}
            <span
              class="barra"
              data-tone={tom(pessoa.horas, pessoa.capacidade)}
              style:height={`${(pessoa.horas / topo) * 100}%`}
              style:background={tom(pessoa.horas, pessoa.capacidade) === 'brand' ? tomDaPessoa(i) : null}
            ></span>
          </div>
          <span class="nome">{pessoa.nome.split(' ')[0]}</span>
          <span class="cap">{pessoa.capacidade ? `${horasTexto(pessoa.capacidade)}h` : 'sem carga'}</span>
        </div>
      {/each}
    </div>

    <h3>Ritmo</h3>
    <ul>
      {#each pessoas.filter((p) => p.demandas > 0) as pessoa, i (pessoa.id)}
        <li>
          <span class="quem"><i style:background={tomDaPessoa(i)}></i>{pessoa.nome.split(' ')[0]}</span>
          <span class="pilha" aria-hidden="true">
            {#if pessoa.noRitmo}<span class="ok" style:flex={pessoa.noRitmo}></span>{/if}
            {#if pessoa.emRisco}<span class="risco" style:flex={pessoa.emRisco}></span>{/if}
            {#if pessoa.atrasadas}<span class="atraso" style:flex={pessoa.atrasadas}></span>{/if}
          </span>
          <span class="nums">{pessoa.noRitmo} no ritmo · {pessoa.emRisco} em risco · {pessoa.atrasadas} atrasadas</span>
        </li>
      {/each}
    </ul>
  {/if}
</section>

<style>
  .grafico { display: grid; gap: 14px; }
  header { display: grid; gap: 2px; }
  h3 { margin: 0; color: var(--t-1); font-size: var(--font-size-label); font-weight: 600; }
  p { margin: 0; color: var(--t-3); font-size: var(--font-size-ui); }
  .legenda { display: flex; align-items: center; gap: 6px; }
  .legenda i, .quem i
  {
    width: 10px;
    height: 10px;
    border-radius: var(--radius-xs);
    background: var(--marca);
  }
  .legenda .limite
  {
    width: 14px;
    height: 0;
    border-radius: 0;
    border-top: 2px dashed var(--t-2);
    background: transparent;
  }
  .colunas
  {
    display: flex;
    align-items: end;
    gap: 10px;
    min-height: 196px;
  }
  .coluna
  {
    flex: 1;
    min-width: 0;
    display: grid;
    justify-items: center;
    gap: 6px;
  }
  .eixo
  {
    position: relative;
    width: 100%;
    max-width: 48px;
    height: 140px;
    display: flex;
    align-items: end;
    border-radius: var(--radius-control) var(--radius-control) 0 0;
    background: var(--s-hover);
  }
  .barra
  {
    width: 100%;
    border-radius: var(--radius-control) var(--radius-control) 0 0;
    background: var(--marca);
    transition: height var(--motion-normal) var(--motion-ease);
  }
  .barra[data-tone='warning'] { background: var(--alerta); }
  .barra[data-tone='danger'] { background: var(--erro); }
  .marca
  {
    position: absolute;
    left: -4px;
    right: -4px;
    height: 0;
    border-top: 2px dashed var(--t-2);
  }
  .valor, .cap, .nums
  {
    color: var(--t-3);
    font-family: var(--fonte-mono);
    font-size: var(--font-size-2xs);
    font-variant-numeric: tabular-nums;
  }
  .nome, .quem { color: var(--t-2); font-size: var(--font-size-sm); }
  .nome, .cap { max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  ul { list-style: none; margin: 0; padding: 0; display: grid; gap: 10px; }
  li { display: grid; gap: 4px; }
  .quem { display: flex; align-items: center; gap: 6px; }
  .pilha { display: flex; height: 8px; overflow: hidden; border-radius: var(--radius-pill); background: var(--s-hover); }
  .ok { background: var(--ok); }
  .risco { background: var(--alerta); }
  .atraso { background: var(--erro); }
  .vazio { color: var(--t-3); font-size: var(--font-size-label); }
</style>
