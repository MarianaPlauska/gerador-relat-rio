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
  import BarChart from '#lib/ui/BarChart.svelte';
  import Button from '#lib/ui/Button.svelte';
  import DataTable from '#lib/ui/DataTable.svelte';
  import Field from '#lib/ui/Field.svelte';
  import Input from '#lib/ui/Input.svelte';
  import LineChart from '#lib/ui/LineChart.svelte';
  import Select from '#lib/ui/Select.svelte';
  import StatusLozenge from '#lib/ui/StatusLozenge.svelte';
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

  const barrasPessoa = $derived.by(() =>
  {
    if (!pessoa || !diagnostico) return [];
    const doMes = new Map(historico.filter((item) => item.mes === mes).map((item) => [item.pessoaId, item]));
    const nomes = new Map<string, { nome: string; aparente?: number; retrabalho?: number }>();
    for (const item of doMes.values())
    {
      nomes.set(item.pessoaId, {
        nome: item.pessoaNome,
        ...(item.diagnostico.qualidadeAparente !== undefined ? { aparente: item.diagnostico.qualidadeAparente } : {}),
        ...(item.diagnostico.taxaRetrabalhoGit !== undefined ? { retrabalho: item.diagnostico.taxaRetrabalhoGit * 100 } : {}),
      });
    }
    nomes.set(pessoa.id, {
      nome: pessoa.nome,
      ...(diagnostico.qualidadeAparente !== undefined ? { aparente: diagnostico.qualidadeAparente } : {}),
      ...(diagnostico.taxaRetrabalhoGit !== undefined ? { retrabalho: diagnostico.taxaRetrabalhoGit * 100 } : {}),
    });
    return [...nomes.values()];
  });

  const pontosTendencia = $derived.by(() =>
  {
    if (!pessoa || !diagnostico) return [];
    const anteriores = historico
      .filter((item) => item.pessoaId === pessoa.id && item.mes !== mes)
      .map((item) => ({
        mes: item.mes,
        entregas: item.entregasNoPrazo,
        desvios: Math.max(0, item.entregasComData - item.entregasNoPrazo),
      }));
    return [...anteriores, {
      mes,
      entregas: diagnostico.entregasNoPrazo,
      desvios: Math.max(0, diagnostico.entregasComData - diagnostico.entregasNoPrazo),
    }].sort((a, b) => a.mes.localeCompare(b.mes));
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
    await baixarPdfConsultor(auditoria, historico);
  }

  const contaLocal = $derived(nuvem.estado === 'desligada' || nuvem.estado === 'sem_login' || somenteLeitura());
  const etapas = ['Entrada', 'Calibragem', 'Diagnóstico', 'Textos'];
  const tabelaCruzamento = $derived(linhas.map((linha) => ({
    id: linha.nome,
    deviation: linha.nome === 'Qualidade' && diagnostico?.qualidadeReal !== undefined && (diagnostico.qualidadeAparente ?? 0) > diagnostico.qualidadeReal,
    cells: { nome: linha.nome, evidencia: linha.evidencia, cruzada: linha.cruzada },
  })));
  const abertosTabela = $derived((diagnostico?.avant.abertos ?? []).map((card) => ({
    id: card.codigo,
    deviation: card.faixa === 'mais15',
    cells: {
      codigo: card.codigo,
      titulo: card.titulo || 'sem título',
      idade: `${card.idadeDias} dias`,
      nota: decisoes.includes(card.codigo.toUpperCase()) ? 'Decisão da liderança' : '',
    },
  })));
</script>

<svelte:head><title>Consultor · OrbisOS</title></svelte:head>

<main class="consultor">
  <header class="topo">
    <div>
      <h1>Consultor</h1>
      <p class="nota">O cálculo é do mês, do CSV e do Git. O que não tem base fica ausente.</p>
    </div>
    <p class="nota">Etapa {passo} de {etapas.length}</p>
  </header>

  <nav class="passos" aria-label="Etapas da auditoria">
    {#each etapas as rotulo, indice (rotulo)}
      <Button variant={passo === indice + 1 ? 'secondary' : 'ghost'} size="compact" onclick={() => ir(indice + 1)}>
        {indice + 1}. {rotulo}
      </Button>
    {/each}
  </nav>

  {#if passo === 1}
    <section class="bloco" aria-label="Entrada da auditoria">
      {#if opcoes.length}
        <Select
          label="Pessoa"
          bind:value={pessoaId}
          options={[{ id: '', label: 'Selecione' }, ...opcoes.map((item) => ({ id: item.id, label: item.nome }))]}
        />
      {:else}
        <Input label="Pessoa" bind:value={pessoaId} placeholder="Nome de quem será auditado" />
      {/if}
      <Field label="Mês">
        <input type="month" bind:value={mes} />
      </Field>
      <Field label="Arquivo CSV do AVANT">
        <input type="file" accept=".csv,text/csv" onchange={(evento) => lerArquivo(evento, 'csv')} />
      </Field>
      <Field label="CSV colado">
        <textarea bind:value={csv} rows="6"></textarea>
      </Field>
      <Field label="Arquivo Markdown do Git">
        <input type="file" accept=".md,text/markdown,text/plain" onchange={(evento) => lerArquivo(evento, 'markdown')} />
      </Field>
      <Field label="Markdown colado">
        <textarea bind:value={markdown} rows="6"></textarea>
      </Field>
      <div class="grade">
        <Input label="% no prazo" bind:value={prazo} placeholder="opcional" />
        <Input label="% sem reabrir" bind:value={semReabrir} placeholder="opcional" />
        <Input label="% ocioso" bind:value={ocioso} placeholder="opcional" />
      </div>
      <Button variant="primary" disabled={!pessoa} onclick={() => ir(2)}>Continuar</Button>
    </section>
  {:else if passo === 2}
    <section class="bloco" aria-label="Calibragem">
      <Field label="Contexto">
        <textarea bind:value={contexto} rows="3"></textarea>
      </Field>
      <fieldset>
        <legend>Cards parados por decisão da liderança</legend>
        {#each diagnostico?.avant.abertos ?? [] as card (card.codigo)}
          <label class="marcavel">
            <input type="checkbox" checked={decisoes.includes(card.codigo.toUpperCase())} onchange={() => alternarDecisao(card.codigo)} />
            <span class="codigo">{card.codigo}</span>
            <span>{card.titulo || 'sem título'}</span>
            <span>{card.idadeDias} dias</span>
          </label>
        {:else}
          <p class="nota">Nenhum card aberto desta pessoa no mês.</p>
        {/each}
      </fieldset>
      <Input label="Tempo de casa" bind:value={tempoDeCasa} />
      <Field label="Pontos fortes">
        <textarea bind:value={pontosFortes} rows="3"></textarea>
      </Field>
      <div class="acoes">
        <Button variant="ghost" onclick={() => ir(1)}>Voltar</Button>
        <Button variant="primary" onclick={verDiagnostico}>Ver diagnóstico</Button>
      </div>
    </section>
  {:else if passo === 3 && diagnostico}
    <section class="bloco" aria-label="Diagnóstico">
      <div class="faixa">
        <p><span>Qualidade aparente</span><strong>{pct(diagnostico.qualidadeAparente)}</strong></p>
        <p><span>Qualidade real</span><strong>{diagnostico.qualidadeReal === undefined ? 'sem base' : pct(diagnostico.qualidadeReal)}</strong></p>
        <p><span>Probabilidade da meta</span><strong>{diagnostico.probabilidadeMeta === undefined ? 'sem base' : pct(diagnostico.probabilidadeMeta * 100)}</strong></p>
        <p><span>Mediana</span><strong>{horas(diagnostico.avant.horas.mediana)}</strong></p>
      </div>
      <p class="nota">Meta de 85% no prazo. {diagnostico.avant.horas.p85 === undefined ? 'P85 sem base.' : `P85 ${horas(diagnostico.avant.horas.p85)}.`}</p>
      {#if causas.length}
        <div class="selos">
          {#each causas as causa (causa.chave)}
            <StatusLozenge tone={causa.chave === 'retrabalho' ? 'warn' : causa.chave === 'sobrecarga' ? 'danger' : 'neutral'}>
              {causa.nome} {pct(causa.peso * 100)}
            </StatusLozenge>
          {/each}
        </div>
      {:else}
        <p class="nota">Causas com base: sem base.</p>
      {/if}
      {#if barrasPessoa.some((item) => item.aparente !== undefined || item.retrabalho !== undefined)}
        <BarChart
          label="Qualidade aparente do painel × retrabalho real no Git"
          unit="%"
          categories={barrasPessoa.map((item) => item.nome)}
          series={[
            ...(barrasPessoa.some((item) => item.aparente !== undefined)
              ? [{ id: 'aparente', label: 'Qualidade aparente', values: barrasPessoa.map((item) => item.aparente ?? 0), tone: 'accent' as const }]
              : []),
            ...(barrasPessoa.some((item) => item.retrabalho !== undefined)
              ? [{ id: 'retrabalho', label: 'Retrabalho no Git', values: barrasPessoa.map((item) => item.retrabalho ?? 0), tone: 'ink' as const }]
              : []),
          ]}
        />
        <p class="nota">Onde não há base, a barra fica em zero.</p>
      {/if}
      {#if pontosTendencia.length}
        <LineChart
          label="Tendência de entregas e desvios"
          categories={pontosTendencia.map((ponto) => ponto.mes)}
          series={[
            { id: 'entregas', label: 'Entregas no prazo', values: pontosTendencia.map((ponto) => ponto.entregas), tone: 'accent' },
            { id: 'desvios', label: 'Desvios', values: pontosTendencia.map((ponto) => ponto.desvios), tone: 'ink' },
          ]}
        />
      {/if}
      <DataTable
        columns={[
          { id: 'nome', label: 'Cruzamento', kind: 'text' },
          { id: 'evidencia', label: 'Evidência', kind: 'metric' },
          { id: 'cruzada', label: 'Leitura', kind: 'text' },
        ]}
        rows={tabelaCruzamento}
        caption="Cruzamento AVANT × Git"
      />
      {#if abertosTabela.length}
        <DataTable
          columns={[
            { id: 'codigo', label: 'Card', kind: 'code' },
            { id: 'titulo', label: 'Título', kind: 'text' },
            { id: 'idade', label: 'Idade', kind: 'metric' },
            { id: 'nota', label: 'Nota', kind: 'text' },
          ]}
          rows={abertosTabela}
          caption="Cards abertos desta pessoa no mês"
        />
      {/if}
      <div class="acoes">
        <Button variant="ghost" onclick={() => ir(2)}>Voltar</Button>
        <Button variant="primary" onclick={() => ir(4)}>Ver textos</Button>
      </div>
    </section>
  {:else if passo === 4 && entregaveis}
    <section class="bloco" aria-label="Textos da auditoria">
      <Tabs items={abas} bind:value={aba} label="Entregáveis" />
      <pre>{textoAba}</pre>
      <div class="acoes">
        <Button variant="ghost" onclick={() => ir(3)}>Voltar</Button>
        <Button variant="secondary" onclick={copiar}>Copiar</Button>
        <Button variant="secondary" onclick={exportar}>Exportar PDF</Button>
        <Button variant="primary" disabled={salvando} loading={salvando} onclick={salvar}>Salvar auditoria</Button>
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
    gap: var(--space-16);
    max-width: 980px;
    margin: 0 auto;
    padding: var(--space-24) var(--space-16) var(--space-48);
  }
  .topo,
  .passos,
  .acoes,
  .selos,
  .faixa
  {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-12);
  }
  .topo { align-items: end; justify-content: space-between; }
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
  .bloco
  {
    display: grid;
    gap: var(--space-12);
  }
  .grade
  {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: var(--space-12);
  }
  .faixa p
  {
    display: flex;
    align-items: baseline;
    gap: var(--space-8);
    margin: 0;
    padding: var(--space-4) var(--space-16);
    border-left: 1px solid var(--color-line);
    border-radius: var(--radius-none);
    color: var(--color-muted);
    font-family: var(--font-ui);
    font-size: var(--font-size-sm);
  }
  .faixa p:first-child
  {
    padding-left: 0;
    border-left: 0;
  }
  .faixa strong
  {
    color: var(--color-ink);
    font-family: var(--font-mono);
    font-size: var(--font-size-md);
    font-weight: 500;
    font-variant-numeric: tabular-nums;
  }
  fieldset
  {
    display: grid;
    gap: var(--space-8);
    margin: 0;
    padding: var(--space-12) 0 0;
    border: 0;
    border-top: 1px solid var(--color-line);
    border-radius: var(--radius-none);
  }
  legend
  {
    padding: 0;
    color: var(--color-ink);
    font-family: var(--font-display);
    font-size: var(--font-size-sm);
    font-weight: 600;
  }
  .marcavel
  {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-8);
    color: var(--color-ink);
    font-family: var(--font-ui);
    font-size: var(--font-size-ui);
  }
  .marcavel input { accent-color: var(--color-accent); }
  .codigo
  {
    font-family: var(--font-mono);
    font-size: var(--font-size-xs);
    font-variant-numeric: tabular-nums;
  }
  textarea,
  input[type='month'],
  input[type='file']
  {
    width: 100%;
    box-sizing: border-box;
    padding: var(--space-8);
    border: 1px solid var(--color-line-strong);
    border-radius: var(--radius-control);
    background: var(--color-field);
    color: var(--color-ink);
    font-family: var(--font-ui);
    font-size: var(--font-size-ui);
  }
  pre
  {
    margin: 0;
    white-space: pre-wrap;
    color: var(--color-ink);
    font-family: var(--font-ui);
    font-size: var(--font-size-ui);
  }
  @media (width <= 720px)
  {
    .grade { grid-template-columns: 1fr; }
  }
</style>
