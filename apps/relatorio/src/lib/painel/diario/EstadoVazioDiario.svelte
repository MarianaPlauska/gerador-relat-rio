<script lang="ts">
  let { projeto, comBusca = false }: { projeto: string; comBusca?: boolean } = $props();
</script>

<div class="vazio">
  <div class="icone" aria-hidden="true">
    <svg viewBox="0 0 32 32">
      <path d="M8.5 5.5h11l4 4v17h-15zM19.5 5.5v4h4M12.5 15h7M12.5 19h7" />
      <path d="M24 22a5 5 0 1 1-7.5 4.3" class="secundario" />
    </svg>
  </div>
  <strong>{comBusca ? 'Nenhum registro encontrado' : 'O diário está pronto'}</strong>
  <p>
    {comBusca
      ? 'Tente outro termo ou limpe a busca.'
      : `A primeira captura guardada no projeto ${projeto} aparecerá aqui, sem tirar você da entrada.`}
  </p>
</div>

<style>
  .vazio
  {
    min-height: 240px;
    display: grid;
    place-items: center;
    align-content: center;
    gap: 8px;
    padding: 32px 20px;
    border-top: 1px solid var(--l-divisor);
    text-align: center;
  }
  .icone
  {
    width: 48px;
    height: 48px;
    display: grid;
    place-items: center;
    margin-bottom: 4px;
    border: 1px solid var(--l-divisor);
    border-radius: var(--radius-dot);
    background: var(--s-elevada);
    color: var(--t-3);
  }
  svg
  {
    width: 24px;
    height: 24px;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.4;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  .secundario
  {
    opacity: 0.55;
  }
  strong
  {
    font-family: var(--fonte-display);
    font-size: var(--font-size-md);
    font-weight: 500;
  }
  p
  {
    max-width: 34ch;
    margin: 0;
    color: var(--t-3);
    font-size: var(--font-size-ui);
    line-height: 1.5;
  }
</style>
