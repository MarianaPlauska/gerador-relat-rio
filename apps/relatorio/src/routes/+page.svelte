<script lang="ts">
  import { goto } from '$app/navigation';
  import { segundaDaSemana } from '@supervisao/core';
  import { carregar, salvar, type Dados } from '#lib/armazenamento.ts';
  import { hoje } from '#lib/semana.ts';
  import { lerContextoBarra } from '#lib/shell/contexto.ts';
  import { Button, SegmentedControl } from '#lib/ui/index.ts';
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
  let modo = $state<'limpa' | 'dia'>('limpa');
  let hidratado = false;

  $effect(() =>
  {
    const atual = modo;
    if (typeof localStorage === 'undefined') return;
    if (!hidratado)
    {
      hidratado = true;
      const salvo = localStorage.getItem('orbis-tela-inicial');
      if ((salvo === 'dia' || salvo === 'limpa') && salvo !== atual)
      {
        modo = salvo;
        return;
      }
    }
    localStorage.setItem('orbis-tela-inicial', atual);
  });
</script>

<main class="inicio">
  <header class="topo">
    <h1>OrbisOS</h1>
    <SegmentedControl
      label="Modo da tela inicial"
      bind:value={modo}
      options={[{ id: 'limpa', label: 'Tela limpa' }, { id: 'dia', label: 'Meu dia' }]}
    />
  </header>

  {#if modo === 'limpa'}
    <nav class="atalhos" aria-label="Ações rápidas">
      <Button type="button" variant="primary" onclick={() => goto('/semana?aba=planejar')}>Importar CSV e abrir semana</Button>
      <Button type="button" variant="secondary" onclick={() => goto('/dossie')}>Abrir Dossiê Executivo</Button>
      <Button type="button" variant="secondary" onclick={() => goto('/semana?aba=fechar')}>Gerar relatório em 3 cliques</Button>
    </nav>
    <RotinaHoje {dados} projeto={projetoAtual} {semana} />
  {:else}
    <MeuChecklist {dados} {semana} projeto={projetoAtual} gravar={() => salvar($state.snapshot(dados))} />
  {/if}
</main>

<style>
  .inicio
  {
    display: grid;
    gap: var(--space-24);
    max-width: 720px;
  }
  .topo
  {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-12);
  }
  h1
  {
    margin: 0;
    color: var(--color-ink);
    font-family: var(--font-display);
    font-size: var(--font-size-lg);
    font-weight: 600;
  }
  .atalhos
  {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-8);
  }
</style>
