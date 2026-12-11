<script lang="ts">
  let {
    rotulo,
    conta,
    termos,
  }: {
    rotulo: string;
    conta: string;
    termos: { nome: string; valor: string; definicao: string }[];
  } = $props();

  const uid = $props.id();
  let aberto = $state(false);
  let raiz = $state<HTMLSpanElement>();

  function fecharFora(evento: MouseEvent)
  {
    if (aberto && raiz && !raiz.contains(evento.target as Node)) aberto = false;
  }
</script>

<svelte:window onclick={fecharFora} onkeydown={(evento) => { if (evento.key === 'Escape') aberto = false; }} />

<span class="ajuda" bind:this={raiz}>
  <button
    type="button"
    data-primitive
    class="gatilho"
    aria-label={rotulo}
    aria-expanded={aberto}
    aria-controls={uid}
    onclick={() => (aberto = !aberto)}
  >?</button>
  {#if aberto}
    <div class="painel" id={uid} role="region" aria-label={rotulo}>
      <p class="conta">{conta}</p>
      <dl>
        {#each termos as termo (termo.nome)}
          <div class="termo">
            <dt>{termo.nome}</dt>
            <dd><strong>{termo.valor}</strong> {termo.definicao}</dd>
          </div>
        {/each}
      </dl>
    </div>
  {/if}
</span>

<style>
  .ajuda
  {
    position: relative;
    display: inline-flex;
  }
  .gatilho
  {
    display: inline-grid;
    place-items: center;
    width: var(--space-16);
    height: var(--space-16);
    padding: 0;
    border: 0;
    border-radius: var(--radius-dot);
    background: var(--color-hover);
    color: var(--color-muted);
    font-family: var(--font-ui);
    font-size: var(--font-size-2xs);
    font-weight: 600;
    line-height: 1;
    cursor: pointer;
  }
  .gatilho:hover,
  .gatilho[aria-expanded='true']
  {
    background: var(--color-line-strong);
    color: var(--color-ink);
  }
  .gatilho:focus-visible
  {
    outline: 2px solid var(--color-accent);
    outline-offset: 2px;
  }
  .painel
  {
    position: absolute;
    top: calc(100% + var(--space-8));
    right: 0;
    z-index: var(--z-status);
    display: grid;
    gap: var(--space-8);
    width: min(24rem, 80vw);
    padding: var(--space-12);
    border: 1px solid var(--color-line-strong);
    border-radius: var(--radius-panel);
    background: var(--color-surface);
    box-shadow: var(--sombra-flutuante);
    text-align: left;
  }
  .conta
  {
    margin: 0;
    color: var(--color-ink);
    font-family: var(--font-mono);
    font-size: var(--font-size-xs);
    line-height: 1.5;
  }
  dl
  {
    display: grid;
    gap: var(--space-4);
    margin: 0;
    padding-top: var(--space-8);
    border-top: 1px solid var(--color-line);
  }
  .termo
  {
    display: grid;
    grid-template-columns: minmax(6rem, max-content) 1fr;
    gap: var(--space-8);
    font-family: var(--font-ui);
    font-size: var(--font-size-xs);
    line-height: 1.4;
  }
  dt
  {
    color: var(--color-ink);
    font-weight: 600;
  }
  dd
  {
    margin: 0;
    color: var(--color-muted);
  }
  dd strong
  {
    color: var(--color-ink);
    font-family: var(--font-mono);
    font-weight: 500;
    font-variant-numeric: tabular-nums;
  }
</style>
