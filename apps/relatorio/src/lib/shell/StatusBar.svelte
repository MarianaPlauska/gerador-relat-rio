<script lang="ts">
  import EstadoNuvem from '#lib/EstadoNuvem.svelte';

  let {
    projeto,
    semana,
  }: {
    projeto: string;
    semana: string;
  } = $props();
</script>

<footer class="status-bar">
  <div class="contexto">
    <strong>OrbisOS</strong>
    <span class="separador" aria-hidden="true"></span>
    <span>Projeto {projeto}</span>
    <span class="separador" aria-hidden="true"></span>
    <span>{semana}</span>
  </div>
  <p class="frase">O que gira em torno de você</p>
  <div class="acoes">
    <a href="https://github.com/MarianaPlauska/gerador-relat-rio" target="_blank" rel="noreferrer">GitHub</a>
    <a href="https://www.linkedin.com/in/mariana-costa-coutinho-715331249/" target="_blank" rel="noreferrer">LinkedIn</a>
    <span class="separador" aria-hidden="true"></span>
    <EstadoNuvem />
  </div>
</footer>

<style>
  .status-bar
  {
    position: fixed;
    z-index: 50;
    right: 0;
    bottom: 0;
    left: 0;
    height: var(--status-altura);
    display: grid;
    grid-template-columns: 1fr auto 1fr;
    align-items: center;
    gap: 16px;
    padding: 0 20px;
    border-top: 1px solid var(--l-controle);
    background: var(--s-elevada);
    color: var(--t-2);
    font-family: var(--fonte-ui);
    font-size: 0.75rem;
  }
  .frase
  {
    margin: 0;
    color: var(--t-1);
    font-family: var(--fonte-display);
    font-size: 0.82rem;
    letter-spacing: -0.02em;
    text-align: center;
    white-space: nowrap;
  }
  .contexto, .acoes
  {
    min-width: 0;
    display: flex;
    align-items: center;
    gap: 10px;
  }
  strong
  {
    color: var(--t-1);
    font-weight: 600;
    letter-spacing: -0.02em;
  }
  .separador
  {
    width: 1px;
    height: 14px;
    flex: none;
    background: var(--l-controle);
  }
  .acoes { justify-content: flex-end; }
  a
  {
    color: var(--t-2);
    text-decoration: none;
  }
  a:hover
  {
    color: var(--t-1);
  }
  @media (max-width: 860px)
  {
    .frase { display: none; }
    .status-bar { grid-template-columns: 1fr auto; }
    .status-bar { padding: 0 12px; }
  }
</style>
