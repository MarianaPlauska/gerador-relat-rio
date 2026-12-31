<script lang="ts">
  import { page } from '$app/state';
  import { agoraLocal, estaConcluido, segundaDaSemana, semAcento, type CardSnapshot } from '@supervisao/core';
  import { aoSalvar, carregar, salvar } from '#lib/armazenamento.ts';
  import { camposDe, comentarDemanda, criarDemanda, editarDemanda, type DadosOrbis } from '#lib/demandas/crudDemandas.ts';
  import { comecarEtapa, concluirEtapa, etapaAtualDe, etapasDe, horasReais, medirHoras, situacaoDaEtapa } from '#lib/demandas/etapas.ts';
  import EtapasDemanda from '#lib/demandas/EtapasDemanda.svelte';
  import FormDemanda, { camposDoRascunho, rascunhoDe, type Rascunho } from '#lib/demandas/FormDemanda.svelte';
  import HistoricoDemanda from '#lib/demandas/HistoricoDemanda.svelte';
  import { prepararSugestoes } from '#lib/demandas/sugestao.ts';
  import ToastSalvo from '#lib/dossie/ToastSalvo.svelte';
  import { fotoDoProjeto, projetoAtivo } from '#lib/minhasDemandas.ts';
  import { somenteLeitura } from '#lib/nuvem.svelte.ts';
  import { concluirDemanda } from '#lib/semana/checklistSemana.ts';
  import { lerSessao } from '#lib/sessao.ts';
  import { lerContextoBarra } from '#lib/shell/contexto.ts';
  import { Button, Icon, IconButton, Input, SegmentedControl, SideDrawer, Tabs } from '#lib/ui/index.ts';

  const inicial = carregar() as DadosOrbis;
  // ?codigo=ORB-012&aba=historico abre direto na demanda, qualquer que seja o projeto dela
  const pedida = page.url.searchParams.get('codigo')?.toUpperCase();
  const pastaDaPedida = inicial.fotos.filter((f) => f.cards?.some((c) => c.codigo === pedida)).at(-1);

  let dados = $state.raw(inicial);
  let agora = $state(agoraLocal());
  let projeto = $state((pastaDaPedida ? pastaDaPedida.pasta ?? inicial.prefixo : lerContextoBarra().projeto ?? projetoAtivo(inicial)).toUpperCase());
  let busca = $state(page.url.searchParams.get('q') ?? '');
  let filtro = $state('abertas');
  let gaveta = $state(false);
  let aba = $state('dados');
  let editando = $state<string | undefined>(undefined);
  let rascunho = $state<Rascunho>(rascunhoDe());
  let erro = $state('');
  let aviso = $state('');
  let novaNota = $state('');
  let retrabalho = $state(false);
  let relogio: ReturnType<typeof setTimeout> | undefined;

  $effect(() => aoSalvar((d) => (dados = d as DadosOrbis)));
  $effect(() =>
  {
    const passo = setInterval(() => (agora = agoraLocal()), 60_000);
    return () => clearInterval(passo);
  });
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

  const leitura = $derived(somenteLeitura());
  const pessoas = $derived(dados.pessoas.filter((p) => !p.removidaDaOrganizacao).map((p) => ({ id: p.id, label: p.nome })));
  const nomePessoa = (id?: string) => dados.pessoas.find((p) => p.id === id)?.nome ?? id ?? '';
  const cards = $derived(fotoDoProjeto(dados, projeto)?.cards ?? []);
  const atual = $derived(editando ? cards.find((c) => c.codigo === editando) : undefined);
  const medidas = $derived(medirHoras(dados, agora));
  const rodando = $derived(new Set(Object.entries(dados.etapasOrbis ?? {}).filter(([, etapas]) => etapas.some((e) => situacaoDaEtapa(e) === 'rodando')).map(([codigo]) => codigo)));
  const statusOpcoes = $derived([...new Set(['Novo', 'Planejado', 'Em andamento', 'Em revisão', 'Bloqueado', 'Resolvido', ...cards.map((c) => c.statusCard).filter((s): s is string => !!s)])]);
  const linhas = $derived(
    cards
      .filter((c) => filtro === 'todas' || (filtro === 'rodando' ? rodando.has(c.codigo) : !estaConcluido(c)))
      .filter((c) => !busca || semAcento(`${c.codigo} ${c.titulo ?? ''} ${c.sistema ?? ''}`).includes(semAcento(busca)))
      .sort((a, b) => b.codigo.localeCompare(a.codigo, 'pt-BR', { numeric: true })),
  );
  const dataCurta = (iso?: string) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(2, 4)}` : '');
  const horasBr = (n: number) => `${n.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}h`;
  const vazio = $derived(!cards.length ? `Nenhuma demanda em ${projeto} ainda.` : filtro === 'rodando' && !busca ? 'Nenhuma etapa rodando agora. Use o botão de começar na linha da demanda.' : 'Nenhuma demanda com esse filtro.');

  function horasDe(c: CardSnapshot): string
  {
    const reais = horasReais(dados, c.codigo, medidas);
    if (reais === undefined) return c.horasEstimadas ? horasBr(c.horasEstimadas) : '';
    return c.horasEstimadas ? `${horasBr(reais)} de ${horasBr(c.horasEstimadas)}` : `${horasBr(reais)} reais`;
  }

  function avisar(texto: string)
  {
    aviso = texto;
    clearTimeout(relogio);
    relogio = setTimeout(() => (aviso = ''), 2500);
  }

  function mexer(mudar: (dados: DadosOrbis, por: string, em: string) => void): boolean
  {
    erro = '';
    // lê de novo: outra aba ou a nuvem pode ter gravado depois que a tela abriu
    const frescos = carregar() as DadosOrbis;
    agora = agoraLocal();
    try
    {
      mudar(frescos, lerSessao()?.nome || frescos.identificacao.elaboradoPor || 'Sem nome', agora);
    }
    catch (e)
    {
      erro = e instanceof Error ? e.message : 'Não consegui salvar.';
      return false;
    }
    dados = frescos;
    salvar(frescos);
    return true;
  }

  function abrir(codigo?: string, qual = 'dados')
  {
    erro = '';
    editando = codigo;
    aba = codigo ? qual : 'dados';
    novaNota = '';
    retrabalho = false;
    preencher();
    gaveta = true;
  }

  function preencher()
  {
    const card = editando ? cards.find((c) => c.codigo === editando) : undefined;
    rascunho = rascunhoDe(card ? camposDe(card, dados.demandasExtras?.[card.codigo]) : undefined);
  }

  // etapa e conclusão mudam o status do card: o formulário não pode devolver o valor antigo
  function mexerNaEtapa(mudar: (dados: DadosOrbis, por: string, em: string) => void)
  {
    if (!mexer(mudar) || !atual) return;
    rascunho.status = atual.statusCard ?? '';
    rascunho.etapa = atual.etapaAtual ?? '';
  }

  function alternarEtapa(c: CardSnapshot)
  {
    const etapa = etapaAtualDe(etapasDe(dados, c));
    if (!etapa) return;
    const terminar = situacaoDaEtapa(etapa) === 'rodando';
    if (mexer((d, por, em) => (terminar ? concluirEtapa : comecarEtapa)(d, projeto, c.codigo, etapa.id, por, em))) avisar(`${c.codigo}: ${etapa.nome} ${terminar ? 'concluída' : 'rodando'}`);
  }

  function concluir()
  {
    const codigo = editando;
    const foto = fotoDoProjeto(dados, projeto);
    if (!codigo || !foto) return;
    if (!mexer((d, por, em) => { concluirDemanda(d, segundaDaSemana(em.slice(0, 10)), fotoDoProjeto(d, projeto)!, codigo, por, em); })) return;
    gaveta = false;
    avisar(`${codigo} concluída`);
  }

  function anotar()
  {
    const codigo = editando;
    if (!codigo || !novaNota.trim()) return;
    if (!mexer((d, por, em) => { comentarDemanda(d, codigo, novaNota, por, em, retrabalho, projeto); })) return;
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
    let codigo = editando;
    const ok = mexer((d, por, em) =>
    {
      const campos = camposDoRascunho(rascunho);
      codigo = (editando ? editarDemanda(d, editando, campos, por, em, projeto) : criarDemanda(d, campos, por, em, projeto)).codigo;
    });
    if (!ok) return;
    gaveta = false;
    avisar(editando ? `${codigo} salva` : `${codigo} criada`);
  }

  if (pedida && pastaDaPedida && fotoDoProjeto(inicial, (pastaDaPedida.pasta ?? inicial.prefixo).toUpperCase())?.cards.some((c) => c.codigo === pedida)) abrir(pedida, page.url.searchParams.get('aba') ?? 'dados');
</script>

<main class="pagina">
  <header class="topo">
    <h1>Demandas de {projeto}</h1>
    <div class="busca"><Input label="Buscar" type="search" bind:value={busca} placeholder="DEV-120 ou palavra" /></div>
    <SegmentedControl label="Mostrar" bind:value={filtro} options={[{ id: 'abertas', label: 'Abertas' }, { id: 'rodando', label: rodando.size ? `Rodando ${rodando.size}` : 'Rodando' }, { id: 'todas', label: 'Todas' }]} />
    {#if !leitura}<Button variant="primary" onclick={() => abrir()}>Nova demanda</Button>{/if}
  </header>

  {#if erro && !gaveta}<p class="erro" role="alert">{erro}</p>{/if}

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
            <td class="etapa">{c.etapaAtual ?? ''}{#if rodando.has(c.codigo)}<small class="rodando">rodando</small>{/if}</td>
            <td>{c.statusCard ?? ''}</td>
            <td class="num prazo">{dataCurta(c.vencimento)}</td>
            <td class="num">{horasDe(c)}</td>
            <td class="acoes">
              <div>
                {#if !leitura && !estaConcluido(c) && etapaAtualDe(etapasDe(dados, c))}
                  <IconButton label={`${rodando.has(c.codigo) ? 'Concluir' : 'Começar'} etapa de ${c.codigo}`} size="compact" variant="ghost" onclick={() => alternarEtapa(c)}>
                    {#snippet icon()}<Icon name={rodando.has(c.codigo) ? 'check' : 'play'} />{/snippet}
                  </IconButton>
                {/if}
                <IconButton label={`Abrir ${c.codigo}`} size="compact" variant="ghost" onclick={() => abrir(c.codigo)}>
                  {#snippet icon()}<Icon name="edit" />{/snippet}
                </IconButton>
              </div>
            </td>
          </tr>
        {:else}
          <tr><td colspan="8" class="vazio">{vazio}</td></tr>
        {/each}
      </tbody>
    </table>
  </div>
</main>

<SideDrawer bind:open={gaveta} title={editando ?? 'Nova demanda'}>
  <div class="gaveta">
    {#if editando}
      <Tabs label="Partes da demanda" bind:value={aba} items={[{ id: 'dados', label: 'Dados' }, { id: 'etapas', label: 'Etapas' }, { id: 'historico', label: 'Histórico' }]} />
    {/if}
    {#if erro}<p class="erro" role="alert">{erro}</p>{/if}

    {#if atual && aba !== 'dados'}
      <p class="qual">{atual.titulo}</p>
    {/if}

    {#if atual && aba === 'etapas'}
      <EtapasDemanda {dados} card={atual} {projeto} {agora} {medidas} {pessoas} {leitura} gravar={mexerNaEtapa} concluir={estaConcluido(atual) ? undefined : concluir} />
    {:else if editando && aba === 'historico'}
      {#if !leitura}
        <form class="nova-nota" onsubmit={(e) => { e.preventDefault(); anotar(); }}>
          <Input label="Nova nota" bind:value={novaNota} placeholder="O que aconteceu, link ou decisão" />
          <label class="retrabalho"><input type="checkbox" bind:checked={retrabalho} /> Voltou para ajuste</label>
          <Button type="submit" disabled={!novaNota.trim()}>Anotar</Button>
        </form>
      {/if}
      <HistoricoDemanda {dados} codigo={editando} {agora} />
    {:else}
      <form class="gaveta" onsubmit={(e) => { e.preventDefault(); gravar(); }}>
        <FormDemanda bind:rascunho {pessoas} {statusOpcoes} {projeto} preparo={prepararSugestoes(dados, agora)} comEtapas={!!editando && !!dados.etapasOrbis?.[editando]} />
        <div class="rodape">
          <Button variant="ghost" onclick={() => (gaveta = false)}>Cancelar</Button>
          {#if !leitura}<Button variant="primary" type="submit">{editando ? 'Salvar' : 'Criar demanda'}</Button>{/if}
        </div>
      </form>
    {/if}
  </div>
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
    position: relative;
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
    min-width: 220px;
  }

  .titulo span,
  .titulo small
  {
    display: block;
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
  }

  .acoes div
  {
    display: flex;
    justify-content: flex-end;
    gap: var(--space-4);
  }

  .rodando
  {
    display: block;
    color: var(--color-ok);
    font-size: var(--font-size-label);
  }

  .qual
  {
    margin: 0;
    color: var(--color-ink);
    font-family: var(--font-ui);
    font-size: var(--font-size-ui);
    font-weight: 600;
    overflow-wrap: anywhere;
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

  @media (width <= 1100px)
  {
    /* no tablet em pé e no telefone cada demanda vira um bloco: código e ações em cima, título e dados embaixo */
    .tabela
    {
      border-width: 1px 0 0;
      border-radius: var(--radius-none);
      background: transparent;
    }

    thead
    {
      display: none;
    }

    tr
    {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-4) var(--space-12);
      padding: var(--space-8) 0;
      border-bottom: 1px solid var(--color-line);
    }

    td
    {
      padding: 0;
      border: 0;
    }

    td:empty
    {
      display: none;
    }

    .codigo
    {
      order: -3;
      flex: 1 1 auto;
    }

    td.acoes
    {
      order: -2;
      width: auto;
    }

    .acoes :global(button)
    {
      width: var(--space-40);
      height: var(--space-40);
    }

    td.titulo
    {
      order: -1;
      flex: 1 1 100%;
      min-width: 0;
    }

    .rodando
    {
      display: inline;
      margin-left: var(--space-4);
    }

    .prazo::before
    {
      content: 'Prazo ';
      color: var(--color-muted);
    }
  }
</style>
