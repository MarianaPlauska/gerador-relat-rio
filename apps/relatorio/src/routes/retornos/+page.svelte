<script lang="ts">
  import { agoraLocal, estaConcluido, marcasAtuais, nomesMarca, pontosDoRelatorio, resumirRetornos, type CardSnapshot, type Publicacao, type RespostaInterativa } from '@supervisao/core';
  import { goto } from '$app/navigation';
  import { page } from '$app/state';
  import { carregar, salvarAgora, type Dados, type TratativaRetorno } from '#lib/armazenamento.ts';
  import { apagarResposta, enviarResposta, excluirPublicacao, linkDe, mudarAtivo, minhasPublicacoes, ouvirRespostas } from '#lib/links.ts';
  import type { DadosOrbis } from '#lib/demandas/crudDemandas.ts';
  import { jaNaEntrada, lerComoUmSo, registrarPedidos } from '#lib/demandas/entrada.ts';
  import { projetoAtivo } from '#lib/minhasDemandas.ts';
  import { nuvem, textoDoErro } from '#lib/nuvem.svelte.ts';
  import { cardVinculadoDaResposta, chaveTratativa, sincronizarRetornosComDados } from '#lib/retornosResumo.svelte.ts';
  import { copiar } from '#lib/saidas.ts';
  import { lerSessao } from '#lib/sessao.ts';
  import { lerContextoBarra } from '#lib/shell/contexto.ts';

  let dados = $state<Dados>(carregar());
  let rascunhosResposta = $state<Record<string, string>>({});
  let respondendoId = $state('');
  let salvandoTratativa = $state('');

  const mapaCards = $derived.by(() =>
  {
    const mapa = new Map<string, CardSnapshot>();
    for (const snap of [...dados.fotos].sort((a, b) => a.data.localeCompare(b.data)))
    {
      for (const c of snap.cards ?? []) mapa.set(c.codigo.trim().toUpperCase(), c);
    }
    return mapa;
  });

  function tratativaDe(r: RespostaInterativa): TratativaRetorno | undefined
  {
    if (!codigoAberto || !r.id) return undefined;
    return dados.tratativasRetorno?.[chaveTratativa(codigoAberto, r.id)];
  }

  function resumoCardVinculado(r: RespostaInterativa): string
  {
    const card = cardVinculadoDaResposta(r, mapaCards);
    if (!card) return '';
    const status = estaConcluido(card) ? 'Concluída na semana' : (card.statusCard || 'Em aberto');
    return `${card.codigo}: ${status}`;
  }

  async function salvarTratativa(r: RespostaInterativa, status: TratativaRetorno['status'], respostaTexto?: string)
  {
    if (!codigoAberto || !r.id) return;
    salvandoTratativa = r.id;
    try
    {
      const chave = chaveTratativa(codigoAberto, r.id);
      const anterior = dados.tratativasRetorno?.[chave];
      const limpo = respostaTexto?.trim();
      dados.tratativasRetorno = {
        ...dados.tratativasRetorno,
        [chave]: {
          status,
          ...(limpo ? { resposta: limpo } : anterior?.resposta ? { resposta: anterior.resposta } : {}),
          atualizadoEm: agoraLocal(),
        },
      };
      if (limpo)
      {
        const autor = dados.identificacao.elaboradoPor?.trim() || 'Mariana Coutinho';
        await enviarResposta(codigoAberto, {
          secaoId: r.secaoId,
          ...(r.itemId ? { itemId: r.itemId } : {}),
          texto: `Resposta a ${r.nome}: ${limpo}`,
          nome: autor,
          em: agoraLocal(),
        }).catch(() => {});
        rascunhosResposta = { ...rascunhosResposta, [r.id]: '' };
        respondendoId = '';
      }
      sincronizarRetornosComDados($state.snapshot(dados) as Dados);
      await salvarAgora($state.snapshot(dados) as Dados);
    }
    catch (e)
    {
      erro = textoDoErro(e);
    }
    finally
    {
      salvandoTratativa = '';
    }
  }

  const refDoRetorno = (r: RespostaInterativa) => `retorno:${chaveTratativa(codigoAberto ?? '', r.id)}`;

  async function mandarParaEntrada(r: RespostaInterativa)
  {
    const vinculado = cardVinculadoDaResposta(r, mapaCards);
    const lido = lerComoUmSo(r.texto)[0];
    const titulo = lido?.titulo || pontos.find((p) => p.secaoId === r.secaoId && p.itemId === r.itemId)?.rotulo || r.secaoId;
    const novos = $state.snapshot(dados) as DadosOrbis;
    registrarPedidos(novos, [{
      titulo,
      descricao: [lido?.descricao, vinculado ? `Comentário no link sobre ${vinculado.codigo}.` : ''].filter(Boolean).join('\n') || undefined,
      origem: 'Retorno',
      de: r.nome,
      projeto: lerContextoBarra().projeto ?? projetoAtivo(novos),
      referencia: refDoRetorno(r),
    }], lerSessao()?.nome || novos.identificacao.elaboradoPor || 'Sem nome', agoraLocal());
    dados = novos;
    try
    {
      await salvarAgora(novos);
    }
    catch (e)
    {
      erro = textoDoErro(e);
    }
  }

  type Item = { codigo: string } & Publicacao;
  const chaveVisto = 'orbisos-retornos-visto';

  let lista = $state<Item[]>([]);
  let carregando = $state(false);
  let erro = $state('');
  let respostas = $state<RespostaInterativa[]>([]);
  let copiado = $state('');
  // não reativo de propósito: o efeito de baixo grava aqui ao sair da tela
  let visto = lerVisto();
  // o "desde" fica fixo enquanto a pessoa lê, para o que era novo continuar destacado
  let desde = $state('');

  const codigoAberto = $derived(page.url.searchParams.get('c'));
  const aberto = $derived(lista.find((x) => x.codigo === codigoAberto));
  const logada = $derived(nuvem.estado === 'ok' || nuvem.estado === 'sincronizando' || nuvem.estado === 'erro');

  function lerVisto(): Record<string, string>
  {
    try
    {
      return JSON.parse(localStorage.getItem(chaveVisto) ?? '{}') as Record<string, string>;
    }
    catch
    {
      return {};
    }
  }

  async function carregarLista()
  {
    carregando = true;
    erro = '';
    try
    {
      lista = await minhasPublicacoes();
    }
    catch (e)
    {
      erro = e instanceof Error && !('code' in e) ? e.message : textoDoErro(e);
    }
    finally
    {
      carregando = false;
    }
  }

  // espera o Firebase dizer se há conta conectada antes de buscar
  $effect(() =>
  {
    if (nuvem.estado === 'desligada' || nuvem.estado === 'sem_login') return;
    carregarLista();
  });

  $effect(() =>
  {
    const codigo = codigoAberto;
    respostas = [];
    if (!codigo || !logada) return;
    desde = visto[codigo] ?? '';
    let parar: (() => void) | undefined;
    let ativo = true;
    ouvirRespostas(codigo, (r) => (respostas = r), (e) => (erro = textoDoErro(e))).then((p) =>
    {
      if (ativo) parar = p;
      else p();
    });
    return () =>
    {
      ativo = false;
      parar?.();
      // saiu da tela: tudo o que chegou até agora conta como visto
      visto = { ...visto, [codigo]: agoraLocal() };
      try
      {
        localStorage.setItem(chaveVisto, JSON.stringify(visto));
      }
      catch
      {
        // sem armazenamento: tudo volta a aparecer como novo
      }
    };
  });

  const resumo = $derived(resumirRetornos(respostas, desde));
  const pontos = $derived(aberto ? pontosDoRelatorio(aberto.conteudo) : []);
  const atuais = $derived(marcasAtuais(respostas));
  const porPonto = (secaoId: string, itemId?: string) => respostas.filter((r) => r.secaoId === secaoId && (r.itemId ?? undefined) === itemId);
  const marcasDoPonto = (secaoId: string, itemId?: string) => atuais.filter((r) => r.secaoId === secaoId && (r.itemId ?? undefined) === itemId);
  const gerais = $derived(respostas.filter((r) => r.secaoId === 'geral'));
  const hora = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)} ${iso.slice(11, 16)}`;

  async function copiarLink(codigo: string)
  {
    await copiar(linkDe(codigo));
    copiado = codigo;
    setTimeout(() => (copiado = ''), 2000);
  }

  async function alternar(x: Item)
  {
    try
    {
      await mudarAtivo(x.codigo, !x.ativo);
      lista = lista.map((i) => (i.codigo === x.codigo ? { ...i, ativo: !x.ativo } : i));
    }
    catch (e)
    {
      erro = textoDoErro(e);
    }
  }

  async function excluir(x: Item)
  {
    if (!confirm(`Excluir o link "${x.conteudo.titulo}" e todas as respostas recebidas? Quem tiver o link deixa de abrir.`)) return;
    try
    {
      await excluirPublicacao(x.codigo);
      lista = lista.filter((i) => i.codigo !== x.codigo);
      if (codigoAberto === x.codigo) goto('/retornos');
    }
    catch (e)
    {
      erro = textoDoErro(e);
    }
  }

  async function apagar(r: RespostaInterativa)
  {
    if (!r.id || !codigoAberto || !confirm('Apagar esta resposta?')) return;
    try
    {
      await apagarResposta(codigoAberto, r.id);
    }
    catch (e)
    {
      erro = textoDoErro(e);
    }
  }
</script>

<main>
  <h1>Retornos dos links</h1>

  {#if nuvem.estado === 'desligada'}
    <section class="cartao"><p>Os links dependem da nuvem, que ainda está desligada. Veja <a href="/perfil">Meu perfil</a>.</p></section>
  {:else if nuvem.verificando}
    <section class="cartao"><p class="dica">Verificando sua conta na nuvem...</p></section>
  {:else if !logada}
    <section class="cartao">
      <h2>Conecte sua conta na nuvem</h2>
      <p>Sua sessão atual está apenas no modo local deste navegador. Para ver os relatórios publicados e as respostas recebidas, entre com seu e-mail e senha.</p>
      <p><a class="botao principal" href="/entrar?modo=conta">Entrar com e-mail e senha</a></p>
    </section>
  {:else}
    {#if erro}<p class="aviso">{erro}</p>{/if}

    {#if aberto}
      {@const r = aberto.conteudo}
      <div class="topo-detalhe">
        <button onclick={() => goto('/retornos')}>&larr; Todos os links</button>
        <button onclick={() => copiarLink(aberto.codigo)}>{copiado === aberto.codigo ? 'Link copiado!' : 'Copiar link'}</button>
        <button onclick={() => alternar(aberto)}>{aberto.ativo ? 'Desativar link' : 'Reativar link'}</button>
      </div>
      <h2>{r.titulo} <small>{r.periodo}</small></h2>
      <p class="dica">{aberto.ativo ? 'Link ativo.' : 'Link desativado: ninguém consegue abrir nem responder.'} Publicado em {hora(aberto.criadoEm)}{aberto.atualizadoEm !== aberto.criadoEm ? `, atualizado em ${hora(aberto.atualizadoEm)}` : ''}.</p>

      <div class="kpis">
        <div class="cartao"><span class="etiqueta">pessoas</span><strong>{resumo.pessoas.length}</strong><small>{resumo.pessoas.join(', ') || 'ninguém respondeu ainda'}</small></div>
        <div class="cartao"><span class="etiqueta">novas</span><strong>{resumo.novas}</strong><small>desde a última visita</small></div>
        <div class="cartao"><span class="etiqueta">concordo</span><strong class="verde-t">{resumo.marcas.concordo}</strong><small>{resumo.marcas.ciente} ciente</small></div>
        <div class="cartao"><span class="etiqueta">dúvidas</span><strong class:amarelo-t={resumo.marcas.duvida}>{resumo.marcas.duvida}</strong><small>{resumo.comentarios} comentários</small></div>
      </div>

      {#if resumo.duvidas.length}
        <section class="cartao">
          <h2>Dúvidas para responder</h2>
          <ul class="simples">
            {#each resumo.duvidas as d (d.id)}
              {@const trat = tratativaDe(d)}
              {@const vinculo = resumoCardVinculado(d)}
              <li class:resolvida={trat?.status === 'resolvido' || trat?.status === 'arquivado'}>
                <div>
                  <b>{d.nome}</b>: {pontos.find((p) => p.secaoId === d.secaoId && p.itemId === d.itemId)?.rotulo ?? d.secaoId}
                  <span class="dica">{hora(d.em)}</span>
                  {#if vinculo}<span class="dica"> · {vinculo}</span>{/if}
                  {#if trat?.status && trat.status !== 'aberto'}<span class="dica"> · {trat.status}</span>{/if}
                  {#if trat?.resposta}<p class="resp-salva">Resposta: {trat.resposta}</p>{/if}
                </div>
                <div class="acoes-retorno">
                  <button class="link" onclick={() => (respondendoId = respondendoId === d.id ? '' : (d.id ?? ''))}>responder</button>
                  <button class="link" disabled={salvandoTratativa === d.id} onclick={() => salvarTratativa(d, trat?.status === 'resolvido' ? 'aberto' : 'resolvido')}>
                    {trat?.status === 'resolvido' ? 'reabrir' : 'resolver'}
                  </button>
                  <button class="link" disabled={salvandoTratativa === d.id} onclick={() => salvarTratativa(d, trat?.status === 'arquivado' ? 'aberto' : 'arquivado')}>
                    {trat?.status === 'arquivado' ? 'desarquivar' : 'arquivar'}
                  </button>
                  {@render paraEntrada(d)}
                </div>
                {#if respondendoId === d.id && d.id}
                  <div class="campo-resp">
                    <input
                      type="text"
                      placeholder="Escreva a resposta e confirme"
                      value={rascunhosResposta[d.id] ?? ''}
                      oninput={(e) => (rascunhosResposta = { ...rascunhosResposta, [d.id!]: e.currentTarget.value })}
                    />
                    <button
                      disabled={!(rascunhosResposta[d.id] ?? '').trim() || salvandoTratativa === d.id}
                      onclick={() => salvarTratativa(d, 'resolvido', rascunhosResposta[d.id!])}
                    >
                      Enviar e resolver
                    </button>
                  </div>
                {/if}
              </li>
            {/each}
          </ul>
        </section>
      {/if}

      <section class="cartao">
        <h2>Ponto a ponto</h2>
        <table>
          <thead><tr><th>Ponto</th><th>Marcas</th><th>Comentários</th></tr></thead>
          <tbody>
            {#each pontos as p (`${p.secaoId}/${p.itemId ?? ''}`)}
              {@const marcas = marcasDoPonto(p.secaoId, p.itemId)}
              {@const comentarios = porPonto(p.secaoId, p.itemId).filter((x) => x.texto.trim())}
              <tr>
                <td class="ponto">{p.rotulo}</td>
                <td>
                  {#each marcas as m (m.id)}
                    <span class="pilula marca-{m.marca}" title={hora(m.em)}>{m.nome}: {nomesMarca[m.marca!]}</span>
                  {:else}
                    <span class="dica">-</span>
                  {/each}
                </td>
                <td>
                  {#each comentarios as c (c.id)}
                    {@const trat = tratativaDe(c)}
                    {@const vinculo = resumoCardVinculado(c)}
                    <div class="comentario" class:novo={c.em > desde} class:resolvida={trat?.status === 'resolvido' || trat?.status === 'arquivado'}>
                      <b>{c.nome}</b> <span class="dica">{hora(c.em)}</span>{#if vinculo} <span class="dica">· {vinculo}</span>{/if}{#if trat?.status && trat.status !== 'aberto'} <span class="dica">· {trat.status}</span>{/if}<br />{c.texto}
                      {#if trat?.resposta}<p class="resp-salva">Resposta: {trat.resposta}</p>{/if}
                      <div class="acoes-retorno">
                        <button class="link" onclick={() => (respondendoId = respondendoId === c.id ? '' : (c.id ?? ''))}>responder</button>
                        <button class="link" disabled={salvandoTratativa === c.id} onclick={() => salvarTratativa(c, trat?.status === 'resolvido' ? 'aberto' : 'resolvido')}>
                          {trat?.status === 'resolvido' ? 'reabrir' : 'resolver'}
                        </button>
                        <button class="link" disabled={salvandoTratativa === c.id} onclick={() => salvarTratativa(c, trat?.status === 'arquivado' ? 'aberto' : 'arquivado')}>
                          {trat?.status === 'arquivado' ? 'desarquivar' : 'arquivar'}
                        </button>
                        {@render paraEntrada(c)}
                        <button class="link" onclick={() => apagar(c)}>apagar</button>
                      </div>
                      {#if respondendoId === c.id && c.id}
                        <div class="campo-resp">
                          <input
                            type="text"
                            placeholder="Escreva a resposta"
                            value={rascunhosResposta[c.id] ?? ''}
                            oninput={(e) => (rascunhosResposta = { ...rascunhosResposta, [c.id!]: e.currentTarget.value })}
                          />
                          <button
                            disabled={!(rascunhosResposta[c.id] ?? '').trim() || salvandoTratativa === c.id}
                            onclick={() => salvarTratativa(c, 'resolvido', rascunhosResposta[c.id!])}
                          >
                            Enviar e resolver
                          </button>
                        </div>
                      {/if}
                    </div>
                  {/each}
                </td>
              </tr>
            {/each}
          </tbody>
        </table>
      </section>

      {#if gerais.length}
        <section class="cartao">
          <h2>Comentários gerais</h2>
          {#each gerais as c (c.id)}
            <p class="comentario" class:novo={c.em > desde}>
              <b>{c.nome}</b> <span class="dica">{hora(c.em)}</span><br />{c.texto}
              {@render paraEntrada(c)}
              <button class="link" onclick={() => apagar(c)}>apagar</button>
            </p>
          {/each}
        </section>
      {/if}
    {:else}
      {#if carregando}
        <p class="dica">Buscando seus links...</p>
      {:else if !lista.length}
        <section class="cartao">
          <h2>Nenhum link publicado</h2>
          <p>Na tela Relatório, escolha um modelo (o <b>Interativo</b> foi feito para isso) e clique em <b>Publicar link</b>. Depois mande o endereço para quem precisa validar.</p>
          <a class="botao" href="/relatorio">Ir para Relatório</a>
        </section>
      {:else}
        <div class="grade">
          {#each lista as x (x.codigo)}
            <article class="cartao">
              <strong>{x.conteudo.titulo}</strong>
              <span class="dica">{x.conteudo.periodo} - publicado em {hora(x.criadoEm)}</span>
              <span class="pilula" class:verde={x.ativo} class:atencao={!x.ativo}>{x.ativo ? 'ativo' : 'desativado'}</span>
              <div class="botoes">
                <a class="botao principal" href="/retornos?c={x.codigo}">Ver respostas</a>
                <button onclick={() => copiarLink(x.codigo)}>{copiado === x.codigo ? 'Copiado!' : 'Copiar link'}</button>
                <button onclick={() => alternar(x)}>{x.ativo ? 'Desativar' : 'Reativar'}</button>
                <button class="perigo" onclick={() => excluir(x)}>Excluir</button>
              </div>
            </article>
          {/each}
        </div>
      {/if}
    {/if}
  {/if}
</main>

{#snippet paraEntrada(r: RespostaInterativa)}
  {#if jaNaEntrada(dados as DadosOrbis, refDoRetorno(r))}
    <a class="link" href="/entrada">na entrada</a>
  {:else}
    <button class="link" onclick={() => mandarParaEntrada(r)}>mandar para a entrada</button>
  {/if}
{/snippet}

<style>
  .grade
  {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(300px, 1fr));
    gap: var(--space-16);
  }
  .grade article
  {
    display: grid;
    gap: var(--space-8);
    margin-top: 0;
    align-content: start;
  }
  .botoes, .topo-detalhe
  {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }
  .acoes-retorno
  {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
    margin-top: 4px;
  }
  .campo-resp
  {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin-top: 6px;
  }
  .campo-resp input { flex: 1; min-width: 180px; }
  .resp-salva { margin: 4px 0 0; font-size: var(--font-size-label); opacity: 0.85; }
  .resolvida { opacity: 0.6; }
  .topo-detalhe
  {
    margin-bottom: var(--space-24);
  }
  .botoes button, .botoes a
  {
    font-size: var(--font-size-ui);
    padding: 5px 10px;
  }
  .perigo
  {
    color: var(--vermelho);
  }
  h2 small
  {
    color: var(--suave);
    font-weight: 400;
    font-size: var(--font-size-label);
  }
  .kpis
  {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(170px, 1fr));
    gap: var(--space-16);
    margin: var(--space-16) 0;
  }
  .kpis .cartao
  {
    margin-top: 0;
    display: grid;
    gap: 2px;
  }
  .kpis strong
  {
    font-family: var(--fonte-maquina);
    font-size: var(--font-size-lg);
  }
  .kpis small
  {
    color: var(--suave);
  }
  .verde-t
  {
    color: var(--verde);
  }
  .amarelo-t
  {
    color: var(--amarelo);
  }
  .simples
  {
    margin: 0;
    padding-left: var(--space-24);
    display: grid;
    gap: var(--space-4);
  }
  .ponto
  {
    max-width: 320px;
  }
  .pilula
  {
    margin: 0 4px 4px 0;
  }
  .marca-ciente
  {
    background: var(--azul-fundo);
    color: var(--azul);
  }
  .marca-concordo
  {
    background: var(--verde-fundo);
    color: var(--verde);
  }
  .marca-duvida
  {
    background: var(--amarelo-fundo);
    color: var(--amarelo);
  }
  .comentario
  {
    margin: 0 0 var(--space-8);
    padding: var(--space-8);
    background: var(--superficie-2);
    border-radius: var(--raio-pequeno);
    font-size: var(--font-size-label);
  }
  .comentario.novo
  {
    border-left: 3px solid var(--marca);
  }
  .link
  {
    border: none;
    background: none;
    padding: 0;
    color: var(--suave);
    text-decoration: underline;
    font-size: var(--font-size-ui);
    margin-left: var(--space-8);
  }
</style>
