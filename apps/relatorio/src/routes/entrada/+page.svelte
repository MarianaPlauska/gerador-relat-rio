<script lang="ts">
  import { agoraLocal } from '@supervisao/core';
  import { aoSalvar, carregar, salvar } from '#lib/armazenamento.ts';
  import { lerColagem } from '#lib/colagem.ts';
  import type { CamposDemanda, DadosOrbis } from '#lib/demandas/crudDemandas.ts';
  import {
    aceitarPedido, adiadasDaEntrada, adiarPedido, decididasDaEntrada, desfazerAceite, lerComoUmSo, lerPedidos, marcarDuplicada, ORIGENS,
    parecidasCom, pendentesDaEntrada, recusarPedido, registrarPedidos, voltarParaEntrada, type OrigemPedido, type PedidoEntrada,
  } from '#lib/demandas/entrada.ts';
  import PedidoDaEntrada, { type ModoPedido } from '#lib/demandas/PedidoDaEntrada.svelte';
  import { prepararSugestoes } from '#lib/demandas/sugestao.ts';
  import { projetoAtivo } from '#lib/minhasDemandas.ts';
  import { somenteLeitura } from '#lib/nuvem.svelte.ts';
  import { lerImagem } from '#lib/ocr.ts';
  import { ddmm } from '#lib/semana/organizarSemana.ts';
  import { lerSessao } from '#lib/sessao.ts';
  import { lerContextoBarra, listarProjetos } from '#lib/shell/contexto.ts';
  import { Button, EmptyState, Icon, IconButton, Input, Select, Tabs } from '#lib/ui/index.ts';

  const DECIDIDAS_NA_TELA = 20;

  const inicial = carregar() as DadosOrbis;
  let dados = $state.raw(inicial);
  let agora = $state(agoraLocal());
  let texto = $state('');
  let origem = $state<string>('Teams');
  let de = $state('');
  let projeto = $state((lerContextoBarra().projeto ?? projetoAtivo(inicial)).toUpperCase());
  let juntar = $state(false);
  let lendo = $state<number>();
  let erro = $state('');
  let aba = $state('decidir');
  let aberto = $state<{ id: string; modo: ModoPedido }>();
  let feito = $state.raw<{ texto: string; ids: string[]; codigo?: string }>();
  let todasDecididas = $state(false);

  const hoje = $derived(agora.slice(0, 10));
  const leitura = $derived(somenteLeitura());
  const projetos = $derived([...new Set(listarProjetos(dados, projeto).map((p) => p.toUpperCase()))]);
  const pessoas = $derived(dados.pessoas.filter((p) => !p.removidaDaOrganizacao).map((p) => ({ id: p.id, label: p.nome })));
  const pendentes = $derived(pendentesDaEntrada(dados, hoje));
  const doAvant = $derived(pendentes.filter((p) => p.cardAvant));
  const adiadas = $derived(adiadasDaEntrada(dados, hoje));
  const decididas = $derived(decididasDaEntrada(dados));
  const preparo = $derived(prepararSugestoes(dados, agora));
  const separados = $derived(lerPedidos(texto));
  const novos = $derived(juntar ? lerComoUmSo(texto) : separados);

  $effect(() => aoSalvar((d) => { dados = d as DadosOrbis; }));

  function gravar(mudar: (frescos: DadosOrbis, por: string, em: string) => void): boolean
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

  function colocar()
  {
    const quantos = novos.length;
    const ok = gravar((d, por, em) => registrarPedidos(d, novos.map((n) => ({ ...n, origem: origem as OrigemPedido, ...(de.trim() ? { de: de.trim() } : {}), projeto })), por, em));
    if (!ok) return;
    texto = '';
    de = '';
    juntar = false;
    aba = 'decidir';
    aberto = undefined;
    feito = { texto: quantos === 1 ? 'Pedido na entrada.' : `${quantos} pedidos na entrada.`, ids: [] };
  }

  async function colar(evento: ClipboardEvent)
  {
    const colado = lerColagem(evento);
    if (colado?.tipo !== 'imagem') return;
    evento.preventDefault();
    erro = '';
    lendo = 0;
    try
    {
      const lido = (await lerImagem(colado.imagem, (p) => (lendo = p), projeto)).trim();
      if (lido) texto = [texto.trim(), lido].filter(Boolean).join('\n');
      else erro = 'Não achei texto nesse print. Cole um print maior ou escreva o pedido.';
    }
    catch
    {
      erro = 'Não consegui ler o print. Cole de novo ou escreva o pedido.';
    }
    finally
    {
      lendo = undefined;
    }
  }

  function decidir(pedido: PedidoEntrada, mudar: (d: DadosOrbis, por: string, em: string) => PedidoEntrada)
  {
    let resultado: PedidoEntrada | undefined;
    if (!gravar((d, por, em) => { resultado = mudar(d, por, em); }) || !resultado) return;
    const r = resultado;
    const nome = r.cardAvant ?? 'Pedido';
    aberto = undefined;
    feito = {
      ids: [pedido.id],
      texto: r.estado === 'aceita' ? (r.cardAvant ? `${r.codigo} aceita.` : `${r.codigo} criada.`)
        : r.estado === 'adiada' ? `${nome} volta em ${ddmm(r.adiadaAte!)}.`
          : r.estado === 'recusada' ? `${nome} recusado.` : `${nome} marcado como repetido de ${r.codigo}.`,
      ...(r.estado === 'aceita' || r.estado === 'duplicada' ? { codigo: r.codigo! } : {}),
    };
  }

  const aceitar = (pedido: PedidoEntrada, campos: CamposDemanda) => decidir(pedido, (d, por, em) => aceitarPedido(d, pedido.id, campos, por, em));

  function aceitarTodas()
  {
    const ids = doAvant.map((p) => p.id);
    if (gravar((d, por, em) => { for (const id of ids) aceitarPedido(d, id, undefined, por, em); })) feito = { ids, texto: `${ids.length} demandas do AVANT aceitas.` };
  }

  function voltar(ids: string[])
  {
    const ok = gravar((d) =>
    {
      for (const id of ids)
      {
        if (d.entrada?.find((p) => p.id === id)?.estado === 'aceita') desfazerAceite(d, id);
        else voltarParaEntrada(d, id);
      }
    });
    if (ok) feito = undefined;
  }

  const decisao = (p: PedidoEntrada) =>
    p.estado === 'recusada' ? 'Recusado' : p.estado === 'duplicada' ? 'Repetido de' : p.cardAvant ? 'Aceito como' : 'Virou';
