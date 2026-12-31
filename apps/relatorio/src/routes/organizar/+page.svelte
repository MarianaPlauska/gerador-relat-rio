<script lang="ts">
  import { agoraLocal, segundaDaSemana, somarDias } from '@supervisao/core';
  import { carregar, salvar } from '#lib/armazenamento.ts';
  import type { Rascunho } from '#lib/demandas/comando.ts';
  import type { DadosOrbis } from '#lib/demandas/crudDemandas.ts';
  import ListaRascunhos from '#lib/demandas/ListaRascunhos.svelte';
  import ToastSalvo from '#lib/dossie/ToastSalvo.svelte';
  import { pessoaPeloNome } from '#lib/minhasDemandas.ts';
  import { somenteLeitura } from '#lib/nuvem.svelte.ts';
  import { hoje } from '#lib/semana.ts';
  import { aplicarPlano, ddmm, mensagensDoPlano, organizarSemana, resumirPlano, type PlanoSemana } from '#lib/semana/organizarSemana.ts';
  import PessoaDoPlano from '#lib/semana/PessoaDoPlano.svelte';
  import { lerSessao } from '#lib/sessao.ts';
  import { lerContextoBarra, listarProjetos, publicarContexto } from '#lib/shell/contexto.ts';
  import { Button, EmptyState, Tabs } from '#lib/ui/index.ts';

  const dia = hoje();
  const atual = segundaDaSemana(dia);
  const guardado = lerContextoBarra();

  const inicial = carregar() as DadosOrbis;
  let dados = $state.raw(inicial);
  let semana = $state(guardado.semana ?? atual);
  let todas = $state(false);
  let projeto = $state(guardado.projeto ?? inicial.registros.at(-1)?.pasta ?? inicial.prefixo ?? 'DEV');
  let permitirTroca = $state(true);
  let manter = $state<string[]>([]);
  let adiar = $state<string[]>([]);
  let aba = $state('plano');
  let aplicado = $state.raw<{ plano: PlanoSemana; voltar: (dados: DadosOrbis) => void } | undefined>();
  let rascunhos = $state<Rascunho[]>([]);
  let aviso = $state('');
  let relogio: ReturnType<typeof setTimeout> | undefined;

  const comLeitura = $derived(new Set(dados.fotos.filter((f) => f.cards?.length).map((f) => (f.pasta ?? dados.prefixo ?? 'DEV').toUpperCase())));
  const projetos = $derived(listarProjetos(dados, projeto).filter((p) => comLeitura.has(p.toUpperCase())));
  const escopo = $derived(todas ? projetos : [projeto]);
  const plano = $derived(organizarSemana(dados, { projetos: escopo, semana, hoje: dia, permitirTroca, manter, adiar }));
  const exibido = $derived(aplicado?.plano ?? plano);
  const resumo = $derived(resumirPlano(exibido));
  const proxima = $derived(semana < atual ? atual : somarDias(semana, 7));
  const eu = $derived(pessoaPeloNome(dados, lerSessao()?.nome ?? '')?.id);
  const nadaAMudar = $derived(!resumo.trocas && !resumo.depois);
  const estimadas = $derived(exibido.pessoas.flatMap((p) => [...p.nesta, ...p.depois]).filter((t) => t.horasEstimadas).length);
  const numero = (n: number) => n.toLocaleString('pt-BR', { maximumFractionDigits: 1 });
  const contar = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

  $effect(() => { rascunhos = mensagensDoPlano(exibido, eu); });

  $effect(() =>
  {
    const ouvir = (evento: Event) =>
    {
      const detalhe = (evento as CustomEvent<{ projeto?: string; semana?: string }>).detail ?? {};
      if (detalhe.semana && detalhe.semana !== semana) recomecar(() => (semana = detalhe.semana!));
      if (detalhe.projeto && detalhe.projeto !== projeto) recomecar(() => { projeto = detalhe.projeto!; todas = false; });
    };
    window.addEventListener('orbis-contexto', ouvir);
    return () => window.removeEventListener('orbis-contexto', ouvir);
  });

  function recomecar(mudar: () => void): void
  {
    mudar();
    dados = carregar() as DadosOrbis;
    manter = [];
    adiar = [];
    aplicado = undefined;
  }

  function avisar(texto: string): void
  {
    aviso = texto;
    clearTimeout(relogio);
    relogio = setTimeout(() => { aviso = ''; }, 3000);
  }

  function deixarParaDepois(codigo: string): void
  {
    manter = manter.filter((c) => c !== codigo);
    adiar = [...adiar, codigo];
  }

  function manterNaSemana(codigo: string): void
  {
    adiar = adiar.filter((c) => c !== codigo);
    manter = [...manter, codigo];
    if (!plano.pessoas.some((p) => p.nesta.some((t) => t.codigo === codigo)))
    {
      manter = manter.filter((c) => c !== codigo);
      avisar(`${codigo} não cabe nem usando a reserva. Tire outra tarefa antes.`);
    }
  }

  function aplicar(): void
  {
    // lê de novo: outra aba ou a nuvem pode ter gravado depois que a tela abriu
    const frescos = carregar() as DadosOrbis;
    const proposta = organizarSemana(frescos, { projetos: escopo, semana, hoje: dia, permitirTroca, manter, adiar });
    const voltar = aplicarPlano(frescos, proposta, lerSessao()?.nome || frescos.identificacao.elaboradoPor || 'Sem nome', agoraLocal());
    salvar(frescos);
    dados = frescos;
    aplicado = { plano: proposta, voltar };
    avisar('Proposta aplicada.');
  }

  function desfazer(): void
  {
    if (!aplicado) return;
    const frescos = carregar() as DadosOrbis;
    aplicado.voltar(frescos);
    salvar(frescos);
    dados = frescos;
    aplicado = undefined;
    avisar('Desfeito.');
  }
