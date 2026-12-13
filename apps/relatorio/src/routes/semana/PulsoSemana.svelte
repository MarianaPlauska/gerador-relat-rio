<script lang="ts">
  import type { AnaliseSemanal, SinalSemana } from '#lib/semana/analiseSemanal.ts';

  let { analise }: { analise: AnaliseSemanal } = $props();

  let foco = $state<SinalSemana | 'problemas'>('problemas');

  const sinais: { id: SinalSemana; rotulo: string }[] = [
    { id: 'no_trilho', rotulo: 'Fechou / No trilho' },
    { id: 'travado', rotulo: 'Travado por fora' },
    { id: 'estagnacao', rotulo: 'Alerta de estagnação' },
    { id: 'fora_do_plano', rotulo: 'Entrou fora do plano' },
  ];

  const lista = $derived(
    foco === 'problemas'
      ? analise.itens.filter((item) => item.sinal === 'estagnacao' || item.sinal === 'travado')
      : analise.itens.filter((item) => item.sinal === foco),
  );
  const visiveis = $derived(lista.slice(0, 8));

  function alternar(sinal: SinalSemana)
  {
    foco = foco === sinal ? 'problemas' : sinal;
  }
</script>

<section class="pulso" aria-label="Pulso da semana">
  <div class="termometro">
    <p class="chance" class:baixa={analise.chanceFecharPct < 50} class:media={analise.chanceFecharPct >= 50 && analise.chanceFecharPct < 75}>
      {analise.chanceFecharPct}% de chance de fechar a semana
    </p>
    <progress value={analise.chanceFecharPct} max="100" aria-label="Chance de fechar a semana"></progress>
    <p class="resto">
      Restam {analise.entregasAbertas} {analise.entregasAbertas === 1 ? 'entrega' : 'entregas'} em {analise.diasUteisRestantes} d.u.
      <span class="selo">{analise.cobertura.selo}</span>
    </p>
  </div>
  <div class="contadores" role="group" aria-label="Sinais da semana">
    {#each sinais as sinal (sinal.id)}
      <button type="button" class:ativo={foco === sinal.id} aria-pressed={foco === sinal.id} onclick={() => alternar(sinal.id)}>
        <strong>{analise.contagens[sinal.id]}</strong>
        <span>{sinal.rotulo}</span>
      </button>
    {/each}
  </div>
  {#if visiveis.length}
    <ul>
      {#each visiveis as item (item.codigo)}
        <li>
          <code>{item.codigo}</code>
          <span>{item.titulo}</span>
          <em>{item.motivo}</em>
        </li>
      {/each}
    </ul>
    {#if lista.length > visiveis.length}
      <p class="resto">+ {lista.length - visiveis.length}</p>
    {/if}
  {:else}
    <p class="resto">Nenhum alerta de estagnação nem bloqueio externo.</p>
  {/if}
</section>

<style>
  @layer routes {
    .pulso
    {
      display: grid;
      gap: var(--space-8);
      padding-bottom: var(--space-12);
      border-bottom: 1px solid var(--color-line);
      color: var(--color-ink);
      font-family: var(--font-ui);
      font-size: var(--font-size-ui);
    }
    .termometro
    {
      display: grid;
      gap: var(--space-4);
    }
    .chance, .resto
    {
      margin: 0;
    }
    .chance
    {
      font-family: var(--font-mono);
      font-size: var(--font-size-label);
      font-weight: 600;
      color: var(--color-ok);
    }
    .chance.media { color: var(--color-warn); }
    .chance.baixa { color: var(--color-danger); }
    progress
    {
      width: 100%;
      height: var(--space-8);
      appearance: none;
      border: 0;
      background: var(--color-hover);
    }
    progress::-webkit-progress-bar { background: var(--color-hover); }
    progress::-webkit-progress-value { background: var(--color-ok); }
    progress::-moz-progress-bar { background: var(--color-ok); }
    .chance.media + progress::-webkit-progress-value,
    .chance.media + progress::-moz-progress-bar { background: var(--color-warn); }
    .chance.baixa + progress::-webkit-progress-value,
    .chance.baixa + progress::-moz-progress-bar { background: var(--color-danger); }
    .resto
    {
      color: var(--color-muted);
      font-size: var(--font-size-xs);
    }
    .selo
    {
      margin-left: var(--space-8);
      font-family: var(--font-mono);
    }
    .contadores
    {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      border-top: 1px solid var(--color-line);
      border-bottom: 1px solid var(--color-line);
    }
    .contadores button
    {
      display: grid;
      gap: var(--space-4);
      padding: var(--space-8);
      border: 0;
      border-right: 1px solid var(--color-line);
      background: transparent;
      color: var(--color-ink);
      text-align: left;
      cursor: pointer;
    }
    .contadores button:last-child { border-right: 0; }
    .contadores button.ativo { background: var(--color-hover); }
    .contadores strong
    {
      font-family: var(--font-mono);
      font-size: var(--font-size-lg);
      font-weight: 600;
    }
    .contadores span
    {
      color: var(--color-muted);
      font-size: var(--font-size-xs);
    }
    ul
    {
      display: grid;
      gap: var(--space-4);
      margin: 0;
      padding: 0;
      list-style: none;
    }
    li
    {
      display: grid;
      grid-template-columns: auto minmax(8rem, 14rem) minmax(0, 1fr);
      gap: var(--space-8);
      align-items: baseline;
      min-width: 0;
    }
    code
    {
      font-family: var(--font-mono);
      font-size: var(--font-size-xs);
    }
    em
    {
      overflow: hidden;
      color: var(--color-muted);
      font-size: var(--font-size-xs);
      font-style: normal;
      white-space: nowrap;
      text-overflow: ellipsis;
    }
    .pulso :global(:focus-visible)
    {
      outline: 2px solid var(--color-accent);
      outline-offset: 2px;
    }
    @media (width <= 760px)
    {
      .contadores { grid-template-columns: repeat(2, minmax(0, 1fr)); }
      .contadores button:nth-child(2) { border-right: 0; }
      li { grid-template-columns: auto minmax(0, 1fr); }
      em { grid-column: 1 / -1; }
    }
  }
</style>
