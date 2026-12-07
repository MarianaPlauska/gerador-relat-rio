<script lang="ts">
  import { goto } from '$app/navigation';
  import { agoraLocal, segundaDaSemana, somarDias } from '@supervisao/core';
  import { carregar, salvar, salvarAgora, type ConfigLinkVivo, type Dados } from '#lib/armazenamento.ts';
  import { linkDe, nuvemLigada } from '#lib/links.ts';
  import { acharModelo } from '#lib/modelos.ts';
  import { nuvem } from '#lib/nuvem.svelte.ts';
  import { retornosResumo } from '#lib/retornosResumo.svelte.ts';
  import { dataCurta, semanasDisponiveis } from '#lib/semana.ts';
  import { chaveLinkVivo, desativarLinkVivo, publicarOuAtualizarLinkVivo } from '#lib/semana/linkVivo.ts';
  import { lerSessao } from '#lib/sessao.ts';
  import { lerContextoBarra, listarProjetos } from '#lib/shell/contexto.ts';
  import { Button, EmptyState, Icon, Input, Select, SideDrawer, StatusLozenge } from '#lib/ui/index.ts';

  let dados = $state<Dados>(carregar());
  $effect(() => salvar($state.snapshot(dados)));

  const hoje = agoraLocal().slice(0, 10);
  const guardado = lerContextoBarra();
  const projetos = $derived(listarProjetos(dados, guardado.projeto ?? dados.prefixo ?? 'DEV'));
  const semanas = $derived(semanasDisponiveis(dados));

  const links = $derived(
    Object.entries(dados.linksVivosSemana ?? {})
      .map(([chave, cfg]) => ({ chave, cfg }))
      .sort((a, b) => b.cfg.atualizadoEm.localeCompare(a.cfg.atualizadoEm)),
  );

  const PARTES = [
    { id: 'fila', label: 'Resumo da fila e prazos' },
    { id: 'demandas', label: 'Tabela de demandas e riscos' },
    { id: 'capacidade', label: 'Capacidade e carga da equipe' },
    { id: 'graficos', label: 'Gráficos de barras e linhas (telemetria)' },
    { id: 'categorias', label: 'Separação Suporte × Ajustes × Sistema' },
    { id: 'movimentacoes', label: 'Movimentações da semana (inclusões e exclusões)' },
  ] as const;
  type ParteId = (typeof PARTES)[number]['id'];

  const OPCOES_SITUACAO = [
    { id: 'no_prazo', label: 'No prazo' },
    { id: 'atencao', label: 'Atenção' },
    { id: 'em_risco', label: 'Em risco' },
    { id: 'personalizado', label: 'Personalizado' },
  ];
  type SituacaoId = ConfigLinkVivo['situacao'];

  let gaveta = $state(false);
  let editandoCodigo = $state<string | undefined>();
  let projetoForm = $state(guardado.projeto ?? dados.prefixo ?? 'DEV');
  let semanaForm = $state(guardado.semana ?? segundaDaSemana(hoje));
  let tituloForm = $state('');
  let elaboradoForm = $state('');
  let destinatarioForm = $state('');
  let situacaoForm = $state<SituacaoId>('no_prazo');
  let situacaoTextoForm = $state('');
  let periodoForm = $state('');
  let notaForm = $state('');
  let destaquesForm = $state('');
  let partesForm = $state<Record<ParteId, boolean>>({
    fila: true,
    demandas: true,
    capacidade: true,
    graficos: true,
    categorias: true,
    movimentacoes: true,
  });

  let salvando = $state(false);
  let alterandoCodigo = $state('');
  let aviso = $state('');
  let erro = $state('');

  const hora = (iso?: string) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)} ${iso.slice(11, 16)}` : '—');
  const textoSemana = (segunda: string) => `${dataCurta(segunda)} a ${dataCurta(somarDias(segunda, 4))}`;

  function sugerirElaboradoPor(): string
  {
    const candidatos = [
      nuvem.nome?.trim(),
      lerSessao()?.nome?.trim(),
      dados.identificacao.elaboradoPor?.trim(),
    ].filter((v): v is string => !!v);
    return candidatos.find((nome) => /\s+/.test(nome)) ?? candidatos[0] ?? '';
  }

  function textoSituacao(): string
  {
    if (situacaoForm === 'no_prazo') return 'No prazo';
    if (situacaoForm === 'atencao') return 'Atenção';
    if (situacaoForm === 'em_risco') return 'Em risco';
    return situacaoTextoForm.trim() || 'Personalizado';
  }

  function abrirCriar()
  {
    const proj = guardado.projeto ?? projetos[0] ?? dados.prefixo ?? 'DEV';
    const sem = guardado.semana ?? semanas[0] ?? segundaDaSemana(hoje);
    const existente = dados.linksVivosSemana?.[chaveLinkVivo(proj, sem)];
    if (existente)
    {
      abrirEditar(existente);
      return;
    }
    editandoCodigo = undefined;
    projetoForm = proj;
    semanaForm = sem;
    tituloForm = acharModelo(dados, 'diretoria').titulo;
    elaboradoForm = sugerirElaboradoPor();
    destinatarioForm = dados.identificacao.destinatario || 'Diretoria / Gestão';
    situacaoForm = 'no_prazo';
    situacaoTextoForm = '';
    periodoForm = `Semana de ${textoSemana(sem)}`;
    notaForm = '';
    destaquesForm = '';
    partesForm = { fila: true, demandas: true, capacidade: true, graficos: true, categorias: true, movimentacoes: true };
    erro = '';
    gaveta = true;
  }

  function abrirEditar(cfg: ConfigLinkVivo)
  {
    editandoCodigo = cfg.codigo;
    projetoForm = cfg.projeto;
    semanaForm = cfg.semana;
    tituloForm = cfg.titulo;
    elaboradoForm = cfg.elaboradoPor || sugerirElaboradoPor();
    destinatarioForm = cfg.destinatario;
    situacaoForm = cfg.situacao;
    situacaoTextoForm = cfg.situacaoTexto;
    periodoForm = cfg.periodo;
    notaForm = cfg.nota;
    destaquesForm = cfg.destaques;
    partesForm = { ...cfg.partes };
    erro = '';
    gaveta = true;
  }

  async function copiar(url: string)
  {
    try
    {
      await navigator.clipboard.writeText(url);
      aviso = 'Link copiado para a área de transferência.';
    }
    catch
    {
      aviso = url;
    }
  }

  async function salvarLink()
  {
    if (!nuvemLigada())
    {
      erro = 'Entre na sua conta para publicar links ao vivo.';
      return;
    }
    salvando = true;
    erro = '';
    aviso = '';
    try
    {
      const instantaneo = $state.snapshot(dados) as Dados;
      const chave = chaveLinkVivo(projetoForm, semanaForm);
      const codigoAlvo = editandoCodigo ?? dados.linksVivosSemana?.[chave]?.codigo;
      const salvo = await publicarOuAtualizarLinkVivo(
        instantaneo,
        {
          projeto: projetoForm,
          semana: semanaForm,
          titulo: tituloForm.trim() || acharModelo(dados, 'diretoria').titulo,
          elaboradoPor: elaboradoForm.trim() || sugerirElaboradoPor(),
          destinatario: destinatarioForm.trim() || 'Diretoria / Gestão',
          situacao: situacaoForm,
          situacaoTexto: textoSituacao(),
          periodo: periodoForm.trim() || `Semana de ${textoSemana(semanaForm)}`,
          nota: notaForm.trim(),
          destaques: destaquesForm.trim(),
          partes: { ...partesForm },
        },
        codigoAlvo,
      );
      dados.linksVivosSemana = { ...dados.linksVivosSemana, [chave]: salvo };
      salvarAgora($state.snapshot(dados) as Dados);
      await copiar(linkDe(salvo.codigo));
      gaveta = false;
    }
    catch (falha)
    {
      erro = `Não consegui salvar o link ao vivo: ${String(falha)}`;
    }
    finally
    {
      salvando = false;
    }
  }

  async function alternarAtivo(chave: string, cfg: ConfigLinkVivo)
  {
    alterandoCodigo = cfg.codigo;
    erro = '';
    aviso = '';
    try
    {
      if (cfg.ativo)
      {
        await desativarLinkVivo(cfg.codigo);
        dados.linksVivosSemana = { ...dados.linksVivosSemana, [chave]: { ...cfg, ativo: false } };
        aviso = 'Link desativado.';
      }
      else
      {
        const salvo = await publicarOuAtualizarLinkVivo($state.snapshot(dados) as Dados, {
          projeto: cfg.projeto,
          semana: cfg.semana,
          titulo: cfg.titulo,
          elaboradoPor: cfg.elaboradoPor,
          destinatario: cfg.destinatario,
          situacao: cfg.situacao,
          situacaoTexto: cfg.situacaoTexto,
          periodo: cfg.periodo,
          nota: cfg.nota,
          destaques: cfg.destaques,
          partes: { ...cfg.partes },
        }, cfg.codigo);
        dados.linksVivosSemana = { ...dados.linksVivosSemana, [chave]: salvo };
        aviso = 'Link reativado e atualizado.';
      }
      salvarAgora($state.snapshot(dados) as Dados);
    }
    catch (falha)
    {
      erro = `Não consegui alterar o status do link: ${String(falha)}`;
    }
    finally
    {
      alterandoCodigo = '';
    }
  }

  function abrirPrevia(codigo: string)
  {
    window.open(linkDe(codigo), '_blank', 'noopener,noreferrer');
  }
</script>

<svelte:head><title>Links ao vivo · OrbisOS</title></svelte:head>

<main class="vivos">
  <header class="topo">
    <div>
      <h1>Links ao vivo</h1>
      <p class="nota">Links públicos que atualizam sozinhos sempre que você edita o Diário ou a Semana — a gestão acompanha sem precisar de login.</p>
    </div>
    <div class="acoes">
      <Button variant={retornosResumo.duvidas > 0 ? 'danger' : 'secondary'} onclick={() => goto('/retornos')}>
        Ver retornos ({retornosResumo.total})
      </Button>
      <Button variant="primary" onclick={abrirCriar}>
        <Icon name="copy" />
        Criar link ao vivo
      </Button>
    </div>
  </header>

  {#if aviso}<p class="aviso">{aviso}</p>{/if}
  {#if erro}<p class="erro">{erro}</p>{/if}

  {#if !links.length}
    <EmptyState
      title="Nenhum link ao vivo criado ainda"
      text="Clique em Criar link ao vivo para gerar uma página pública somente-leitura para a gestão acompanhar esta semana em tempo real."
    />
  {:else}
    <ul class="lista">
      {#each links as { chave, cfg } (chave)}
        {@const ret = retornosResumo.porCodigo[cfg.codigo]}
        <li class="linha">
          <div class="info">
            <div class="titulo-linha">
              <strong>{cfg.titulo}</strong>
              <StatusLozenge tone={cfg.ativo ? 'brand' : 'neutral'}>{cfg.ativo ? 'Ativo' : 'Desativado'}</StatusLozenge>
              <StatusLozenge tone="neutral">{cfg.projeto} · {textoSemana(cfg.semana)}</StatusLozenge>
              {#if ret && ret.total > 0}
                <StatusLozenge tone={ret.duvidas > 0 ? 'danger' : 'info'}>
                  {ret.total} {ret.total === 1 ? 'retorno' : 'retornos'}{ret.duvidas > 0 ? ` · ${ret.duvidas} dúvida(s)` : ''}
                </StatusLozenge>
              {/if}
            </div>
            <p class="nota">
              Para {cfg.destinatario} · Última atualização: {hora(cfg.atualizadoEm)}
            </p>
          </div>
          <div class="acoes">
            <Button variant="secondary" size="compact" disabled={!cfg.ativo} onclick={() => abrirPrevia(cfg.codigo)}>
              Abrir prévia
            </Button>
            <Button variant="ghost" size="compact" disabled={!cfg.ativo} onclick={() => copiar(linkDe(cfg.codigo))}>
              <Icon name="copy" />
              Copiar link
            </Button>
            <Button variant="ghost" size="compact" onclick={() => abrirEditar(cfg)}>
              Editar
            </Button>
            <Button
              variant={cfg.ativo ? 'danger' : 'ghost'}
              size="compact"
              loading={alterandoCodigo === cfg.codigo}
              onclick={() => alternarAtivo(chave, cfg)}
            >
              {cfg.ativo ? 'Desativar' : 'Reativar'}
            </Button>
          </div>
        </li>
      {/each}
    </ul>
  {/if}

  <SideDrawer bind:open={gaveta} title={editandoCodigo ? 'Editar link ao vivo' : 'Criar link ao vivo'}>
    <div class="form">
      <Select
        label="Projeto"
        value={projetoForm}
        options={projetos.map((p) => ({ id: p, label: p }))}
        aomudar={(valor) => (projetoForm = valor)}
      />
      <Select
        label="Semana"
        value={semanaForm}
        options={semanas.map((s) => ({ id: s, label: textoSemana(s) }))}
        aomudar={(valor) =>
        {
          semanaForm = valor;
          periodoForm = `Semana de ${textoSemana(valor)}`;
        }}
      />
      <Input label="Título do documento" bind:value={tituloForm} />
      <Input label="Elaborado por" bind:value={elaboradoForm} placeholder="Ex.: Mariana Coutinho" />
      <Input label="Destinatário" bind:value={destinatarioForm} />
      <Select
        label="Situação geral"
        value={situacaoForm}
        options={OPCOES_SITUACAO}
        aomudar={(valor) => (situacaoForm = valor as SituacaoId)}
      />
      {#if situacaoForm === 'personalizado'}
        <Input label="Texto da situação geral" bind:value={situacaoTextoForm} placeholder="Ex.: Em transição de sprint" />
      {/if}
      <Input label="Período exibido" bind:value={periodoForm} />
      <label class="texto">
        <span>Nota executiva (opcional)</span>
        <textarea rows="4" bind:value={notaForm} placeholder="Aparece na abertura da página pública."></textarea>
      </label>
      <label class="texto">
        <span>Destaques / Próximos passos (opcional)</span>
        <textarea rows="4" bind:value={destaquesForm} placeholder="Um item por linha ou texto curto."></textarea>
      </label>
      <fieldset class="partes">
        <legend>O que mostrar no link ao vivo</legend>
        {#each PARTES as parte (parte.id)}
          <label class="marcar">
            <input type="checkbox" bind:checked={partesForm[parte.id]} />
            {parte.label}
          </label>
        {/each}
      </fieldset>
      {#if erro}<p class="erro">{erro}</p>{/if}
      <Button variant="primary" loading={salvando} onclick={salvarLink}>
        <Icon name="copy" />
        {editandoCodigo ? 'Salvar e copiar link' : 'Publicar e copiar link'}
      </Button>
    </div>
  </SideDrawer>
</main>

<style>
  .vivos
  {
    display: grid;
    gap: var(--space-24);
    max-width: 1180px;
    margin: 0 auto;
    padding: var(--space-24) var(--space-16) var(--space-48);
  }
  .topo,
  .titulo-linha,
  .acoes
  {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-8);
  }
  .topo
  {
    align-items: end;
    justify-content: space-between;
    gap: var(--space-16);
  }
  h1
  {
    margin: 0;
    color: var(--color-ink);
    font-family: var(--font-display);
    font-size: var(--font-size-md);
    font-weight: 600;
  }
  .nota
  {
    margin: 0;
    color: var(--color-muted);
    font-family: var(--font-ui);
    font-size: var(--font-size-sm);
  }
  .aviso
  {
    margin: 0;
    padding: var(--space-8) var(--space-12);
    border: 1px solid var(--color-line);
    border-radius: var(--radius-control);
    background: var(--color-surface);
    color: var(--color-accent);
    font-family: var(--font-ui);
    font-size: var(--font-size-sm);
  }
  .erro
  {
    margin: 0;
    color: var(--color-danger);
    font-family: var(--font-ui);
    font-size: var(--font-size-sm);
  }
  .lista
  {
    display: grid;
    margin: 0;
    padding: 0;
    list-style: none;
    border-top: 1px solid var(--color-line);
  }
  .linha
  {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-12);
    padding: var(--space-12) var(--space-8);
    border-bottom: 1px solid var(--color-line);
  }
  .info
  {
    display: grid;
    gap: var(--space-4);
    flex: 1 1 20rem;
    min-width: 0;
  }
  .titulo-linha strong
  {
    color: var(--color-ink);
    font-family: var(--font-ui);
    font-size: var(--font-size-ui);
    font-weight: 600;
  }
  .form,
  .partes,
  .texto
  {
    display: grid;
    gap: var(--space-12);
  }
  .texto
  {
    gap: var(--space-4);
    color: var(--color-muted);
    font-family: var(--font-ui);
    font-size: var(--font-size-label);
    font-weight: 600;
  }
  textarea
  {
    width: 100%;
    padding: var(--space-12);
    border: 1px solid var(--color-line-strong);
    border-radius: var(--radius-control);
    background: var(--color-field);
    color: var(--color-ink);
    font-family: var(--font-ui);
    font-size: var(--font-size-ui);
    font-weight: 400;
    line-height: 1.45;
    resize: vertical;
  }
  textarea:focus-visible
  {
    outline: 2px solid var(--color-accent);
    outline-offset: 2px;
  }
  .partes
  {
    gap: var(--space-8);
    margin: 0;
    padding: 0;
    border: 0;
  }
  legend
  {
    margin-bottom: var(--space-8);
    padding: 0;
    color: var(--color-ink);
    font-family: var(--font-display);
    font-size: var(--font-size-ui);
    font-weight: 600;
  }
  .marcar
  {
    display: flex;
    align-items: center;
    gap: var(--space-8);
    color: var(--color-ink);
    font-family: var(--font-ui);
    font-size: var(--font-size-ui);
    cursor: pointer;
  }
  .marcar input
  {
    margin: 0;
    accent-color: var(--color-accent);
    cursor: pointer;
  }
</style>
