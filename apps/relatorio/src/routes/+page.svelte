<script lang="ts">
  import { segundaDaSemana } from '@supervisao/core';
  import { carregar, salvar, type Dados } from '#lib/armazenamento.ts';
  import { entradaResumo } from '#lib/demandas/entradaResumo.svelte.ts';
  import { hoje } from '#lib/semana.ts';
  import { lerContextoBarra } from '#lib/shell/contexto.ts';
  import RotinaHoje from '#lib/inicio/RotinaHoje.svelte';
  import MeuChecklist from './semana/MeuChecklist.svelte';

  const dados = $state<Dados>(carregar());
  if (/mplauska/i.test(dados.identificacao.elaboradoPor ?? '')) dados.identificacao.elaboradoPor = 'Mariana Coutinho';
  $effect(() => salvar($state.snapshot(dados)));
  $effect(() =>
  {
    window.dispatchEvent(new CustomEvent('orbis-contexto', { detail: { projeto: projetoAtual, semana } }));
  });
  $effect(() =>
  {
    const ouvir = (evento: Event) =>
    {
      const detalhe = (evento as CustomEvent<{ projeto?: string; semana?: string }>).detail ?? {};
      if (detalhe.projeto && detalhe.projeto !== projetoAtual) projetoAtual = detalhe.projeto;
      if (detalhe.semana && detalhe.semana !== semana) semana = detalhe.semana;
    };
    window.addEventListener('orbis-contexto', ouvir);
    return () => window.removeEventListener('orbis-contexto', ouvir);
  });

  const guardado = lerContextoBarra();
  let semana = $state(guardado.semana ?? segundaDaSemana(hoje()));
  let projetoAtual = $state(guardado.projeto ?? dados.registros.at(-1)?.pasta ?? dados.prefixo ?? 'DEV');
  const diaDaSemana = new Date(`${hoje()}T12:00:00Z`).toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: '2-digit', timeZone: 'UTC' });
  const esperando = $derived(entradaResumo.total);
  const destinos = $derived([
    { href: '/entrada', nome: 'Decidir o que chegou', serve: esperando ? `${esperando} ${esperando === 1 ? 'pedido espera' : 'pedidos esperam'} uma decisão.` : 'Cole um pedido do Teams, do e-mail ou de uma reunião.' },
    { href: '/painel', nome: 'Registrar o dia', serve: 'Cole o print ou a leitura do painel do gestor.' },
    { href: '/organizar', nome: 'Organizar a semana', serve: 'Veja a proposta pronta e mande para a equipe.' },
    { href: '/semana?aba=fechar', nome: 'Fechar a semana', serve: 'Revise as entregas e gere o relatório.' },
    { href: '/dossie', nome: 'Montar um dossiê', serve: 'Escolha o período e exporte o cronograma em PDF.' },
    { href: '/atas', nome: 'Registrar uma reunião', serve: 'Guarde os combinados e os prazos.' },
  ]);
</script>

<main class="inicio">
  <h1>Hoje, {diaDaSemana}</h1>
  <div class="colunas">
    <MeuChecklist {dados} {semana} projeto={projetoAtual} gravar={() => salvar($state.snapshot(dados))} />
    <aside class="lado">
      <nav aria-labelledby="para-onde-ir">
        <h2 id="para-onde-ir">Para onde ir</h2>
        <ul>
          {#each destinos as destino (destino.href)}
            <li>
              <a href={destino.href}>
                <span class="nome">{destino.nome}</span>
                <span class="serve">{destino.serve}</span>
              </a>
            </li>
          {/each}
        </ul>
      </nav>
      <RotinaHoje {dados} projeto={projetoAtual} {semana} />
    </aside>
  </div>
</main>

<style>
  .inicio
  {
    display: grid;
    gap: var(--space-16);
    max-width: 1120px;
  }
  .colunas
  {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 20rem;
    align-items: start;
    gap: var(--space-40);
  }
  .lado
  {
    display: grid;
    gap: var(--space-32);
    min-width: 0;
  }
  h1, h2
  {
    margin: 0;
    color: var(--color-ink);
    font-family: var(--font-display);
    font-weight: 600;
  }
  h1 { font-size: var(--font-size-lg); }
  h2 { font-size: var(--font-size-md); }
  ul
  {
    margin: var(--space-8) 0 0;
    padding: 0;
    list-style: none;
  }
  a
  {
    display: grid;
    gap: var(--space-4);
    padding: var(--space-8) 0;
    border-bottom: 1px solid var(--color-line);
    color: var(--color-ink);
    font-family: var(--font-ui);
    font-size: var(--font-size-label);
    text-decoration: none;
  }
  a:hover .nome { color: var(--color-accent); }
  a:focus-visible
  {
    outline: 2px solid var(--color-accent);
    outline-offset: 2px;
  }
  .nome { font-weight: 600; }
  .serve { color: var(--color-muted); }
  @media (width <= 1100px)
  {
    .colunas { grid-template-columns: minmax(0, 1fr); gap: var(--space-32); }
    .lado { grid-template-columns: 1fr 1fr; align-items: start; }
  }
  @media (width <= 640px)
  {
    .lado { grid-template-columns: minmax(0, 1fr); }
  }
</style>
