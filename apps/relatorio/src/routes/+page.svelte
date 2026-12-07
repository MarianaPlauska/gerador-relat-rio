<script lang="ts">
  import { goto } from '$app/navigation';
  import {
    definicoesPadrao,
    diasUteisEntre,
    segundaDaSemana,
  } from '@supervisao/core';
  import { carregar, salvar, type Dados } from '#lib/armazenamento.ts';
  import BarraPdi from '#lib/fluxo/BarraPdi.svelte';
  import { historicoDasSemanas } from '#lib/governanca.ts';
  import { lerContextoBarra } from '#lib/shell/contexto.ts';
  import { dataCurta, dataMedia, hoje } from '#lib/semana.ts';
  import { lerSessao } from '#lib/sessao.ts';
  import Button from '#lib/ui/Button.svelte';
  import DataTable from '#lib/ui/DataTable.svelte';
  import EmptyState from '#lib/ui/EmptyState.svelte';
  import Input from '#lib/ui/Input.svelte';
  import MetricBar from '#lib/ui/MetricBar.svelte';
  import StatusLozenge from '#lib/ui/StatusLozenge.svelte';

  const dados = $state<Dados>(carregar());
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

  const dia = hoje();
  const guardado = lerContextoBarra();
  let semana = $state(guardado.semana ?? segundaDaSemana(dia));
  let projetoAtual = $state(guardado.projeto ?? dados.registros.at(-1)?.pasta ?? dados.prefixo ?? 'DEV');
  let novoProjeto = $state('');

  const fotosDoProjeto = $derived(
    dados.fotos.filter((f) => (f.pasta ?? dados.prefixo ?? 'DEV').toUpperCase() === projetoAtual.toUpperCase()),
  );

  const hora = new Date().getHours();
  const saudacao = hora < 12 ? 'Bom dia' : hora < 18 ? 'Boa tarde' : 'Boa noite';
  const primeiroNome = $derived((dados.identificacao.elaboradoPor || lerSessao()?.nome || 'Mariana').split(' ')[0] ?? 'Mariana');

  const ultimaFoto = $derived([...fotosDoProjeto].filter((f) => f.data <= dia).sort((a, b) => a.data.localeCompare(b.data)).at(-1));
  const historicoPdi = $derived(historicoDasSemanas(dados, semana));
  const diasDesdeFoto = $derived(ultimaFoto ? diasUteisEntre(ultimaFoto.data, dia, definicoesPadrao.feriados) : 0);

  const cardsFoto = $derived(ultimaFoto?.cards ?? []);
  const baseCards = $derived(
    cardsFoto.filter((c) => c.origens.includes('em_execucao')).length
      ? cardsFoto.filter((c) => c.origens.includes('em_execucao'))
      : cardsFoto,
  );

  // Tarefas da semana sem exibir o nome de cada pessoa (foco na tarefa)
  const tarefasDaSemana = $derived(
    [...baseCards]
      .sort((a, b) =>
      {
        const peso = (r?: string, s?: string) => (r === 'atrasado' || s === 'atrasado' ? 2 : r === 'em_risco' ? 1 : 0);
        return peso(b.ritmoPainel, b.situacao) - peso(a.ritmoPainel, a.situacao);
      })
      .slice(0, 5),
  );

  const noRitmo = $derived(baseCards.filter((c) => c.ritmoPainel !== 'atrasado' && c.ritmoPainel !== 'em_risco' && c.situacao !== 'atrasado').length);

  const atencaoCount = $derived(
    baseCards.filter((c) => c.ritmoPainel === 'atrasado' || c.ritmoPainel === 'em_risco' || c.situacao === 'atrasado').length,
  );

  const registrosProjeto = $derived(
    [...dados.registros]
      .filter((r) => (r.pasta || 'DEV').toUpperCase() === projetoAtual.toUpperCase())
      .sort((a, b) => b.data.localeCompare(a.data) || b.criadoEm.localeCompare(a.criadoEm)),
  );
  const ultimoRegistro = $derived(registrosProjeto[0]);

  function criarProjeto()
  {
    const p = novoProjeto.trim().toUpperCase();
    if (!p) return;
    const atuais = dados.projetos ?? ['DEV'];
    if (!atuais.includes(p))
    {
      dados.projetos = [...atuais, p];
    }
    projetoAtual = p;
    novoProjeto = '';
    salvar($state.snapshot(dados));
  }

  const atrasadas = $derived(baseCards.filter((c) => c.ritmoPainel === 'atrasado' || c.situacao === 'atrasado').length);
  const emRisco = $derived(baseCards.filter((c) => c.ritmoPainel === 'em_risco').length);

  const cargas = $derived.by(() =>
  {
    const mapa = new Map<string, { nome: string; horas: number; capacidade: number }>();
    for (const card of baseCards)
    {
      const id = card.responsavelEtapaAtual || card.responsaveis?.[0];
      if (!id) continue;
      const pessoa = dados.pessoas.find((p) => p.id === id || p.nome === id);
      const chave = pessoa?.id ?? id;
      const atual = mapa.get(chave) ?? { nome: pessoa?.nome ?? id, horas: 0, capacidade: pessoa?.capacidadeHorasSemana || 40 };
      atual.horas += card.horasEstimadas ?? 0;
      mapa.set(chave, atual);
    }
    return [...mapa.values()].sort((a, b) => b.horas - a.horas);
  });

  const desvio = (card: (typeof baseCards)[number]) => card.ritmoPainel === 'atrasado' || card.ritmoPainel === 'em_risco' || card.situacao === 'atrasado';

  const linhasDemanda = $derived(tarefasDaSemana.map((card) => ({
    id: card.codigo,
    deviation: desvio(card),
    cells: {
      codigo: card.codigo,
      titulo: card.assunto || card.titulo || 'Sem título',
      ritmo: card.ritmoPainel === 'atrasado' || card.situacao === 'atrasado' ? 'Atrasada' : card.ritmoPainel === 'em_risco' ? 'Em risco' : 'No ritmo',
    },
  })));

