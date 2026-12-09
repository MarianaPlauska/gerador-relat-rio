<script lang="ts">
  import { goto } from '$app/navigation';
  import {
    definicoesPadrao,
    diasUteisEntre,
    estaConcluido,
    segundaDaSemana,
    somarDias,
  } from '@supervisao/core';
  import { carregar, salvar, type Dados, type GovernancaSemana } from '#lib/armazenamento.ts';
  import BarraPdi from '#lib/fluxo/BarraPdi.svelte';
  import { historicoDasSemanas } from '#lib/governanca.ts';
  import { resolverMotivoAtraso } from '#lib/governanca/impactoSemana.ts';
  import { dataCurta, dataMedia, hoje } from '#lib/semana.ts';
  import { lerSessao } from '#lib/sessao.ts';
  import { lerContextoBarra } from '#lib/shell/contexto.ts';
  import { Button, DataTable, EmptyState, Input, MetricBar } from '#lib/ui/index.ts';
  import { horasDaDemanda, nomeDoDono } from '#lib/visao.ts';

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
  let criandoProjeto = $state(false);
  let novoProjeto = $state('');

  const sexta = $derived(somarDias(semana, 4));
  const fotosDoProjeto = $derived(
    dados.fotos.filter((f) => (f.pasta ?? dados.prefixo ?? 'DEV').toUpperCase() === projetoAtual.toUpperCase()),
  );

  const hora = new Date().getHours();
  const saudacao = hora < 12 ? 'Bom dia' : hora < 18 ? 'Boa tarde' : 'Boa noite';
  const nomeSaudacao = $derived.by(() =>
  {
    const candidato = (dados.identificacao.elaboradoPor || lerSessao()?.nome || '').trim();
    if (!candidato || /mplauska/i.test(candidato)) return 'Mariana Coutinho';
    return candidato;
  });

  const ultimaFoto = $derived([...fotosDoProjeto].filter((f) => f.data <= dia).sort((a, b) => a.data.localeCompare(b.data)).at(-1));
  const historicoPdi = $derived(historicoDasSemanas(dados, semana));
  const diasDesdeFoto = $derived(ultimaFoto ? diasUteisEntre(ultimaFoto.data, dia, definicoesPadrao.feriados) : 0);
  const gov = $derived<GovernancaSemana>(dados.governancaSemanal?.[semana] ?? {});

  const cardsFoto = $derived((ultimaFoto?.cards ?? []).filter((c) => !estaConcluido(c)));
  const baseCards = $derived(
    cardsFoto.filter((c) => c.origens.includes('em_execucao')).length
      ? cardsFoto.filter((c) => c.origens.includes('em_execucao'))
      : cardsFoto,
  );

  const desvio = (card: (typeof baseCards)[number]) =>
    card.ritmoPainel === 'atrasado' || card.ritmoPainel === 'em_risco' || card.situacao === 'atrasado';

  const itensAtencao = $derived(
    baseCards
      .filter(desvio)
      .sort((a, b) =>
      {
        const peso = (c: (typeof baseCards)[number]) => (c.ritmoPainel === 'atrasado' || c.situacao === 'atrasado' ? 2 : 1);
        return peso(b) - peso(a) || a.codigo.localeCompare(b.codigo, 'pt-BR');
      })
      .slice(0, 6),
  );

  const atrasadas = $derived(baseCards.filter((c) => c.ritmoPainel === 'atrasado' || c.situacao === 'atrasado').length);
  const emRisco = $derived(baseCards.filter((c) => c.ritmoPainel === 'em_risco' && c.situacao !== 'atrasado').length);
  const noRitmo = $derived(Math.max(0, baseCards.length - atrasadas - emRisco));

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
    if (!atuais.includes(p)) dados.projetos = [...atuais, p];
    projetoAtual = p;
    novoProjeto = '';
    criandoProjeto = false;
    salvar($state.snapshot(dados));
  }

  const cargas = $derived.by(() =>
  {
    const ativas = dados.pessoas.filter((p) => !p.removidaDaOrganizacao);
    const mapa = new Map<string, { nome: string; horas: number; capacidade: number }>();
    for (const pessoa of ativas)
    {
      mapa.set(pessoa.id, { nome: pessoa.nome, horas: 0, capacidade: pessoa.capacidadeHorasSemana || 40 });
    }
    for (const card of baseCards)
    {
      const id = card.responsavelEtapaAtual || card.responsaveis?.[0];
      if (!id) continue;
      const pessoa = ativas.find((p) => p.id === id || p.nome === id);
      const chave = pessoa?.id ?? id;
      const atual = mapa.get(chave) ?? { nome: pessoa?.nome ?? id, horas: 0, capacidade: pessoa?.capacidadeHorasSemana || 40 };
      atual.horas = Math.round((atual.horas + horasDaDemanda(card)) * 10) / 10;
      mapa.set(chave, atual);
    }
    return [...mapa.values()].sort((a, b) => b.horas - a.horas || a.nome.localeCompare(b.nome, 'pt-BR'));
  });

  const motivoCurto = (card: (typeof baseCards)[number]): string =>
  {
    const causa = resolverMotivoAtraso(card.codigo, { cards: cardsFoto, gov, pessoas: dados.pessoas });
    if (causa) return causa;
    if (card.ritmoPainel === 'atrasado' || card.situacao === 'atrasado') return 'Acima do prazo';
    return 'Em risco de prazo';
  };

  const linhasAtencao = $derived(itensAtencao.map((card) => ({
    id: card.codigo,
    deviation: true,
    cells: {
      codigo: card.codigo,
      titulo: card.titulo || card.assunto || 'Sem título',
      pessoa: (nomeDoDono(card, dados.pessoas) || 'Sem responsável').split(' ')[0] ?? 'Sem responsável',
      motivo: motivoCurto(card),
    },
  })));
