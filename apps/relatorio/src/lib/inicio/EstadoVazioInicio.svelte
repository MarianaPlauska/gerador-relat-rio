<script lang="ts">
  let { projeto }: { projeto: string } = $props();
</script>

<section class="vazio">
  <svg class="marca" width="28" height="28" viewBox="0 0 32 32" aria-hidden="true">
    <circle cx="16" cy="16" r="10" fill="none" stroke="currentColor" stroke-width="1.5" />
    <circle cx="16" cy="16" r="2.2" fill="currentColor" />
  </svg>
  <div class="texto">
    <h2>Sem leitura de <span class="maquina">{projeto}</span></h2>
    <p>A posição, o período e o desvio aparecem quando o primeiro print ou CSV entra no diário.</p>
  </div>
  <a href="/painel" class="botao principal">Abrir diário do painel</a>
</section>

<style>
  .vazio
  {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) auto;
    align-items: center;
    gap: 16px;
    padding: 16px 20px;
    background: var(--s-painel);
    border: 1px solid var(--l-divisor);
    border-radius: var(--raio);
  }
  .marca
  {
    color: var(--t-2);
  }
  .texto
  {
    min-width: 0;
  }
  h2
  {
    margin: 0 0 4px;
    font-size: var(--font-size-md);
    font-weight: 600;
  }
  p
  {
    margin: 0;
    color: var(--t-2);
    font-size: var(--font-size-label);
  }
  a
  {
    text-decoration: none;
    white-space: nowrap;
  }
  @media (width <= 720px)
  {
    .vazio
    {
      grid-template-columns: auto minmax(0, 1fr);
    }
    a
    {
      grid-column: 1 / -1;
      justify-self: start;
    }
  }
</style>
