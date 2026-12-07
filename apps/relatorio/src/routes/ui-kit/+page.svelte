<script lang="ts">
  import { onMount } from 'svelte';
  import Button from '#lib/ui/Button.svelte';
  import DataTable from '#lib/ui/DataTable.svelte';
  import EmptyState from '#lib/ui/EmptyState.svelte';
  import ExpandableRow from '#lib/ui/ExpandableRow.svelte';
  import Icon from '#lib/ui/Icon.svelte';
  import type { NomeIcone } from '#lib/ui/Icon.svelte';
  import Input from '#lib/ui/Input.svelte';
  import MetricBar from '#lib/ui/MetricBar.svelte';
  import OrbisMark from '#lib/ui/OrbisMark.svelte';
  import SegmentedControl from '#lib/ui/SegmentedControl.svelte';
  import Select from '#lib/ui/Select.svelte';
  import SideDrawer from '#lib/ui/SideDrawer.svelte';
  import StatusLozenge from '#lib/ui/StatusLozenge.svelte';
  import Tabs from '#lib/ui/Tabs.svelte';

  let tema = $state('escuro');
  let densidade = $state('compact');
  let vazio = $state(false);
  let gaveta = $state(false);
  let aba = $state('marca');
  let busca = $state('KITU');
  let projeto = $state('kitu');
  const tituloLongo = 'Acompanhamento da demanda de integração do painel aparente com o fechamento real semanal no projeto KITU incluindo desvio de prazo da equipe';
  const icones: NomeIcone[] = ['search', 'sun', 'moon', 'sidebar', 'chevron', 'upload', 'alert', 'calendar', 'close', 'check', 'copy', 'pdf', 'team', 'home', 'rows', 'sliders'];
  const variantes = ['primary', 'secondary', 'ghost', 'danger'] as const;
  const previews = [undefined, 'hover', 'active', 'focus'] as const;
  const colunas = [
    { id: 'codigo', label: 'Código', kind: 'code' as const },
    { id: 'pessoa', label: 'Pessoa', kind: 'text' as const },
    { id: 'titulo', label: 'Demanda', kind: 'text' as const },
    { id: 'prazo', label: 'Prazo', kind: 'date' as const },
  ];
  const linhas = $derived(vazio ? [] : [
    {
      id: '1',
      deviation: true,
      selected: true,
      cells: {
        codigo: 'DEV-343',
        pessoa: 'Maria Helena de Souza Albuquerque Coutinho',
        titulo: tituloLongo,
        prazo: '30/11/2026',
      },
    },
    { id: '2', cells: { codigo: 'DEV-345', pessoa: 'Ana Lima', titulo: 'Alta', prazo: '30/11' } },
    { id: '3', deviation: true, cells: { codigo: 'DEV-040', pessoa: 'Equipe KITU', titulo: 'Prazo', prazo: '30/11' } },
  ]);

  onMount(() =>
  {
    if (document.documentElement.dataset.tema === 'claro') tema = 'claro';
  });

  $effect(() =>
  {
    if (typeof document === 'undefined') return;
    if (tema === 'claro') document.documentElement.dataset.tema = 'claro';
    else delete document.documentElement.dataset.tema;
  });
</script>

<svelte:head><title>UI kit · OrbisOS</title></svelte:head>