</script>

<main class="visao">
  <header class="topo">
    <div class="titulo-grupo">
      <p class="apoio">{saudacao}, {nomeSaudacao}</p>
      <h1>Visão executiva</h1>
      <p class="contexto">
        Projeto <strong>{projetoAtual}</strong> · Semana de {dataCurta(semana)} a {dataCurta(sexta)}
        {#if ultimoRegistro} · Último diário em {dataMedia(ultimoRegistro.data)}{/if}
      </p>
    </div>
    <div class="acoes-topo">
      <Button type="button" variant="primary" size="compact" onclick={() => goto('/semana')}>Ir para Semana</Button>
      <Button type="button" variant="secondary" size="compact" onclick={() => goto('/atas')}>Atas e resumo</Button>
      <Button type="button" variant="ghost" size="compact" onclick={() => (criandoProjeto = !criandoProjeto)}>
        {criandoProjeto ? 'Cancelar' : '+ Novo projeto'}
      </Button>
    </div>
  </header>

  {#if criandoProjeto}
    <form class="novo" onsubmit={(evento) => { evento.preventDefault(); criarProjeto(); }}>
      <Input label="Sigla do novo projeto" bind:value={novoProjeto} placeholder="Ex.: KITU" />
      <Button type="submit" variant="secondary" size="compact" disabled={!novoProjeto.trim()}>Criar</Button>
    </form>
  {/if}

  {#if !ultimaFoto}
    <div class="bloco-cheio">
      <EmptyState title="Sem leitura de {projetoAtual}" text="A posição, o período e os desvios aparecem quando o primeiro print ou CSV entra no diário.">
        <Button type="button" variant="primary" onclick={() => goto('/painel')}>Abrir diário do painel</Button>
      </EmptyState>
    </div>
  {:else}
    <section class="leitura" aria-label="O que exige atenção hoje">
      <header class="subcabeca">
        <h2>O que exige atenção hoje</h2>
        <p class="resumo-linha">
          <span class:alerta={atrasadas > 0}>{atrasadas} atrasadas</span>
          <span class="separador" aria-hidden="true">·</span>
          <span>{emRisco} em risco</span>
          <span class="separador" aria-hidden="true">·</span>
          <span class="ok">{noRitmo} no ritmo</span>
        </p>
      </header>
      {#if diasDesdeFoto >= 2}
        <p class="defasada">Última leitura de {projetoAtual} em {dataCurta(ultimaFoto.data)}, {diasDesdeFoto} dias úteis atrás.</p>
      {/if}
      {#if linhasAtencao.length}
        <DataTable
          caption="Itens críticos ou em risco de prazo nesta leitura"
          columns={[
            { id: 'codigo', label: 'Card', kind: 'code' },
            { id: 'titulo', label: 'Demanda', kind: 'text' },
            { id: 'pessoa', label: 'Quem', kind: 'text' },
            { id: 'motivo', label: 'Motivo', kind: 'text' },
          ]}
          rows={linhasAtencao}
          onrowclick={() => goto('/semana')}
        />
      {:else}
        <p class="vazio">Nenhum item crítico ou em atraso nesta leitura.</p>
      {/if}
    </section>

    <aside class="telemetria" aria-label="Capacidade da equipe">
      <h2>Capacidade da equipe</h2>
      {#each cargas as carga (carga.nome)}
        <MetricBar label={carga.nome} used={carga.horas} capacity={carga.capacidade} />
      {:else}
        <p class="vazio">Sem horas estimadas por pessoa nesta leitura.</p>
      {/each}
      <div class="rodape-equipe">
        <Button type="button" variant="secondary" size="compact" onclick={() => goto('/painel')}>Abrir diário</Button>
      </div>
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
    grid-template-columns: minmax(0, 1.65fr) minmax(260px, 0.9fr);
    gap: var(--space-24);
    align-items: start;
  }
  .topo,
  .novo,
  .bloco-cheio,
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
    padding-bottom: var(--space-12);
    border-bottom: 1px solid var(--color-line);
  }
  .titulo-grupo
  {
    display: grid;
    gap: var(--space-4);
  }
  .acoes-topo
  {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-8);
  }
  .apoio,
  .contexto,
  h1,
  h2,
  .resumo-linha,
  .vazio,
  .defasada
  {
    margin: 0;
  }
  .apoio,
  .contexto,
  .resumo-linha,
  .vazio,
  .defasada
  {
    color: var(--color-muted);
    font-family: var(--font-ui);
    font-size: var(--font-size-sm);
  }
  .apoio { font-size: var(--font-size-ui); }
  .contexto strong { color: var(--color-ink); font-weight: 600; }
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
    flex-wrap: wrap;
    align-items: end;
    gap: var(--space-8);
  }
  .leitura,
  .telemetria
  {
    display: grid;
    align-content: start;
    gap: var(--space-12);
  }
  .subcabeca
  {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    justify-content: space-between;
    gap: var(--space-8);
  }
  .resumo-linha
  {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: var(--space-8);
    font-variant-numeric: tabular-nums;
  }
  .resumo-linha .alerta { color: var(--color-danger); font-weight: 600; }
  .resumo-linha .ok { color: var(--color-ok); }
  .separador { color: var(--color-faint); }
  .defasada
  {
    padding-left: var(--space-12);
    border-left: var(--size-filete) solid var(--color-warn);
  }
  .rodape-equipe
  {
    display: flex;
    padding-top: var(--space-4);
  }
  .pdi
  {
    padding-top: var(--space-12);
    border-top: 1px solid var(--color-line);
  }
  @media (width < 980px)
  {
    .visao { grid-template-columns: 1fr; }
  }
</style>