</script>

<main class="visao">
  <header class="topo">
    <div>
      <p class="apoio">{saudacao}, {primeiroNome}</p>
      <h1>Visão executiva</h1>
    </div>
    <form class="novo" onsubmit={(evento) => { evento.preventDefault(); criarProjeto(); }}>
      <Input label="Novo projeto" bind:value={novoProjeto} placeholder="Sigla" />
      <Button type="submit" variant="secondary" disabled={!novoProjeto.trim()}>Criar</Button>
    </form>
  </header>

  {#if !ultimaFoto}
    <EmptyState title="Sem leitura de {projetoAtual}" text="A posição, o período e o desvio aparecem quando o primeiro print ou CSV entra no diário.">
      <Button type="button" variant="primary" onclick={() => goto('/painel')}>Abrir diário do painel</Button>
    </EmptyState>
  {:else}
    <section class="leitura">
      <div class="sinais">
        <StatusLozenge tone={atrasadas > 0 ? 'danger' : atencaoCount > 0 ? 'warn' : 'neutral'}>{atencaoCount} em atenção</StatusLozenge>
        <StatusLozenge>{noRitmo} no ritmo</StatusLozenge>
        <StatusLozenge tone="info">{registrosProjeto.length} no diário</StatusLozenge>
      </div>
      {#if diasDesdeFoto >= 2}
        <p class="defasada">Última leitura de {projetoAtual} em {dataCurta(ultimaFoto.data)}, {diasDesdeFoto} dias úteis atrás.</p>
      {/if}
      <DataTable
        caption="Desvios da leitura"
        columns={[
          { id: 'codigo', label: 'Código', kind: 'code' },
          { id: 'titulo', label: 'Demanda' },
          { id: 'ritmo', label: 'Ritmo' },
        ]}
        rows={linhasDemanda}
      />
    </section>
    <aside class="telemetria">
      <h2>Carga da semana</h2>
      {#each cargas as carga (carga.nome)}
        <MetricBar label={carga.nome} used={carga.horas} capacity={carga.capacidade} />
      {:else}
        <p class="vazio">Sem horas estimadas por pessoa nesta leitura.</p>
      {/each}
      <p class="resumo">
        {atrasadas} atrasadas · {emRisco} em risco · {noRitmo} no ritmo.
        {#if ultimoRegistro}Último registro em {dataMedia(ultimoRegistro.data)}.{/if}
      </p>
      <Button type="button" variant="secondary" onclick={() => goto('/painel')}>Abrir diário</Button>
    </aside>
    <div class="pdi">
      <BarraPdi historico={historicoPdi} {semana} />
    </div>
  {/if}
</main>

<style>
  .visao
  {
    display: grid;
    grid-template-columns: minmax(0, 1.6fr) minmax(260px, 0.9fr);
    gap: var(--space-24);
    align-items: start;
  }
  .topo,
  .pdi
  {
    grid-column: 1 / -1;
  }
  .topo
  {
    display: flex;
    flex-wrap: wrap;
    align-items: end;
    justify-content: space-between;
    gap: var(--space-16);
  }
  .apoio,
  h1,
  h2,
  .resumo,
  .vazio,
  .defasada
  {
    margin: 0;
  }
  .apoio
  {
    color: var(--color-muted);
    font-family: var(--font-ui);
    font-size: var(--font-size-ui);
  }
  h1,
  h2
  {
    font-family: var(--font-display);
    font-weight: 600;
    color: var(--color-ink);
  }
  h1 { font-size: var(--font-size-lg); }
  h2 { font-size: var(--font-size-md); }
  .novo
  {
    display: flex;
    align-items: end;
    gap: var(--space-8);
  }
  .leitura,
  .telemetria
  {
    display: grid;
    align-content: start;
    gap: var(--space-16);
  }
  .sinais
  {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-8);
  }
  .defasada,
  .resumo,
  .vazio
  {
    color: var(--color-muted);
    font-family: var(--font-ui);
    font-size: var(--font-size-ui);
  }
  .defasada
  {
    padding-left: var(--space-12);
    border-left: var(--size-filete) solid var(--color-warn);
  }
  @media (width < 980px)
  {
    .visao { grid-template-columns: 1fr; }
  }
</style>
