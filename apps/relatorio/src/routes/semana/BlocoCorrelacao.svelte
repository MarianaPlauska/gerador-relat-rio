<script lang="ts">
  import type { CardSnapshot } from '@supervisao/core';
  import type { GovernancaSemana } from '#lib/armazenamento.ts';
  import { gerarDossieExterno } from '#lib/correlacao/dossie.ts';
  import
  {
    AVISO_IA_OPCIONAL, DESCRICAO_MOTOR_LOCAL, MODELO_PADRAO, carregarConfigIa, salvarConfigIa, sintetizarComIaGratuita,
    type ConfigIaOpcional, type ProvedorIaGratuita,
  } from '#lib/correlacao/iaOpcional.ts';
  import type { ItemGitMd, ResultadoCorrelacao } from '#lib/correlacao/motorCorrelacao.ts';
  import type { RiscoMarkovCard } from '#lib/previsao/motorProbabilistico.ts';
  import { Button, Input, Select } from '#lib/ui/index.ts';
  import { horasDaDemanda } from '#lib/visao.ts';

  let {
    card,
    responsavel,
    ehExcedente,
    gov,
    abertas,
    correlacao,
    riscoMarkov,
    gitMd,
    onImportarGitMd,
    onLimparGitMd,
    onAlternarImpacto,
    onDefinirDependencia,
  }: {
    card: CardSnapshot;
    responsavel: string;
    ehExcedente: boolean;
    gov: GovernancaSemana;
    abertas: CardSnapshot[];
    correlacao: ResultadoCorrelacao;
    riscoMarkov: RiscoMarkovCard;
    gitMd: ItemGitMd[];
    onImportarGitMd: (arquivos: File[]) => Promise<string>;
    onLimparGitMd: () => string;
    onAlternarImpacto: (codigoExc: string, codigoImpactado: string) => void;
    onDefinirDependencia: (codigo: string, dependeDe: string) => void;
  } = $props();

  let inputArquivoMd = $state<HTMLInputElement>();
  let feedback = $state('');
  let iaAberta = $state(false);
  let cfgIa = $state<ConfigIaOpcional>(carregarConfigIa());
  let rodandoIa = $state(false);
  let respostaIa = $state('');
  let erroIa = $state('');

  $effect(() =>
  {
    void card.codigo;
    feedback = '';
    respostaIa = '';
    erroIa = '';
  });

  function montarDossie(): string
  {
    const infoExc = gov.excedentePorItem?.[card.codigo];
    return gerarDossieExterno({
      card,
      responsavel,
      horas: horasDaDemanda(card),
      ehExcedente,
      motivoEntrada: infoExc?.motivo,
      impactados: infoExc?.impactados,
      correlacao,
    });
  }

  async function copiarDossie()
  {
    const texto = montarDossie();
    if (!texto) return;
    try
    {
      await navigator.clipboard.writeText(texto);
      feedback = 'Dossiê anonimizado copiado.';
    }
    catch
    {
      feedback = 'Não consegui copiar automaticamente.';
    }
  }

  function atualizarCfgIa(patch: Partial<ConfigIaOpcional>)
  {
    cfgIa = { ...cfgIa, ...patch };
    salvarConfigIa(cfgIa);
  }

  async function rodarSinteseIa()
  {
    const dossie = montarDossie();
    if (!dossie) return;
    rodandoIa = true;
    erroIa = '';
    respostaIa = '';
    try
    {
      respostaIa = await sintetizarComIaGratuita(dossie, cfgIa);
    }
    catch (falha)
    {
      erroIa = falha instanceof Error ? falha.message : String(falha);
    }
    finally
    {
      rodandoIa = false;
    }
  }

  async function copiarRespostaIa()
  {
    if (!respostaIa) return;
    try
    {
      await navigator.clipboard.writeText(respostaIa);
      feedback = 'Síntese copiada.';
    }
    catch
    {
      feedback = 'Não consegui copiar a síntese.';
    }
  }
