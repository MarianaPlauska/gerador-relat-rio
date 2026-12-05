<script lang="ts">
  import {
    definicoesPadrao,
    diasUteisEntre,
    segundaDaSemana,
    somarDias,
  } from '@supervisao/core';
  import { carregar, salvar, type Dados } from '#lib/armazenamento.ts';
  import EstadoVazioInicio from '#lib/inicio/EstadoVazioInicio.svelte';
  import ResumoSemana from '#lib/inicio/ResumoSemana.svelte';
  import SaudeFluxo from '#lib/fluxo/SaudeFluxo.svelte';
  import BarraPdi from '#lib/fluxo/BarraPdi.svelte';
  import { historicoDasSemanas } from '#lib/governanca.ts';
  import type { ItemResumo } from '#lib/inicio/tipos.ts';
  import { dataCurta, dataMedia, hoje, semanasDisponiveis } from '#lib/semana.ts';
  import { lerSessao } from '#lib/sessao.ts';

  const dados = $state<Dados>(carregar());
  $effect(() => salvar($state.snapshot(dados)));
  $effect(() =>
  {
    window.dispatchEvent(new CustomEvent('orbis-contexto', { detail: { projeto: projetoAtual, semana } }));
  });

  const dia = hoje();
  let semana = $state(segundaDaSemana(dia));
  let projetoAtual = $state(dados.registros.at(-1)?.pasta ?? dados.prefixo ?? 'DEV');
  let novoProjeto = $state('');

  const projetos = $derived(
    [...new Set([
      'DEV',
      ...(dados.projetos ?? []),
      dados.prefixo || 'DEV',
      ...dados.registros.map((r) => r.pasta),
      ...dados.fotos.map((f) => f.pasta).filter((p): p is string => !!p),
      ...dados.pessoas.flatMap((p) => p.pastas ?? []),
      projetoAtual,
    ])].filter(Boolean),
  );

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

  const equipe = $derived.by(() =>
  {
    const vistos = new Map<string, string>();
    for (const card of baseCards)
    {
      const bruto = card.responsavelEtapaAtual || card.responsaveis?.[0];
      if (!bruto) continue;
      const cadastrada = dados.pessoas.find((pessoa) => pessoa.id === bruto || pessoa.nome === bruto);
      const id = cadastrada?.id ?? bruto;
      const nome = cadastrada?.nome ?? bruto;
      if (!vistos.has(id)) vistos.set(id, nome);
    }
    return [...vistos.entries()]
      .map(([id, nome]) => ({ id, nome }))
      .sort((a, b) => a.nome.localeCompare(b.nome, 'pt'));
  });

  const atrasadas = $derived(baseCards.filter((c) => c.ritmoPainel === 'atrasado' || c.situacao === 'atrasado').length);
  const emRisco = $derived(baseCards.filter((c) => c.ritmoPainel === 'em_risco').length);

  const resumo = $derived<ItemResumo[]>([
    {
      rotulo: 'Atenção imediata',
      valor: String(atencaoCount),
      sub: atencaoCount === 1 ? 'demanda' : 'demandas',
      numero: true,
      ...(atrasadas > 0 ? { tom: 'vermelho' as const } : atencaoCount > 0 ? { tom: 'amarelo' as const } : {}),
      detalhe: atencaoCount === 0 ? 'Nenhuma demanda atrasada' : `${atrasadas} atrasadas · ${emRisco} em risco`,
    },
    {
      rotulo: `Diário (${projetoAtual})`,
      valor: String(registrosProjeto.length),
      sub: registrosProjeto.length === 1 ? 'registro' : 'registros',
      numero: true,
      detalhe: ultimoRegistro ? `Último em ${dataCurta(ultimoRegistro.data)}` : 'Nenhum registro arquivado',
    },
  ]);
</script>