</script>

<svelte:head><title>Entrada · OrbisOS</title></svelte:head>

<main class="entrada">
  <header>
    <h1>Entrada</h1>
    <p>Todo pedido passa por aqui antes de virar demanda, venha do Teams, do e-mail, de uma reunião ou do AVANT.</p>
  </header>

  {#if !leitura}
    <form class="novo" onsubmit={(e) => { e.preventDefault(); colocar(); }}>
      <label class="area">
        <span>Novo pedido</span>
        <textarea rows={texto ? 5 : 2} bind:value={texto} onpaste={colar} placeholder="Escreva ou cole com Ctrl+V. Print também serve."></textarea>
      </label>
      {#if lendo !== undefined}<p role="status">Lendo o print, {Math.round(lendo * 100)}%</p>{/if}
      {#if texto.trim()}
        <div class="origem">
          <Select label="Veio por" bind:value={origem} options={ORIGENS.map((o) => ({ id: o, label: o }))} />
          <Input label="Quem pediu" bind:value={de} placeholder="Nome ou área" />
          {#if projetos.length > 1}<Select label="Projeto" bind:value={projeto} options={projetos.map((p) => ({ id: p, label: p }))} />{/if}
          <Button variant="primary" type="submit" disabled={!novos.length}>{novos.length > 1 ? `Colocar ${novos.length} pedidos` : 'Colocar na entrada'}</Button>
        </div>
        {#if separados.length > 1}
          <label class="opcao"><input type="checkbox" bind:checked={juntar} /> É um pedido só, não separar a lista em {separados.length}</label>
        {/if}
      {/if}
    </form>
  {/if}

  {#if erro}<p class="erro" role="alert">{erro}</p>{/if}
  {#if feito}
    <p class="feito" role="status">
      {feito.texto}
      {#if feito.codigo}<a href="/demandas?codigo={feito.codigo}">Abrir {feito.codigo}</a>{/if}
      {#if feito.ids.length}<Button variant="ghost" onclick={() => voltar(feito!.ids)}>Desfazer</Button>{/if}
    </p>
  {/if}

  <Tabs
    label="Pedidos"
    bind:value={aba}
    items={[
      { id: 'decidir', label: 'Para decidir', count: pendentes.length },
      { id: 'adiadas', label: 'Adiados', count: adiadas.length },
      { id: 'decididas', label: 'Decididos', count: decididas.length },
    ]}
  />

  {#if aba === 'decidir'}
    {#if doAvant.length > 1 && !leitura}
      <div class="avant">
        <p>{doAvant.length} são cards novos do AVANT, dos últimos 7 dias.</p>
        <Button variant="ghost" onclick={aceitarTodas}>Aceitar todos do AVANT</Button>
      </div>
    {/if}
    <ul>
      {#each pendentes as pedido (pedido.id)}
        <PedidoDaEntrada
          {pedido}
          {preparo}
          {pessoas}
          {leitura}
          parecidas={parecidasCom(dados, pedido, hoje)}
          variosProjetos={projetos.length > 1}
          modo={aberto?.id === pedido.id ? aberto.modo : undefined}
          aomodo={(modo) => (aberto = modo ? { id: pedido.id, modo } : undefined)}
          aceitar={(campos) => aceitar(pedido, campos)}
          adiar={(ate) => decidir(pedido, (d, por, em) => adiarPedido(d, pedido.id, ate, por, em))}
          recusar={(motivo) => decidir(pedido, (d, por, em) => recusarPedido(d, pedido.id, motivo, por, em))}
          repetir={(codigo) => decidir(pedido, (d, por, em) => marcarDuplicada(d, pedido.id, codigo, por, em))}
        />
      {/each}
    </ul>
    {#if !pendentes.length}
      <EmptyState title="Nada esperando decisão" text="Cole um pedido no campo acima. Os cards novos do AVANT aparecem aqui sozinhos depois que você registra o painel do dia." />
    {/if}
  {:else if aba === 'adiadas'}
    <ul>
      {#each adiadas as p (p.id)}
        <li class="simples">
          <p><b>{p.titulo}</b><span>{p.cardAvant ?? p.origem}{p.de ? `, de ${p.de}` : ''}. Volta em {ddmm(p.adiadaAte!)}</span></p>
          {#if !leitura}<IconButton label="Trazer de volta agora" variant="ghost" onclick={() => voltar([p.id])}>{#snippet icon()}<Icon name="undo" />{/snippet}</IconButton>{/if}
        </li>
      {/each}
    </ul>
    {#if !adiadas.length}<EmptyState title="Nenhum pedido adiado" text="O que você adiar fica aqui e volta sozinho para decidir na data escolhida." />{/if}
  {:else}
    <ul>
      {#each todasDecididas ? decididas : decididas.slice(0, DECIDIDAS_NA_TELA) as p (p.id)}
        <li class="simples">
          <p>
            <b>{p.cardAvant ? `${p.cardAvant}, ` : ''}{p.titulo}</b>
            <span>{decisao(p)}{' '}{#if p.codigo}<a href="/demandas?codigo={p.codigo}">{p.codigo}</a>{' '}{/if}em {ddmm(p.decididaEm!)}, por {p.decididaPor}{p.motivo ? `. Motivo: ${p.motivo}` : ''}</span>
          </p>
          {#if !leitura && p.estado !== 'aceita'}<IconButton label="Voltar para a entrada" variant="ghost" onclick={() => voltar([p.id])}>{#snippet icon()}<Icon name="undo" />{/snippet}</IconButton>{/if}
        </li>
      {/each}
    </ul>
    {#if decididas.length > DECIDIDAS_NA_TELA && !todasDecididas}
      <div><Button variant="ghost" onclick={() => (todasDecididas = true)}>Mostrar mais {decididas.length - DECIDIDAS_NA_TELA}</Button></div>
    {/if}
    {#if !decididas.length}<EmptyState title="Nenhuma decisão ainda" text="Tudo o que você aceitar, recusar ou marcar como repetido fica guardado aqui, com a data e o motivo." />{/if}
  {/if}
</main>

<style>
  .entrada
  {
    display: grid;
    align-content: start;
    gap: var(--space-16);
    max-width: 1120px;
  }

  h1
  {
    margin: 0;
    color: var(--color-ink);
    font-family: var(--font-display);
    font-size: var(--font-size-lg);
    font-weight: 600;
  }

  p
  {
    margin: 0;
    color: var(--color-muted);
    font-family: var(--font-ui);
    font-size: var(--font-size-label);
    line-height: 1.5;
  }

  ul
  {
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .novo
  {
    display: grid;
    gap: var(--space-12);
    margin-bottom: var(--space-8);
  }

  .area
  {
    display: grid;
    gap: var(--space-4);
    color: var(--color-muted);
    font-family: var(--font-ui);
    font-size: var(--font-size-label);
    font-weight: 600;
  }

  textarea
  {
    padding: var(--space-12);
    resize: vertical;
    border: 1px solid var(--color-line-strong);
    border-radius: var(--radius-control);
    background: var(--color-field);
    color: var(--color-ink);
    font-family: var(--font-ui);
    font-size: var(--font-size-md);
    line-height: 1.5;
  }

  textarea:focus-visible
  {
    outline: 2px solid var(--color-accent);
    outline-offset: 2px;
  }

  .origem
  {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(10rem, 14rem));
    align-items: end;
    gap: var(--space-12);
  }

  .opcao
  {
    display: flex;
    align-items: center;
    gap: var(--space-8);
    color: var(--color-ink);
    font-family: var(--font-ui);
    font-size: var(--font-size-label);
  }

  .feito,
  .avant
  {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-4) var(--space-12);
  }

  .feito { color: var(--color-ink); }
  .avant { justify-content: space-between; }
  .erro { color: var(--color-danger); }

  a { color: var(--color-accent); }

  .simples
  {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-16);
    padding: var(--space-12) 0;
    border-bottom: 1px solid var(--color-line);
  }

  .simples p { display: grid; gap: var(--space-4); min-width: 0; overflow-wrap: anywhere; }
  .simples b { color: var(--color-ink); font-weight: 600; }

  @media (width <= 640px)
  {
    .origem { grid-template-columns: minmax(0, 1fr); }
    .opcao { min-height: var(--space-40); }
    .entrada :global(button) { min-height: var(--space-40); }
  }
</style>
