<script lang="ts">
  import { page } from '$app/state';
  import { agoraLocal, estaConcluido, semAcento } from '@supervisao/core';
  import { aoSalvar, carregar, salvar } from '#lib/armazenamento.ts';
  import { camposDe, comentarDemanda, criarDemanda, editarDemanda, transicoesDe, type DadosOrbis } from '#lib/demandas/crudDemandas.ts';
  import FormDemanda, { camposDoRascunho, rascunhoDe, type Rascunho } from '#lib/demandas/FormDemanda.svelte';
  import ToastSalvo from '#lib/dossie/ToastSalvo.svelte';
  import { fotoDoProjeto, projetoAtivo } from '#lib/minhasDemandas.ts';
  import { lerSessao } from '#lib/sessao.ts';
  import { lerContextoBarra } from '#lib/shell/contexto.ts';
  import { Button, Icon, IconButton, Input, SegmentedControl, SideDrawer } from '#lib/ui/index.ts';

  const inicial: DadosOrbis = carregar();
  let dados = $state<DadosOrbis>(inicial);
  let projeto = $state((lerContextoBarra().projeto ?? projetoAtivo(inicial)).toUpperCase());
  let busca = $state(page.url.searchParams.get('q') ?? '');
  let filtro = $state('abertas');
  let gaveta = $state(false);
  let editando = $state<string | undefined>(undefined);
  let rascunho = $state<Rascunho>(rascunhoDe());
  let erro = $state('');
  let aviso = $state('');
  let novaNota = $state('');
  let retrabalho = $state(false);

  $effect(() => aoSalvar((d) => (dados = d as DadosOrbis)));
  $effect(() =>
  {
    const ouvir = (e: Event) =>
    {
      const p = (e as CustomEvent<{ projeto?: string }>).detail.projeto;
      if (p) projeto = p.toUpperCase();
    };
    window.addEventListener('orbis-contexto', ouvir);
    return () => window.removeEventListener('orbis-contexto', ouvir);
  });

  const nome = () => lerSessao()?.nome || dados.identificacao.elaboradoPor || 'Sem nome';
  const pessoas = $derived(dados.pessoas.filter((p) => !p.removidaDaOrganizacao).map((p) => ({ id: p.id, label: p.nome })));
  const nomePessoa = (id?: string) => dados.pessoas.find((p) => p.id === id)?.nome ?? id ?? '';
  const cards = $derived(fotoDoProjeto(dados, projeto)?.cards ?? []);
  const statusOpcoes = $derived([...new Set(['Novo', 'Planejado', 'Em andamento', 'Em revisão', 'Bloqueado', 'Resolvido', ...cards.map((c) => c.statusCard).filter((s): s is string => !!s)])]);
  const linhas = $derived(
    cards
      .filter((c) => filtro === 'todas' || !estaConcluido(c))
      .filter((c) => !busca || semAcento(`${c.codigo} ${c.titulo ?? ''} ${c.sistema ?? ''}`).includes(semAcento(busca)))
      .sort((a, b) => b.codigo.localeCompare(a.codigo, 'pt-BR', { numeric: true })),
  );
  const historico = $derived(editando ? transicoesDe(dados, editando) : []);
  const notas = $derived(editando ? [...(dados.demandasExtras?.[editando]?.notas ?? [])].reverse() : []);
  const dataCurta = (iso?: string) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(2, 4)}` : '');
  const horario = (iso: string) => `${dataCurta(iso)} ${iso.slice(11, 16)}`;

  function abrir(codigo?: string)
  {
    erro = '';
    editando = codigo;
    const card = codigo ? cards.find((c) => c.codigo === codigo) : undefined;
    rascunho = rascunhoDe(card ? camposDe(card, dados.demandasExtras?.[card.codigo]) : undefined);
    gaveta = true;
  }

  function anotar()
  {
    if (!editando || !novaNota.trim()) return;
    comentarDemanda(dados, editando, novaNota, nome(), agoraLocal(), retrabalho, projeto);
    salvar($state.snapshot(dados));
    novaNota = '';
    retrabalho = false;
  }

  function gravar()
  {
    if (!rascunho.titulo.trim())
    {
      erro = 'O título é obrigatório.';
      return;
    }
    try
    {
      const campos = camposDoRascunho(rascunho);
      const card = editando
        ? editarDemanda(dados, editando, campos, nome(), agoraLocal(), projeto)
        : criarDemanda(dados, campos, nome(), agoraLocal(), projeto);
      salvar($state.snapshot(dados));
      aviso = editando ? `${card.codigo} salva` : `${card.codigo} criada`;
      gaveta = false;
      setTimeout(() => (aviso = ''), 2500);
    }
    catch (e)
    {
      erro = e instanceof Error ? e.message : 'Não consegui salvar.';
    }
  }
</script>

<main class="pagina">
  <header class="topo">
    <h1>Demandas de {projeto}</h1>
    <div class="busca"><Input label="Buscar" type="search" bind:value={busca} placeholder="DEV-120 ou palavra" /></div>
    <SegmentedControl label="Mostrar" bind:value={filtro} options={[{ id: 'abertas', label: 'Abertas' }, { id: 'todas', label: 'Todas' }]} />
    <Button variant="primary" onclick={() => abrir()}>Nova demanda</Button>
  </header>

  <div class="tabela">
    <table>
      <thead>
        <tr>
          <th>Código</th><th>Demanda</th><th>Responsável</th><th>Etapa</th><th>Status</th>
          <th class="num">Prazo</th><th class="num">Horas</th><th><span class="oculto">Ações</span></th>
        </tr>
      </thead>
      <tbody>
        {#each linhas as c (c.codigo)}
          <tr class:feita={estaConcluido(c)}>
            <td class="codigo">{c.codigo}</td>
            <td class="titulo">
              <span>{c.titulo ?? ''}</span>
              {#if c.sistema}<small>{c.sistema}</small>{/if}
            </td>
            <td>{nomePessoa(c.responsavelEtapaAtual ?? c.responsaveis[0])}</td>
            <td>{c.etapaAtual ?? ''}</td>
            <td>{c.statusCard ?? ''}</td>
            <td class="num">{dataCurta(c.vencimento)}</td>
            <td class="num">{c.horasEstimadas ?? ''}</td>
            <td class="acoes">
              <IconButton label={`Editar ${c.codigo}`} size="compact" variant="ghost" onclick={() => abrir(c.codigo)}>
                {#snippet icon()}<Icon name="edit" />{/snippet}
              </IconButton>
            </td>
          </tr>
        {:else}
          <tr><td colspan="8" class="vazio">{cards.length ? 'Nenhuma demanda com esse filtro.' : `Nenhuma demanda em ${projeto} ainda.`}</td></tr>
        {/each}
      </tbody>
    </table>
  </div>
</main>

<SideDrawer bind:open={gaveta} title={editando ? `Editar ${editando}` : 'Nova demanda'}>
  <form
    class="gaveta"
    onsubmit={(e) =>
    {
      e.preventDefault();
      gravar();
    }}
  >
    <FormDemanda bind:rascunho {pessoas} {statusOpcoes} />

    {#if editando}
      <section class="historico" aria-label="Histórico de etapa e status">
        <h2>Histórico</h2>
        {#each historico as t, i (i)}
          <p><span class="quando">{horario(t.em)}</span> {t.campo === 'etapa' ? 'Etapa' : 'Status'}: {t.de || 'vazio'} para {t.para || 'vazio'}, por {t.por}</p>
        {:else}
          <p class="quando">Nenhuma mudança registrada no OrbisOS ainda.</p>
        {/each}
      </section>

      <section class="historico" aria-label="Notas da demanda">
        <h2>Notas</h2>
        <div class="nova-nota">
          <Input label="Nova nota" bind:value={novaNota} placeholder="O que aconteceu, link ou decisão" />
          <label class="retrabalho"><input type="checkbox" bind:checked={retrabalho} /> Voltou do PR</label>
          <Button disabled={!novaNota.trim()} onclick={anotar}>Anotar</Button>
        </div>
        {#each notas as n, i (i)}
          <p><span class="quando">{horario(n.em)}, {n.por}{n.retrabalho ? ', retrabalho' : ''}</span><br />{n.texto}</p>
        {/each}
      </section>
    {/if}

    {#if erro}<p class="erro" role="alert">{erro}</p>{/if}

    <div class="rodape">
      <Button variant="ghost" onclick={() => (gaveta = false)}>Cancelar</Button>
      <Button variant="primary" type="submit">{editando ? 'Salvar' : 'Criar demanda'}</Button>
    </div>
  </form>
</SideDrawer>

<ToastSalvo texto={aviso} />

<style>
  .pagina
  {
    display: flex;
    flex-direction: column;
    gap: var(--space-16);
    padding: var(--space-24);
    overflow-x: hidden;
  }

  .topo
  {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-end;
    gap: var(--space-12);
  }

  h1
  {
    flex: 1 1 auto;
    margin: 0;
    color: var(--color-ink);
    font-family: var(--font-display);
    font-size: var(--font-size-lg);
    font-weight: 600;
  }

  .busca
  {
    width: 240px;
  }

  .tabela
  {
    overflow-x: auto;
    border: 1px solid var(--color-line);
    border-radius: var(--radius-panel);
    background: var(--color-surface);
  }

  table
  {
    width: 100%;
    border-collapse: collapse;
    font-family: var(--font-ui);
    font-size: var(--font-size-ui);
  }

  th,
  td
  {
    padding: var(--space-8) var(--space-12);
    border-bottom: 1px solid var(--color-line);
    color: var(--color-ink);
    text-align: left;
    vertical-align: middle;
  }

  th
  {
    color: var(--color-muted);
    font-size: var(--font-size-label);
    font-weight: 600;
  }

  .num
  {
    text-align: right;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  .codigo
  {
    font-family: var(--font-mono);
    font-size: var(--font-size-sm);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  .titulo
  {
    display: flex;
    flex-direction: column;
    min-width: 220px;
  }

  .titulo small
  {
    color: var(--color-muted);
    font-size: var(--font-size-sm);
  }

  .feita td
  {
    color: var(--color-muted);
  }

  .feita .titulo span
  {
    text-decoration: line-through;
  }

  .acoes
  {
    width: 1%;
    text-align: right;
  }

  .vazio
  {
    color: var(--color-muted);
  }

  .oculto
  {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
  }

  .gaveta
  {
    display: flex;
    flex-direction: column;
    gap: var(--space-16);
  }

  .historico
  {
    padding-top: var(--space-12);
    border-top: 1px solid var(--color-line);
  }

  .historico h2
  {
    margin: 0 0 var(--space-8);
    color: var(--color-ink);
    font-family: var(--font-display);
    font-size: var(--font-size-md);
  }

  .historico p
  {
    margin: 0 0 var(--space-4);
    color: var(--color-ink);
    font-family: var(--font-ui);
    font-size: var(--font-size-ui);
  }

  .nova-nota
  {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-end;
    gap: var(--space-8);
    margin-bottom: var(--space-12);
  }

  .nova-nota > :global(:first-child)
  {
    flex: 1 1 200px;
  }

  .retrabalho
  {
    display: flex;
    align-items: center;
    gap: var(--space-4);
    min-height: var(--size-control);
    color: var(--color-ink);
    font-family: var(--font-ui);
    font-size: var(--font-size-ui);
  }

  .quando
  {
    color: var(--color-muted);
    font-variant-numeric: tabular-nums;
  }

  .erro
  {
    margin: 0;
    color: var(--color-danger);
    font-family: var(--font-ui);
    font-size: var(--font-size-ui);
  }

  .rodape
  {
    display: flex;
    justify-content: flex-end;
    gap: var(--space-8);
  }

  @media (width <= 640px)
  {
    .pagina
    {
      padding: var(--space-16);
    }

    .busca
    {
      width: 100%;
    }
  }
</style>
