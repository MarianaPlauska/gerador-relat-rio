<script lang="ts">
  import { carga, contraste, linhas, type Modo } from './paleta.ts';

  let { modo }: { modo: Modo } = $props();
  const pares = $derived(contraste[modo].radar);
</script>

<article class="carta" data-modo={modo}>
  <header>
    <p class="olho">T3, cartografia de radar</p>
    <p class="wordmark">OrbisOS</p>
    <p class="sub">Projeto KITU, semana de 30/11 a 04/12</p>
  </header>

  <section class="capa" aria-label="Modo expressivo">
    <h2>Desvio em relação ao extrato</h2>
    <p>O símbolo oficial ainda não foi escolhido. Os três candidatos estão abaixo desta leitura.</p>
  </section>

  <section class="amostras" aria-label="Paleta e contraste">
    {#each pares as par, i (par.nome)}
      <p data-swatch={i}>
        <i></i>
        <span>{par.nome}</span>
        <code>{par.oklch}</code>
        <b>{par.razao} {par.nivel}</b>
        <small>contra {par.contra}</small>
      </p>
    {/each}
  </section>

  <section class="silencio" aria-label="Modo silencioso">
    <ul>
      {#each linhas as linha (linha.codigo)}
        <li class:fora={linha.codigo !== 'DEV-345'}>
          <b>{linha.codigo}</b>
          <span>{linha.sinal}</span>
          <span>{linha.prazo}</span>
        </li>
      {/each}
    </ul>
    <p class="meridiano"><span>Carga <b>{carga.feito}h</b> / {carga.total}h</span><i></i></p>
    <button type="button">Congelar extrato</button>
  </section>
</article>

<style>
  .carta
  {
    --ui: "Source Sans 3", sans-serif;
    --mono: "Martian Mono", ui-monospace, monospace;
    --display: "Schibsted Grotesk", sans-serif;
    max-width: 980px;
    margin: 0 auto;
    padding: 36px 32px 48px;
    color: var(--tinta);
    background: var(--canvas);
    font-family: var(--ui);
  }
  .carta[data-modo='claro']
  {
    color-scheme: light;
    --canvas: oklch(0.960 0.006 210);
    --tinta: oklch(0.200 0.018 220);
    --mudo: oklch(0.420 0.020 210);
    --acento: oklch(0.460 0.095 152);
    --sobre: oklch(0.985 0.004 150);
  }
  .carta[data-modo='escuro']
  {
    color-scheme: dark;
    --canvas: oklch(0.170 0.012 220);
    --tinta: oklch(0.920 0.010 180);
    --mudo: oklch(0.750 0.015 180);
    --acento: oklch(0.760 0.125 150);
    --sobre: oklch(0.150 0.025 152);
  }
  .olho, .sub, small { margin: 0; color: var(--mudo); }
  .wordmark { margin: 4px 0; font-family: var(--display); font-size: 2.4rem; font-weight: 600; letter-spacing: -0.04em; line-height: 0.95; }
  .capa h2 { margin: 28px 0 8px; font-family: var(--display); font-size: 1.8rem; font-weight: 500; letter-spacing: -0.03em; }
  .capa p { margin: 0; font-size: 1.05rem; }
  .amostras { display: grid; grid-template-columns: 1fr 1fr; gap: 10px 24px; margin-top: 28px; }
  .amostras p { display: grid; grid-template-columns: 28px 1fr; gap: 2px 10px; margin: 0; font-size: 0.8rem; }
  .amostras i { width: 28px; height: 28px; grid-row: span 4; border-radius: 6px; }
  .amostras p[data-swatch='0'] i { background: var(--tinta); }
  .amostras p[data-swatch='1'] i { background: var(--acento); }
  .amostras p[data-swatch='2'] i { background: var(--tinta); }
  .amostras p[data-swatch='3'] i { background: var(--sobre); border: 1px solid var(--mudo); }
  .amostras code, .amostras small, .silencio b { font-family: var(--mono); font-variant-numeric: tabular-nums; }
  .amostras code, .amostras small { color: var(--mudo); font-size: 0.62rem; }
  ul { list-style: none; margin: 28px 0 0; padding: 0; }
  li
  {
    display: grid;
    grid-template-columns: 120px 1fr 80px;
    gap: 12px;
    padding: 9px 0 9px 12px;
    font-variant-numeric: tabular-nums;
  }
  li.fora { box-shadow: inset var(--size-filete, 2px) 0 0 var(--acento); }
  .meridiano { display: grid; gap: 6px; margin: 16px 0 18px; font-variant-numeric: tabular-nums; }
  .meridiano i { display: block; height: 8px; width: 46.25%; border-radius: 4px; background: var(--acento); }
  button
  {
    border: 0;
    border-radius: 4px;
    background: var(--acento);
    color: var(--sobre);
    font-family: var(--ui);
    font-size: 0.95rem;
    height: 36px;
    padding: 0 16px;
    cursor: pointer;
  }
  button:focus-visible { outline: 2px solid var(--tinta); outline-offset: 3px; }
  @media (max-width: 800px)
  {
    .carta { padding: 28px 16px 40px; }
    .amostras { grid-template-columns: 1fr; }
  }
</style>