</script>

<svelte:head><title>Organizar a semana · OrbisOS</title></svelte:head>

<main class="organizar">
  <header>
    <h1>Organizar a semana de {ddmm(semana)} a {ddmm(somarDias(semana, 4))}</h1>
    <div class="controles">
      {#if projetos.length > 1}
        <label class="opcao"><input type="checkbox" checked={todas} onchange={() => recomecar(() => (todas = !todas))} /> Todas as equipes</label>
      {/if}
      {#if aplicado}
        <Button onclick={desfazer}>Desfazer</Button>
      {:else if exibido.total && !somenteLeitura()}
        <Button variant="primary" disabled={nadaAMudar} onclick={aplicar}>Aplicar a proposta</Button>
      {/if}
    </div>
  </header>

  {#if !exibido.total}
    <EmptyState title="Nenhuma tarefa aberta nesta semana" text="Traga as demandas pelo Diário do painel, com o CSV, um print ou Ctrl+V. A proposta aparece aqui na hora.">
      <a href="/painel">Abrir o Diário do painel</a>
    </EmptyState>
  {:else}
    <div class="resumo">
      <p class="numero"><strong>{resumo.cabem} de {exibido.total}</strong> {aplicado ? 'tarefas ficaram' : 'tarefas cabem'} nesta semana</p>
      <p>
        {[
          resumo.depois && `${contar(resumo.depois, 'vai', 'vão')} para as próximas semanas`,
          resumo.trocas && `${contar(resumo.trocas, 'muda', 'mudam')} de pessoa`,
          resumo.vencidas && `${contar(resumo.vencidas, 'já passou', 'já passaram')} do prazo`,
        ].filter(Boolean).join(', ')}
      </p>
      {#if exibido.diasUteis <= 1 && !aplicado}
        <p class="restam">
          {exibido.diasUteis ? 'Resta 1 dia útil nesta semana.' : 'Esta semana não tem mais dia útil.'}
          <Button variant="ghost" onclick={() => publicarContexto({ semana: proxima })}>Organizar a de {ddmm(proxima)}</Button>
        </p>
      {:else if semana !== atual}
        <p class="restam"><Button variant="ghost" onclick={() => publicarContexto({ semana: atual })}>Voltar para a semana de {ddmm(atual)}</Button></p>
      {/if}
    </div>

    <Tabs bind:value={aba} label="Partes da proposta" items={[{ id: 'plano', label: 'Plano' }, { id: 'mensagens', label: 'Mensagens', count: rascunhos.length }, { id: 'conta', label: 'Como foi calculado' }]} />

    {#if aba === 'plano'}
      {#if !aplicado}
        <label class="opcao"><input type="checkbox" bind:checked={permitirTroca} /> Passar o urgente que não cabe para quem já trabalha no mesmo sistema</label>
      {/if}
      <div class="pessoas">
        {#each exibido.pessoas as p (p.id)}
          <PessoaDoPlano pessoa={p} sexta={exibido.sexta} fixo={!!aplicado || somenteLeitura()} aoAdiar={deixarParaDepois} aoManter={manterNaSemana} />
        {/each}
      </div>
      {#if exibido.semDono.length}
        <section class="sem-dono">
          <h2>Sem responsável ({exibido.semDono.length})</h2>
          <p>Ninguém da equipe trabalha nesse sistema com hora livre. Escolha o responsável em <a href="/demandas">Demandas</a>.</p>
          <ul>
            {#each exibido.semDono as t (t.codigo)}<li><b>{t.codigo}</b> {t.titulo}</li>{/each}
          </ul>
        </section>
      {/if}
    {:else if aba === 'mensagens'}
      <p class="nota">Leia, ajuste e envie: o Teams e o Outlook abrem com o texto pronto e nada sai sem você.</p>
      {#if rascunhos.length}
        <ListaRascunhos bind:rascunhos compacta />
      {:else}
        <p class="nota">Nenhuma tarefa cabe nesta semana, então não há mensagem para enviar.</p>
      {/if}
    {:else}
      <dl class="conta">
        <div>
          <dt>Quanto cabe</dt>
          <dd>{contar(exibido.diasUteis, 'dia útil', 'dias úteis')} de trabalho, descontando ausência e intercorrência. O plano usa até {100 - exibido.bufferPct}% das horas; {exibido.bufferPct}% ficam de reserva para suporte e imprevisto.</dd>
        </div>
        <div>
          <dt>Em que ordem</dt>
          <dd>Crítica com prazo na semana, tarefa já começada, prazo na semana, prioridade alta e, por fim, o prazo mais próximo.</dd>
        </div>
        <div>
          <dt>Chance de entregar</dt>
          <dd>Compara as horas da fila até aquela tarefa com as horas que a pessoa tem. Considera que, em 85% das vezes, uma tarefa leva até 1,8 vez o previsto. É previsão, não garantia.</dd>
        </div>
        <div>
          <dt>Tamanho da fila (Lei de Little)</dt>
          <dd>
            {#if exibido.ritmo.porSemana}
              {exibido.ritmo.abertas} abertas divididas por {numero(exibido.ritmo.porSemana)} entregas por semana dão {numero(exibido.ritmo.semanasParaZerar!)} semanas para esvaziar, se nada novo entrar. O ritmo vem das últimas 8 semanas.
            {:else}
              Falta entrega registrada nas últimas 8 semanas. O CSV do painel traz as concluídas.
            {/if}
          </dd>
        </div>
        <div>
          <dt>O que costuma acontecer com o prazo (Markov)</dt>
          <dd>
            {#if exibido.ritmo.transicao}
              De uma semana para a outra, {exibido.ritmo.transicao.emDiaParaAtraso}% das tarefas em dia passaram do prazo e {exibido.ritmo.transicao.atrasadaParaConcluida}% das atrasadas foram concluídas. Base: {exibido.ritmo.transicao.observacoes} observações.
            {:else}
              Faltam leituras com cerca de uma semana entre elas. Registre o painel toda semana e a conta aparece.
            {/if}
          </dd>
        </div>
        <div>
          <dt>Horas de cada tarefa</dt>
          <dd>{estimadas ? `${contar(estimadas, 'tarefa está', 'tarefas estão')} com hora estimada pelo tipo, prioridade e texto. Informar a hora real deixa a proposta mais certa.` : 'Todas as tarefas têm hora informada.'}</dd>
        </div>
      </dl>
    {/if}
  {/if}
  <ToastSalvo texto={aviso} />
</main>

<style>
  .organizar
  {
    display: grid;
    gap: var(--space-16);
    max-width: 1280px;
  }

  header,
  .controles
  {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-12);
  }

  header { justify-content: space-between; }

  h1,
  h2
  {
    margin: 0;
    color: var(--color-ink);
    font-family: var(--font-display);
    font-weight: 600;
  }

  h1 { font-size: var(--font-size-lg); }
  h2 { font-size: var(--font-size-md); }

  p,
  ul,
  dl
  {
    margin: 0;
    color: var(--color-muted);
    font-family: var(--font-ui);
    font-size: var(--font-size-ui);
  }

  .resumo
  {
    display: grid;
    gap: var(--space-4);
    font-variant-numeric: tabular-nums;
  }

  .numero { color: var(--color-ink); font-size: var(--font-size-md); }
  .numero strong { font-family: var(--font-display); font-size: var(--font-size-lg); font-weight: 600; }

  .restam
  {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-4);
    color: var(--color-ink);
  }

  .opcao
  {
    display: flex;
    align-items: center;
    gap: var(--space-8);
    margin: 0;
    color: var(--color-ink);
    font-size: var(--font-size-ui);
  }

  .pessoas
  {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    align-items: start;
    gap: var(--space-32) var(--space-40);
  }

  .sem-dono
  {
    display: grid;
    gap: var(--space-8);
    padding-top: var(--space-16);
    border-top: 1px solid var(--color-line);
  }

  .sem-dono ul { padding-left: var(--space-16); }

  .conta
  {
    display: grid;
    max-width: 80ch;
  }

  .conta div
  {
    display: grid;
    gap: var(--space-4);
    padding: var(--space-12) 0;
    border-bottom: 1px solid var(--color-line);
  }

  dt { color: var(--color-ink); font-weight: 600; }
  dd { margin: 0; line-height: 1.5; }

  a { color: var(--color-accent); }

  @media (width <= 900px)
  {
    .pessoas { grid-template-columns: minmax(0, 1fr); }
  }

  @media (width <= 640px)
  {
    .organizar :global(button) { min-height: var(--space-40); }
  }
</style>