<div class="kit">
  <header>
    <div class="nome">
      <OrbisMark size={24} />
      <div>
        <p>UI kit, fase 4</p>
        <h1>Primitivos do T3</h1>
      </div>
    </div>
    <div class="controles">
      <SegmentedControl
        label="Modo de cor"
        bind:value={tema}
        options={[{ id: 'claro', label: 'Claro' }, { id: 'escuro', label: 'Escuro' }]}
      />
      <SegmentedControl
        label="Densidade"
        bind:value={densidade}
        options={[{ id: 'compact', label: 'Compacta' }, { id: 'comfortable', label: 'Confortável' }]}
      />
    </div>
  </header>

  <section>
    <h2>OrbisMark</h2>
    <div class="marcas">
      {#each [16, 20, 24, 48] as tamanho (tamanho)}
        <figure>
          <OrbisMark size={tamanho as 16 | 20 | 24 | 48} />
          <figcaption>{tamanho}</figcaption>
        </figure>
      {/each}
      <figure>
        <OrbisMark size={48} tone="mono" />
        <figcaption>mono 48</figcaption>
      </figure>
    </div>
  </section>

  <section>
    <h2>Ícones</h2>
    <ul class="icones">
      {#each icones as nome (nome)}
        <li><Icon name={nome} size={16} /><Icon name={nome} size={20} /><span>{nome}</span></li>
      {/each}
    </ul>
  </section>

  <section>
    <h2>Botões</h2>
    {#each variantes as variant (variant)}
      <div class="faixa">
        {#each previews as preview (preview ?? 'default')}
          <Button {variant} preview={preview}>{preview ?? 'default'}</Button>
        {/each}
        <Button {variant} disabled>disabled</Button>
        <Button {variant} loading>loading</Button>
        <Button {variant} size="compact">compact</Button>
      </div>
    {/each}
  </section>

  <section>
    <h2>Campos</h2>
    <div class="grade">
      <Input label="Busca" bind:value={busca} hint="Ctrl+K abre a paleta" />
      <Input label="Com erro" value="valor inválido" error="Não reconheci esse código." />
      <Input label="Desabilitado" value="KITU" disabled />
      <Input label="Foco" value="foco" preview="focus" />
      <Select label="Projeto" bind:value={projeto} options={[{ id: 'kitu', label: 'KITU' }, { id: 'dev', label: 'DEV' }]} hint="Pasta da leitura" />
      <Select label="Com erro" value="dev" options={[{ id: 'dev', label: 'DEV' }]} error="Escolha KITU para esta semana." />
    </div>
  </section>

  <section>
    <h2>Estados e abas</h2>
    <div class="faixa">
      <StatusLozenge>neutral</StatusLozenge>
      <StatusLozenge tone="brand">brand</StatusLozenge>
      <StatusLozenge tone="warn">warn</StatusLozenge>
      <StatusLozenge tone="danger">danger</StatusLozenge>
      <StatusLozenge tone="info">info</StatusLozenge>
    </div>
    <Tabs bind:value={aba} items={[{ id: 'marca', label: 'Marca' }, { id: 'dados', label: 'Dados', count: 3 }]} />
    <p>Aba ativa: {aba}</p>
  </section>

  <section>
    <h2>Pior caso</h2>
    <div class="faixa">
      <Button variant="secondary" onclick={() => (vazio = !vazio)}>{vazio ? 'Mostrar linhas' : '0 resultados'}</Button>
      <Button onclick={() => (gaveta = true)}>Abrir gaveta</Button>
    </div>
    <DataTable
      caption="Leitura KITU"
      columns={colunas}
      rows={linhas}
      density={densidade === 'comfortable' ? 'comfortable' : 'compact'}
    >
      {#snippet empty()}
        <EmptyState title="Nenhuma demanda nesta leitura" text="Importe o CSV no diário. A tabela não corta a data nem o título longo.">
          <Button>Importar CSV</Button>
        </EmptyState>
      {/snippet}
    </DataTable>
    <ExpandableRow title={tituloLongo} meta="DEV-343">
      <p>Maria Helena de Souza Albuquerque Coutinho. Prazo 30/11/2026. A linha fechada cabe numa faixa. O detalhe só aparece aberto.</p>
    </ExpandableRow>
    <div class="barras">
      <MetricBar label="Normal" used={18.5} capacity={40} />
      <MetricBar label="Limite do buffer" used={28} capacity={40} />
      <MetricBar label="Sobrecarga" used={46} capacity={40} />
    </div>
  </section>

  <SideDrawer bind:open={gaveta} title="DEV-343">
    <p>{tituloLongo}</p>
    <p>Maria Helena de Souza Albuquerque Coutinho</p>
    <p>30/11/2026</p>
  </SideDrawer>
</div>

<style>
  .kit
  {
    min-height: 100vh;
    display: grid;
    gap: var(--space-32);
    padding: var(--space-24);
    background: var(--color-canvas);
    color: var(--color-ink);
    font-family: var(--font-ui);
  }
  header, .nome, .controles, .faixa, .marcas, .icones, .grade, .barras
  {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-16);
    align-items: end;
  }
  .nome { align-items: center; }
  header { justify-content: space-between; }
  h1, h2 { margin: 0; font-family: var(--font-display); font-weight: 600; }
  h1 { font-size: var(--font-size-lg); }
  h2 { font-size: var(--font-size-md); margin-bottom: var(--space-12); }
  p { margin: 0; color: var(--color-muted); font-size: var(--font-size-sm); }
  section { display: grid; gap: var(--space-12); }
  figure { margin: 0; display: grid; gap: var(--space-4); justify-items: center; }
  figcaption, .icones span
  {
    font-family: var(--font-mono);
    font-size: var(--font-size-2xs);
    font-variant-numeric: tabular-nums;
    color: var(--color-muted);
  }
  .icones { list-style: none; margin: 0; padding: 0; }
  .icones li { display: flex; align-items: center; gap: var(--space-8); min-width: 10rem; }
  .grade, .barras { display: grid; grid-template-columns: repeat(auto-fit, minmax(16rem, 1fr)); align-items: start; }
</style>