</script>

<div class="bloco-gaveta">
  <h3>Risco probabilístico e correlação local</h3>
  <p class="risco-linha" data-nivel={riscoMarkov.nivel}>{riscoMarkov.explicacao}</p>
  {#if correlacao.recorrencia}
    <p class="alerta-recorrencia">{correlacao.recorrencia.resumo}</p>
  {/if}
  {#if correlacao.evidencias.length}
    <ul class="lista-correlacao">
      {#each correlacao.evidencias as ev (ev.id)}
        {@const codigoEv = ev.codigo?.trim().toUpperCase()}
        {@const existeNaSemana = !!codigoEv && abertas.some((c) => c.codigo.trim().toUpperCase() === codigoEv)}
        {@const jaImpactada = !!codigoEv && (gov.excedentePorItem?.[card.codigo]?.impactados ?? []).includes(codigoEv)}
        {@const jaDep = !!codigoEv && (gov.dependenciaPorItem?.[card.codigo] ?? '').trim().toUpperCase() === codigoEv}
        <li>
          <div class="correlacao-info">
            <code>{codigoEv || (ev.fonte === 'git' ? 'GIT' : '-')}</code>
            <span class="titulo-ev" title={ev.titulo}>{ev.titulo}</span>
            {#if ev.motivos.length}
              <span class="detalhe-ev">{ev.motivos.join(' · ')}</span>
            {/if}
          </div>
          {#if codigoEv && codigoEv !== card.codigo.trim().toUpperCase()}
            {#if ehExcedente && existeNaSemana}
              <Button
                variant={jaImpactada ? 'secondary' : 'ghost'}
                size="compact"
                onclick={() => onAlternarImpacto(card.codigo, codigoEv)}
              >
                {jaImpactada ? 'Impactada' : 'Marcar impacto'}
              </Button>
            {:else}
              <Button
                variant={jaDep ? 'secondary' : 'ghost'}
                size="compact"
                onclick={() => onDefinirDependencia(card.codigo, jaDep ? '' : codigoEv)}
              >
                {jaDep ? 'Vinculada' : 'Vincular dep.'}
              </Button>
            {/if}
          {/if}
        </li>
      {/each}
    </ul>
  {:else}
    <p class="nota">Sem histórico parecido encontrado. Importe um .md do Git para cruzar PRs e arquivos.</p>
  {/if}
  <div class="acoes-correlacao">
    <Button variant="secondary" size="compact" onclick={copiarDossie}>
      Copiar dossiê anonimizado
    </Button>
    <Button variant="ghost" size="compact" onclick={() => inputArquivoMd?.click()}>
      Importar .md do Git{gitMd.length ? ` (${gitMd.length})` : ''}
    </Button>
    {#if gitMd.length}
      <Button variant="ghost" size="compact" onclick={() => (feedback = onLimparGitMd())}>Limpar .md</Button>
    {/if}
    <Button variant="ghost" size="compact" onclick={() => (iaAberta = !iaAberta)}>
      {iaAberta ? 'Ocultar IA opcional' : 'IA gratuita opcional'}
    </Button>
  </div>
  <input
    bind:this={inputArquivoMd}
    type="file"
    accept=".md,.txt,text/markdown"
    multiple
    hidden
    aria-label="Importar arquivo Markdown do Git"
    onchange={async (evento) =>
    {
      const input = evento.currentTarget;
      const arquivos = [...(input.files ?? [])];
      input.value = '';
      if (arquivos.length) feedback = await onImportarGitMd(arquivos);
    }}
  />
  {#if feedback}<p class="nota" role="status">{feedback}</p>{/if}
  {#if iaAberta}
    <div class="painel-ia">
      <p class="nota">{DESCRICAO_MOTOR_LOCAL} {AVISO_IA_OPCIONAL}</p>
      <Select
        label="Provedor gratuito (ZDR)"
        value={cfgIa.provedor}
        options={[
          { id: 'cloudflare', label: 'Cloudflare Workers AI (ZDR)' },
          { id: 'groq', label: 'Groq API (ativar ZDR no painel)' },
        ]}
        aomudar={(valor) =>
        {
          const prov = valor as ProvedorIaGratuita;
          atualizarCfgIa({ provedor: prov, modelo: MODELO_PADRAO[prov] });
        }}
      />
      {#if cfgIa.provedor === 'cloudflare'}
        <Input
          label="Cloudflare Account ID"
          value={cfgIa.accountId}
          placeholder="Ex.: a1b2c3d4..."
          aodigitar={(valor) => atualizarCfgIa({ accountId: valor })}
        />
      {/if}
      <Input
        label="Token da API"
        type="password"
        value={cfgIa.token}
        placeholder="Cole sua chave gratuita"
        aodigitar={(valor) => atualizarCfgIa({ token: valor })}
      />
      <Input
        label="Modelo"
        value={cfgIa.modelo}
        aodigitar={(valor) => atualizarCfgIa({ modelo: valor })}
      />
      <Button variant="secondary" size="compact" loading={rodandoIa} onclick={rodarSinteseIa}>
        Gerar síntese anonimizada
      </Button>
      {#if erroIa}<p class="erro">{erroIa}</p>{/if}
      {#if respostaIa}
        <pre class="texto-resposta">{respostaIa}</pre>
        <Button variant="ghost" size="compact" onclick={copiarRespostaIa}>Copiar síntese</Button>
      {/if}
    </div>
  {/if}
</div>

<style>
  .bloco-gaveta
  {
    display: grid;
    gap: var(--space-8);
    padding-top: var(--space-12);
    border-top: 1px solid var(--color-line);
  }
  h3
  {
    margin: 0;
    color: var(--color-ink);
    font-family: var(--font-display);
    font-size: var(--font-size-ui);
    font-weight: 600;
  }
  .nota,
  .erro,
  .risco-linha,
  .alerta-recorrencia
  {
    margin: 0;
    color: var(--color-muted);
    font-family: var(--font-ui);
    font-size: var(--font-size-sm);
    line-height: 1.45;
  }
  .erro { color: var(--color-danger); }
  .risco-linha { color: var(--color-ink); font-weight: 500; }
  .risco-linha[data-nivel='alto'] { color: var(--color-danger); }
  .risco-linha[data-nivel='medio'] { color: var(--color-warn); }
  .alerta-recorrencia { color: var(--color-warn); font-weight: 600; }
  .lista-correlacao
  {
    display: grid;
    margin: 0;
    padding: 0;
    border-top: 1px solid var(--color-line);
    list-style: none;
  }
  .lista-correlacao li
  {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: center;
    gap: var(--space-8);
    padding: var(--space-8) 0;
    border-bottom: 1px solid var(--color-line);
  }
  .correlacao-info
  {
    display: grid;
    min-width: 0;
    gap: var(--space-4);
  }
  .correlacao-info code
  {
    color: var(--color-ink);
    font-family: var(--font-mono);
    font-size: var(--font-size-xs);
  }
  .titulo-ev
  {
    overflow: hidden;
    color: var(--color-ink);
    font-size: var(--font-size-sm);
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .detalhe-ev
  {
    color: var(--color-muted);
    font-size: var(--font-size-xs);
  }
  .acoes-correlacao
  {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-8);
  }
  .painel-ia
  {
    display: grid;
    gap: var(--space-8);
    padding-top: var(--space-8);
    border-top: 1px solid var(--color-line);
  }
  .texto-resposta
  {
    width: 100%;
    margin: 0;
    padding: var(--space-8) 0;
    border-top: 1px solid var(--color-line);
    border-bottom: 1px solid var(--color-line);
    color: var(--color-ink);
    font-family: var(--font-ui);
    font-size: var(--font-size-sm);
    white-space: pre-wrap;
  }
</style>
