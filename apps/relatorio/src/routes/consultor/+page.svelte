<script lang="ts">
  import { page } from '$app/state';
  import { carregar, type Dados } from '#lib/armazenamento.ts';
  import { auditarAvant } from '#lib/consultor/avantCsvAuditor.ts';
  import { gerarEntregaveis } from '#lib/consultor/geradorEntregaveis.ts';
  import { lerGit } from '#lib/consultor/gitMarkdownParser.ts';
  import { auditoriaAnterior, idDaAuditoria, lerAuditorias, salvarAuditoria } from '#lib/consultor/historico.ts';
  import { diagnosticar } from '#lib/consultor/motorProbabilistico.ts';
  import { baixarPdfConsultor } from '#lib/consultor/pdfConsultor.ts';
  import type { AuditoriaSalva, DiagnosticoConsultor, EntregaveisConsultor } from '#lib/consultor/tipos.ts';
  import { nuvem, somenteLeitura } from '#lib/nuvem.svelte.ts';
  import { hoje } from '#lib/semana.ts';
  import Button from '#lib/ui/Button.svelte';
  import MetricCard from '#lib/ui/MetricCard.svelte';
  import Tabs from '#lib/ui/Tabs.svelte';

  const dados = $state<Dados>(carregar());
  const pedido = page.url.searchParams.get('pessoa') ?? '';
  const mesPedido = page.url.searchParams.get('mes') ?? '';
  let pessoaId = $state(pedido);
  let mes = $state(/^\d{4}-\d{2}$/.test(mesPedido) ? mesPedido : hoje().slice(0, 7));
  let csv = $state('');
  let markdown = $state('');
  let prazo = $state('');
  let semReabrir = $state('');
  let ocioso = $state('');
  let contexto = $state('');
  let tempoDeCasa = $state('');
  let pontosFortes = $state('');
  let decisoes = $state<string[]>([]);
  let passo = $state(1);
  let calibragemVista = $state(false);
  let aba = $state('feedback');
  let aviso = $state('');
  let salvando = $state(false);
  let historico = $state<AuditoriaSalva[]>([]);

  const opcoes = $derived.by(() =>
  {
    const lista = dados.pessoas.map((pessoa) => ({ id: pessoa.id, nome: pessoa.nome }));
    if (pessoaId && !lista.some((pessoa) => pessoa.id === pessoaId)) lista.unshift({ id: pessoaId, nome: pessoaId });
    return lista;
  });

  const pessoa = $derived.by(() =>
  {
    const cadastrada = dados.pessoas.find((item) => item.id === pessoaId);
    if (cadastrada) return { id: cadastrada.id, nome: cadastrada.nome, capacidade: cadastrada.capacidadeHorasSemana ?? 0 };
    if (pessoaId.trim()) return { id: pessoaId.trim(), nome: pessoaId.trim(), capacidade: 0 };
    return undefined;
  });

  const numero = (texto: string) =>
  {
    const limpo = texto.trim().replace(',', '.');
    if (!limpo) return undefined;
    const valor = Number(limpo);
    return Number.isFinite(valor) ? valor : undefined;
  };

  const painel = $derived.by(() =>
  {
    const prazoPct = numero(prazo);
    const semReabrirPct = numero(semReabrir);
    const ociosoPct = numero(ocioso);
    if (prazoPct === undefined && semReabrirPct === undefined && ociosoPct === undefined) return undefined;
    return {
      ...(prazoPct !== undefined ? { prazoPct } : {}),
      ...(semReabrirPct !== undefined ? { semReabrirPct } : {}),
      ...(ociosoPct !== undefined ? { ociosoPct } : {}),
    };
  });

  const anterior = $derived(pessoa ? auditoriaAnterior(historico, pessoa.id, mes) : undefined);

  const diagnostico = $derived.by((): DiagnosticoConsultor | undefined =>
  {
    if (!pessoa) return undefined;
    const avant = auditarAvant(csv, pessoa.nome, mes, hoje(), painel);
    const git = lerGit(markdown, pessoa.nome);
    return diagnosticar({
      mes,
      avant,
      git,
      capacidadeHorasSemana: pessoa.capacidade,
      ...(painel ? { painel } : {}),
      ...(anterior ? { anterior } : {}),
      cardsDecisaoGestao: decisoes,
    });
  });

  const entregaveis = $derived.by((): EntregaveisConsultor | undefined =>
  {
    if (!pessoa || !diagnostico) return undefined;
    return gerarEntregaveis(pessoa.nome, mes, diagnostico, {
      contexto,
      cardsDecisaoGestao: decisoes,
      tempoDeCasa,
      pontosFortes,
    });
  });

  const abas = [
    { id: 'feedback', label: 'Feedback' },
    { id: 'roteiro', label: '1:1 SBI' },
    { id: 'perguntas', label: '3 perguntas' },
    { id: 'plano', label: 'Plano' },
  ];

  const textoAba = $derived(entregaveis ? entregaveis[aba as keyof EntregaveisConsultor] : '');

  const fmt = (valor: number, casas = 1) => valor.toLocaleString('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: casas });
  const pct = (valor?: number) => (valor === undefined ? 'sem base' : `${fmt(valor)}%`);
  const horas = (valor?: number) => (valor === undefined ? 'sem base' : `${fmt(valor)}h`);

  const causas = $derived.by(() =>
  {
    const base = diagnostico?.causas;
    if (!base) return [];
    const nomes = { escopo: 'Escopo', retrabalho: 'Retrabalho', sobrecarga: 'Sobrecarga' } as const;
    return (Object.entries(base) as [keyof typeof nomes, number | undefined][])
      .flatMap(([chave, peso]) => (peso ? [{ chave, nome: nomes[chave], peso }] : []));
  });

  const linhas = $derived.by(() =>
  {
    const d = diagnostico;
    if (!d) return [];
    const git = d.git;
    const baseGit = git.prsMergeados + git.mergesDiretos;
    const tendencia = d.tendencia;
    return [
      {
        nome: 'Qualidade',
        evidencia: pct(d.qualidadeAparente),
        cruzada: d.qualidadeReal === undefined ? 'sem base' : `real ${pct(d.qualidadeReal)} · retrabalho ${d.taxaRetrabalhoGit === undefined ? 'sem base' : pct(d.taxaRetrabalhoGit * 100)}`,
      },
      {
        nome: 'Causa do atraso',
        evidencia: causas.length ? causas.map((causa) => `${causa.nome} ${pct(causa.peso * 100)}`).join(' · ') : 'sem base',
        cruzada: d.avant.abertos.length ? `${d.abertosPenalizados} abertos na conta da idade` : 'sem base',
      },
      {
        nome: 'Sobrecarga',
        evidencia: pessoa && pessoa.capacidade > 0 ? `${fmt(pessoa.capacidade, 0)}h por semana` : 'sem base',
        cruzada: d.avant.criticas + d.avant.altas + d.avant.normaisOuBaixas
          ? `${d.avant.criticas} críticas · ${d.avant.altas} altas`
          : 'sem base',
      },
      {
        nome: 'Disciplina de processo',
        evidencia: baseGit ? `${git.semDescricao + git.semRevisaoHumana + git.branchGenerica + git.assuntoMisturado} furos em ${baseGit}` : 'sem base',
        cruzada: baseGit
          ? `sem descrição ${git.semDescricao} · sem revisão ${git.semRevisaoHumana} · branch genérica ${git.branchGenerica} · assunto misturado ${git.assuntoMisturado}`
          : 'sem base',
      },
      {
        nome: 'Evolução',
        evidencia: tendencia?.prazoPontos === undefined ? 'sem base' : `${fmt(tendencia.prazoPontos)} pontos de prazo`,
        cruzada: tendencia
          ? `mediana ${tendencia.medianaHoras === undefined ? 'sem base' : `${fmt(tendencia.medianaHoras)}h`} · abertos ${fmt(tendencia.backlog ?? 0, 0)}`
          : 'sem base',
      },
    ];
  });

  $effect(() =>
  {
    void lerAuditorias().then((lista) =>
    {
      historico = lista;
    });
  });

  function alternarDecisao(codigo: string)
  {
    const chave = codigo.toUpperCase();
    decisoes = decisoes.includes(chave) ? decisoes.filter((item) => item !== chave) : [...decisoes, chave];
  }

  async function lerArquivo(evento: Event, destino: 'csv' | 'markdown')
  {
    const arquivo = (evento.currentTarget as HTMLInputElement).files?.[0];
    if (!arquivo) return;
    const texto = await arquivo.text();
    if (destino === 'csv') csv = texto;
    else markdown = texto;
  }

  function ir(destino: number)
  {
    if (destino > 1 && !pessoa) return;
    if (destino > 2 && !calibragemVista) return;
    passo = destino;
  }

  function verDiagnostico()
  {
    calibragemVista = true;
    passo = 3;
  }

  async function copiar()
  {
    if (!textoAba) return;
    await navigator.clipboard.writeText(textoAba);
    aviso = 'Texto copiado.';
  }

  function montarAuditoria(): AuditoriaSalva | undefined
  {
    if (!pessoa || !diagnostico || !entregaveis) return undefined;
    return {
      id: idDaAuditoria(pessoa.id, mes),
      pessoaId: pessoa.id,
      pessoaNome: pessoa.nome,
      mes,
      salvaEm: new Date().toISOString(),
      entregasNoPrazo: diagnostico.entregasNoPrazo,
      entregasComData: diagnostico.entregasComData,
      ...(diagnostico.avant.horas.mediana !== undefined ? { medianaHoras: diagnostico.avant.horas.mediana } : {}),
      abertos: diagnostico.abertosPenalizados,
      diagnostico,
      calibragem: { contexto, cardsDecisaoGestao: decisoes, tempoDeCasa, pontosFortes },
      entregaveis,
    };
  }

  async function salvar()
  {
    const auditoria = montarAuditoria();
    if (!auditoria) return;
    salvando = true;
    aviso = '';
    try
    {
      const destino = await salvarAuditoria(auditoria);
      historico = await lerAuditorias();
      aviso = destino === 'nuvem'
        ? 'Auditoria salva neste navegador e no Firebase.'
        : 'Auditoria salva só neste navegador. O Firebase não recebeu.';
    }
    catch
    {
      aviso = 'Auditoria salva só neste navegador. O Firebase não recebeu.';
    }
    finally
    {
      salvando = false;
    }
  }

  async function exportar()
  {
    const auditoria = montarAuditoria();
    if (!auditoria) return;
    await baixarPdfConsultor(auditoria);
  }

  const contaLocal = $derived(nuvem.estado === 'desligada' || nuvem.estado === 'sem_login' || somenteLeitura());
</script>

<main class="consultor">
  <header>
    <p class="etiqueta">Relatórios</p>
    <h1>Consultor de Métricas</h1>
    <p>O cálculo é do mês, do CSV e do Git. O que não tem base fica ausente.</p>
  </header>

  <ol class="passos">
    {#each ['Entrada', 'Calibragem', 'Diagnóstico', 'Textos'] as rotulo, indice (rotulo)}
      <li>
        <button type="button" aria-current={passo === indice + 1 ? 'step' : undefined} onclick={() => ir(indice + 1)}>
          {indice + 1}. {rotulo}
        </button>
      </li>
    {/each}
  </ol>

  {#if passo === 1}
    <section class="painel">
      <label>
        Pessoa
        {#if opcoes.length}
          <select bind:value={pessoaId}>
            <option value="">Selecione</option>
            {#each opcoes as item (item.id)}<option value={item.id}>{item.nome}</option>{/each}
          </select>
        {:else}
          <input bind:value={pessoaId} placeholder="Nome de quem será auditado" />
        {/if}
      </label>
      <label>
        Mês
        <input type="month" bind:value={mes} />
      </label>
      <label>
        Arquivo CSV do AVANT
        <input type="file" accept=".csv,text/csv" onchange={(evento) => lerArquivo(evento, 'csv')} />
      </label>
      <label>
        CSV colado
        <textarea bind:value={csv} rows="6"></textarea>
      </label>
      <label>
        Arquivo Markdown do Git
        <input type="file" accept=".md,text/markdown,text/plain" onchange={(evento) => lerArquivo(evento, 'markdown')} />
      </label>
      <label>
        Markdown colado
        <textarea bind:value={markdown} rows="6"></textarea>
      </label>
      <div class="grade">
        <label>% no prazo<input inputmode="decimal" bind:value={prazo} placeholder="opcional" /></label>
        <label>% sem reabrir<input inputmode="decimal" bind:value={semReabrir} placeholder="opcional" /></label>
        <label>% ocioso<input inputmode="decimal" bind:value={ocioso} placeholder="opcional" /></label>
      </div>
      <Button variant="primary" disabled={!pessoa} onclick={() => ir(2)}>Continuar</Button>
    </section>
  {:else if passo === 2}
    <section class="painel">
      <label>
        Contexto
        <textarea bind:value={contexto} rows="3"></textarea>
      </label>
      <fieldset>
        <legend>Cards parados por decisão da liderança</legend>
        {#each diagnostico?.avant.abertos ?? [] as card (card.codigo)}
          <label>
            <input type="checkbox" checked={decisoes.includes(card.codigo.toUpperCase())} onchange={() => alternarDecisao(card.codigo)} />
            {card.codigo} · {card.titulo || 'sem título'} · {card.idadeDias} dias
          </label>
        {:else}
          <p>Nenhum card aberto desta pessoa no mês.</p>
        {/each}
      </fieldset>
      <label>
        Tempo de casa
        <input bind:value={tempoDeCasa} />
      </label>
      <label>
        Pontos fortes
        <textarea bind:value={pontosFortes} rows="3"></textarea>
      </label>
      <div class="acoes">
        <Button onclick={() => ir(1)}>Voltar</Button>
        <Button variant="primary" onclick={verDiagnostico}>Ver diagnóstico</Button>
      </div>
    </section>
  {:else if passo === 3 && diagnostico}
    <section class="painel">
      <div class="metricas">
        <MetricCard label="Qualidade aparente" value={pct(diagnostico.qualidadeAparente)} detail={diagnostico.qualidadeReal === undefined ? 'Real sem base' : `Real ${pct(diagnostico.qualidadeReal)}`} />
        <MetricCard label="Probabilidade da meta" value={diagnostico.probabilidadeMeta === undefined ? 'sem base' : pct(diagnostico.probabilidadeMeta * 100)} detail="Meta de 85% no prazo" progress={diagnostico.probabilidadeMeta === undefined ? undefined : diagnostico.probabilidadeMeta * 100} />
        <MetricCard label="Mediana" value={horas(diagnostico.avant.horas.mediana)} detail={diagnostico.avant.horas.p85 === undefined ? 'P85 sem base' : `P85 ${horas(diagnostico.avant.horas.p85)}`} />
      </div>
      <div>
        <p class="etiqueta">Causas com base</p>
        {#if causas.length}
          <div class="barra" aria-label="Causas da raiz">
            {#each causas as causa (causa.chave)}
              <span class={causa.chave} style:width="{causa.peso * 100}%" title="{causa.nome} {pct(causa.peso * 100)}"></span>
            {/each}
          </div>
          <p class="legenda">
            {#each causas as causa (causa.chave)}<span>{causa.nome} {pct(causa.peso * 100)}</span>{/each}
          </p>
        {:else}
          <p>sem base</p>
        {/if}
      </div>
      <table>
        <thead>
          <tr><th>Cruzamento</th><th>Evidência</th><th>Leitura</th></tr>
        </thead>
        <tbody>
          {#each linhas as linha (linha.nome)}
            <tr>
              <th scope="row">{linha.nome}</th>
              <td>{linha.evidencia}</td>
              <td>{linha.cruzada}</td>
            </tr>
          {/each}
        </tbody>
      </table>
      {#if diagnostico.avant.abertos.length}
        <ul>
          {#each diagnostico.avant.abertos as card (card.codigo)}
            <li>
              {card.codigo} · {card.idadeDias} dias
              {#if decisoes.includes(card.codigo.toUpperCase())}<em>decisão da liderança</em>{/if}
            </li>
          {/each}
        </ul>
      {/if}
      <div class="acoes">
        <Button onclick={() => ir(2)}>Voltar</Button>
        <Button variant="primary" onclick={() => ir(4)}>Ver textos</Button>
      </div>
    </section>
  {:else if passo === 4 && entregaveis}
    <section class="painel">
      <Tabs items={abas} bind:value={aba} label="Entregáveis" />
      <pre>{textoAba}</pre>
      <div class="acoes">
        <Button onclick={() => ir(3)}>Voltar</Button>
        <Button onclick={copiar}>Copiar</Button>
        <Button onclick={exportar}>Exportar PDF</Button>
        <Button variant="primary" disabled={salvando} onclick={salvar}>Salvar auditoria</Button>
      </div>
      {#if contaLocal}<p class="nota">Sem permissão de escrita no Firebase, o botão grava só neste navegador.</p>{/if}
      {#if aviso}<p class="nota">{aviso}</p>{/if}
    </section>
  {/if}
</main>

<style>
  .consultor
  {
    display: grid;
    gap: 16px;
    max-width: 980px;
    margin: 0 auto;
    padding-bottom: 32px;
  }
  h1 { margin: 0; }
  header p { margin: 6px 0 0; color: var(--t-2); }
  .etiqueta
  {
    color: var(--t-3);
    font-size: 0.75rem;
    letter-spacing: 0.04em;
    text-transform: uppercase;
  }
  .passos
  {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .passos button
  {
    border: 1px solid var(--borda);
    background: var(--s-painel);
    color: var(--t-2);
  }
  .passos button[aria-current='step']
  {
    border-color: var(--marca);
    color: var(--t-1);
  }
  .painel
  {
    display: grid;
    gap: 14px;
    padding: 16px;
    background: var(--s-painel);
    border: 1px solid var(--borda);
    border-radius: var(--raio);
  }
  label, fieldset
  {
    display: grid;
    gap: 6px;
    color: var(--t-2);
    font-size: 0.86rem;
  }
  textarea, select, input { width: 100%; }
  .grade
  {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 12px;
  }
  .metricas
  {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 12px;
  }
  .barra
  {
    display: flex;
    height: 12px;
    overflow: hidden;
    border-radius: 4px;
    background: var(--s-canvas);
  }
  .barra .escopo { background: var(--marca); }
  .barra .retrabalho { background: var(--alerta); }
  .barra .sobrecarga { background: var(--erro); }
  .legenda
  {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
    color: var(--t-2);
    font-size: 0.8rem;
  }
  table { width: 100%; border-collapse: collapse; }
  th, td
  {
    padding: 8px 6px;
    border-bottom: 1px solid var(--borda);
    text-align: left;
    vertical-align: top;
    font-variant-numeric: tabular-nums;
  }
  pre
  {
    margin: 0;
    white-space: pre-wrap;
    font-family: var(--fonte);
    font-size: 0.92rem;
  }
  .acoes { display: flex; flex-wrap: wrap; gap: 8px; }
  .nota { margin: 0; color: var(--t-2); }
  ul { margin: 0; padding-left: 18px; }
  em { margin-left: 8px; color: var(--t-3); font-style: normal; }
  @media (max-width: 720px)
  {
    .grade, .metricas { grid-template-columns: 1fr; }
  }
</style>