<main class="inicio">
  <header class="topo">
    <div class="boas-vindas">
      <div>
        <p class="apoio">{saudacao}, {primeiroNome} · projeto <span class="maquina">{projetoAtual}</span></p>
        <h1>Visão executiva</h1>
      </div>
    </div>

    <div class="controles">
      <div class="campo">
        <label for="seletor-projeto" class="etiqueta">Projeto</label>
        <div class="linha">
          <select id="seletor-projeto" bind:value={projetoAtual} aria-label="Projeto">
            {#each projetos as proj (proj)}<option value={proj}>{proj}</option>{/each}
          </select>
          <input bind:value={novoProjeto} placeholder="Novo..." onkeydown={(e) => e.key === 'Enter' && criarProjeto()} aria-label="Nome do novo projeto" />
          {#if novoProjeto.trim()}<button type="button" onclick={criarProjeto}>Criar</button>{/if}
        </div>
      </div>
      <div class="campo">
        <label for="seletor-semana" class="etiqueta">Semana ativa</label>
        <select id="seletor-semana" bind:value={semana} aria-label="Semana">
          {#each semanasDisponiveis(dados) as s (s)}<option value={s}>{dataCurta(s)} a {dataCurta(somarDias(s, 4))}</option>{/each}
        </select>
      </div>
    </div>
  </header>

  {#if !ultimaFoto}
    <EstadoVazioInicio projeto={projetoAtual} />
  {:else}
    {#if diasDesdeFoto >= 2}
      <p class="defasada">
        Última leitura de <b>{projetoAtual}</b> em {dataCurta(ultimaFoto.data)} ({diasDesdeFoto} dias úteis).
        <a href="/painel">Atualizar leitura</a>
      </p>
    {/if}
    <ResumoSemana itens={resumo} />
    <SaudeFluxo {dados} foto={ultimaFoto} {semana} hoje={dia} />
    <BarraPdi historico={historicoPdi} {semana} />
    <section class="bloco resumo-visual">
      <header>
        <div>
          <span class="etiqueta">Projeto {projetoAtual}</span>
          <h2>Como a semana está</h2>
        </div>
      </header>
      <div class="resumo-corpo">
          <div class="ritmo" aria-label="Demandas por ritmo">
            <p><b>{noRitmo}</b> no ritmo</p>
            <i style:width="{baseCards.length ? (noRitmo / baseCards.length) * 100 : 0}%"></i>
            <p><b>{emRisco}</b> em risco</p>
            <i class="alerta" style:width="{baseCards.length ? (emRisco / baseCards.length) * 100 : 0}%"></i>
            <p><b>{atrasadas}</b> atrasadas</p>
            <i class="erro" style:width="{baseCards.length ? (atrasadas / baseCards.length) * 100 : 0}%"></i>
          </div>
        <ol>
          {#each tarefasDaSemana as card (card.codigo)}
            <li>
              <a href="/cards?q={encodeURIComponent(card.codigo)}"><b class="maquina">{card.codigo}</b> {card.assunto || card.titulo || 'Sem título'}</a>
            </li>
          {:else}
            <li>Nenhuma demanda pede olho nesta leitura.</li>
          {/each}
        </ol>
      </div>
    </section>
    {#if equipe.length}
      <section class="bloco">
        <header>
          <div>
            <span class="etiqueta">Última foto</span>
            <h2>1:1 do mês</h2>
          </div>
        </header>
        <ul class="equipe">
          {#each equipe as pessoa (pessoa.id)}
            <li>
              <span>{pessoa.nome}</span>
              <a href="/consultor?pessoa={encodeURIComponent(pessoa.id)}&mes={dia.slice(0, 7)}">1:1</a>
            </li>
          {/each}
        </ul>
      </section>
    {/if}
  {/if}

  {#if ultimoRegistro}
    <section class="ultimo">
      <p>
        <span class="etiqueta">Último registro do diário</span>
        <b>{dataMedia(ultimoRegistro.data)}</b> {ultimoRegistro.motivo || ultimoRegistro.resumo || 'Registro de acompanhamento salvo.'}
      </p>
      <span class="acoes">
        <a href="/painel" class="botao">Abrir diário</a>
        <a href="/relatorio" class="botao">Usar no relatório</a>
      </span>
    </section>
  {/if}
</main>

<style>
  .inicio
  {
    display: grid;
    grid-template-columns: minmax(0, 1.5fr) minmax(280px, 0.85fr);
    align-items: start;
    gap: 18px 24px;
    max-width: 1420px;
    margin: 0 auto;
    padding-bottom: var(--size-6);
  }
  .inicio > header, .inicio > .defasada, .inicio > .ultimo { grid-column:1 / -1; }
  .inicio > :global(.saude), .inicio > :global(.pdi), .inicio > section.bloco:not(.resumo-visual) { grid-column:2; }
  .inicio > .resumo-visual { grid-column:1; grid-row:span 2; }
  .topo
  {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 12px 24px;
    padding-bottom: 14px;
    border-bottom: 1px solid var(--borda);
  }
  .boas-vindas
  {
    display: flex;
    align-items: center;
    gap: 14px;
  }
  .boas-vindas h1
  {
    margin: 0;
    font-size:clamp(28px,3vw,32px);
    letter-spacing:-.03em;
  }
  .controles
  {
    display: flex;
    flex-wrap: wrap;
    gap: 12px 20px;
  }
  .campo
  {
    display: grid;
    gap: 4px;
  }
  .linha
  {
    display: flex;
    gap: 6px;
  }
  .linha input
  {
    width: 110px;
  }
  .defasada
  {
    margin: 0;
    padding: 8px 14px;
    background: var(--amarelo-fundo);
    border-left: 3px solid var(--amarelo);
    border-radius: var(--raio-pequeno);
    font-size: 0.88rem;
  }
  .defasada a
  {
    margin-left: 8px;
    color: var(--texto);
  }
  .resumo-corpo
  {
    display: grid;
    grid-template-columns: minmax(0, 1.4fr) minmax(220px, 0.8fr);
    gap: 18px;
    align-items: start;
  }
  .ritmo { display: grid; gap: 6px; }
  .ritmo p { margin: 8px 0 0; font-size: 0.86rem; }
  .ritmo i
  {
    display: block;
    height: 8px;
    border-radius: 4px;
    background: var(--marca);
  }
  .ritmo i.alerta { background: var(--alerta); }
  .ritmo i.erro { background: var(--erro); }
  .resumo-corpo ol { margin: 0; padding-left: 18px; display: grid; gap: 8px; }
  .resumo-corpo a { color: var(--t-1); text-decoration: none; }
  .bloco
  {
    background: transparent;
    border: 0;
    border-top: 1px solid var(--l-divisor);
    border-radius: 0;
    padding: 14px 0;
  }
  .bloco > header
  {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: flex-end;
    gap: 8px 16px;
    margin-bottom: 10px;
  }
  .bloco h2
  {
    margin: 0;
    font-size: 1.05rem;
  }
  .equipe
  {
    display: grid;
    gap: 8px;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .equipe li
  {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
  }
  .equipe a
  {
    color: var(--marca);
    font-size: 0.86rem;
    text-decoration: none;
  }
  .ultimo
  {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 10px 20px;
    padding: 12px 18px;
    border-top: 1px solid var(--borda);
    font-size: 0.9rem;
  }
  .ultimo p
  {
    margin: 0;
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 4px 10px;
  }
  .acoes
  {
    display: flex;
    gap: 8px;
  }
  .acoes a
  {
    text-decoration: none;
    border: 1px solid var(--l-controle);
    background: var(--s-elevada);
    color: var(--t-1);
  }
  .acoes a:hover
  {
    border-color: var(--marca);
    background: var(--marca-suave);
    color: var(--marca);
  }
  @media (max-width: 980px)
  {
    .inicio { grid-template-columns:1fr; }
    .inicio > :global(.pdi) { grid-column:1; }
    .resumo-corpo { grid-template-columns: 1fr; }
  }
</style>
