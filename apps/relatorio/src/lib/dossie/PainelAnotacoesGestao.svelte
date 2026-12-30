<script lang="ts">
  import { analisarAnotacoesGestao, rotulosDasJanelas, type ResultadoAnotacoes, type TipoAlertaAnotacao } from '../inteligencia/parserAnotacoesGestao.ts';
  import { Button } from '../ui/index.ts';
  import { periodoDoDossie } from './periodoDossie.ts';
  import { storeDossie } from './storeDossie.svelte.ts';
  import type { DossieVivo } from './typesDossie.ts';

  let {
    dossie,
    aplicada,
    aoAplicar,
    aoDesfazer,
  }: {
    dossie: DossieVivo;
    aplicada: boolean;
    aoAplicar: (resultado: ResultadoAnotacoes, texto: string) => void;
    aoDesfazer: () => void;
  } = $props();

  let estimativas = $state<Record<string, number>>({});

  const rotulos = $derived(rotulosDasJanelas(dossie));
  const texto = $derived(dossie.narrativaExecutiva.anotacoesGestao ?? '');
  const resultado = $derived(texto.trim() ? analisarAnotacoesGestao(texto, dossie, { estimativasHoras: estimativas }) : undefined);
  const daAnotacao = $derived(resultado?.movimentos.filter((m) => m.origem === 'anotacao') ?? []);
  const porCapacidade = $derived(resultado?.movimentos.filter((m) => m.origem === 'capacidade') ?? []);
  const aplicaveis = $derived(resultado?.movimentos.filter((m) => dossie.itens[m.codigo] && Object.keys(m.mudancas).length) ?? []);
  const foraDoDossie = $derived(daAnotacao.filter((m) => !dossie.itens[m.codigo]));

  const ROTULO_ALERTA: Record<TipoAlertaAnotacao, string> = $derived({
    choque_contratual: `Compromisso ${periodoDoDossie(dossie).selo}`,
    escopo_mvp: 'Versão mínima ou completa',
    bloqueio_externo: 'Dependência de terceiro',
    deslocamento_capacidade: 'Ocupação acima de 85%',
    pausa_p2: 'Pausar prazo futuro',
    card_fora_do_dossie: 'Fora do dossiê',
  });
  const fmt = (n: number) => n.toLocaleString('pt-BR', { maximumFractionDigits: 1 });
  const flagsTexto = (m: { codigo: string }) =>
  {
    const card = resultado?.cards.find((c) => c.codigo === m.codigo);
    if (!card?.flags.length) return '';
    const grupos: Record<string, string[]> = {};
    const nomes: Record<string, string> = {
      EXPANSAO_ESCOPO: 'Escopo novo',
      REGRA_NEGOCIO: 'Regra',
      DUVIDA_ARQUITETURA: 'Dúvida',
      BLOQUEIO_EXTERNO: 'Depende de',
    };
    for (const f of card.flags) (grupos[nomes[f.tipo] ?? f.tipo] ??= []).push(f.rotulo);
    return Object.entries(grupos).map(([k, v]) => `${k}: ${v.join(', ')}`).join(' · ');
  };
</script>

<div class="painel-anotacoes">
  <label class="rotulo" for="anotacoes-gestao">Anotações da reunião, do jeito que foram escritas</label>
  <textarea
    id="anotacoes-gestao"
    rows="6"
    placeholder={'MEXER:\nAdiantar para agora\nMariana: DEV-020\nDeixar para a virada\nDouglas: DEV-045'}
    value={texto}
    onfocus={() => storeDossie.marcarCampoEmFoco('narrativa.anotacoesGestao')}
    onblur={() => storeDossie.liberarCampoEmFoco('narrativa.anotacoesGestao')}
    oninput={(e) => storeDossie.atualizarNarrativaDossie({ anotacoesGestao: (e.currentTarget as HTMLTextAreaElement).value })}
  ></textarea>

  {#if aplicada}
    <p class="linha-aplicada" role="status">
      Anotações aplicadas no cronograma.
      <button type="button" class="link-desfazer" onclick={aoDesfazer}>Desfazer</button>
    </p>
  {/if}

  {#if resultado}
    <p class="resumo">
      {resultado.cards.length} {resultado.cards.length === 1 ? 'demanda lida' : 'demandas lidas'}
      {#if resultado.linhasIgnoradas.length}· {resultado.linhasIgnoradas.length} linha(s) sem demanda reconhecida{/if}
    </p>
    {#if resultado.previa}<p class="meta">{resultado.previa}</p>{/if}

    <ul class="lista">
      {#each daAnotacao as m (m.codigo)}
        <li>
          <span class="mono">{m.codigo}</span>
          <span class="titulo">{m.titulo || 'Sem cadastro no dossiê'}</span>
          {#if m.acao === 'concluir'}
            <span class="mono janela muda">Concluída</span>
          {:else}
            <span class="mono janela" class:muda={m.moveu}>{rotulos[m.antes]} -> <strong>{rotulos[m.depois]}</strong></span>
          {/if}
          <span class="meta">
            {m.responsavel ? m.responsavel.split(' ')[0] : 'Sem dono'}{m.origemDono === 'dossie' ? ' (do AVANT)' : ''}
            {#if m.horasProjetadas}· {fmt(m.horasProjetadas)}h{/if}
            · {m.impacto}
          </span>
          {#if flagsTexto(m)}
            <span class="flags">{flagsTexto(m)}</span>
          {/if}
        </li>
      {/each}
      {#each porCapacidade as m (m.codigo)}
        <li>
          <span class="mono">{m.codigo}</span>
          <span class="titulo">{m.titulo}</span>
          <span class="mono janela muda">{rotulos[m.antes]} -> <strong>{rotulos[m.depois]}</strong></span>
          <span class="meta">Sugestão para caber: {m.motivo}</span>
        </li>
      {/each}
    </ul>

    {#each foraDoDossie as m (m.codigo)}
      <label class="estimativa">
        <span>Horas estimadas de {m.codigo} (não está no CSV)</span>
        <input
          type="number"
          min="0.5"
          step="0.5"
          value={estimativas[m.codigo] ?? ''}
          onchange={(e) =>
          {
            const v = Number((e.currentTarget as HTMLInputElement).value);
            estimativas = { ...estimativas, [m.codigo]: Number.isFinite(v) && v > 0 ? v : 0 };
          }}
        />
      </label>
    {/each}

    {#if resultado.alertas.length}
      <ul class="alertas">
        {#each resultado.alertas as a, i (i)}
          <li class:grave={a.tipo === 'choque_contratual' || a.tipo === 'escopo_mvp'}>
            <strong>{ROTULO_ALERTA[a.tipo]}:</strong> {a.texto}
          </li>
        {/each}
      </ul>
    {/if}

    <ul class="ocupacao">
      {#each resultado.ocupacao as o (o.nome)}
        <li>
          <span>{o.nome.split(' ')[0]}</span>
          <span class="mono">{fmt(o.horasAntes)}h -> {fmt(o.horasDepois)}h de {fmt(o.capacidadeHoras)}h</span>
          <span class="mono" class:risco={o.pctDepois > 85} class:ok={o.pctDepois <= 85}>{o.pctAntes}% -> {o.pctDepois}%</span>
        </li>
      {/each}
    </ul>
    <p class="meta">{resultado.diasUteisDezembro} d.u. · teto 85%</p>

    <div>
      <Button variant="primary" size="compact" disabled={!aplicaveis.length && !resultado.ajusteParametros} onclick={() => aoAplicar(resultado!, texto)}>
        Aplicar no cronograma
      </Button>
    </div>
  {:else}
    <p class="meta">Uma linha por comando.</p>
  {/if}
</div>

<style>
  .painel-anotacoes
  {
    display: flex;
    flex-direction: column;
    gap: var(--space-8);
    font-family: var(--font-ui);
    font-size: var(--font-size-xs);
    color: var(--color-ink);
  }

  .rotulo,
  .meta,
  .resumo
  {
    margin: 0;
    font-size: var(--font-size-2xs);
    color: var(--color-muted);
  }

  textarea,
  .estimativa input
  {
    width: 100%;
    box-sizing: border-box;
    padding: var(--space-8);
    background: var(--color-field);
    color: var(--color-ink);
    border: 1px solid var(--color-line);
    border-radius: var(--radius-control);
    font-family: var(--font-mono);
    font-size: var(--font-size-2xs);
    resize: vertical;
  }

  .estimativa
  {
    display: grid;
    grid-template-columns: 1fr 88px;
    align-items: center;
    gap: var(--space-8);
    font-size: var(--font-size-2xs);
    color: var(--color-muted);
  }

  .lista,
  .alertas,
  .ocupacao
  {
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .lista
  {
    max-height: 280px;
    overflow-y: auto;
    border-top: 1px solid var(--color-line);
  }

  .lista li
  {
    display: grid;
    grid-template-columns: auto 1fr;
    gap: 0 var(--space-8);
    padding: var(--space-8) 0;
    border-bottom: 1px solid var(--color-line);
  }

  .titulo
  {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .janela,
  .meta,
  .flags
  {
    grid-column: 2;
  }

  .janela
  {
    color: var(--color-muted);
  }

  .janela.muda strong
  {
    color: var(--color-ink);
  }

  .flags
  {
    color: var(--color-warn);
    font-size: var(--font-size-2xs);
  }

  .mono
  {
    font-family: var(--font-mono);
    font-size: var(--font-size-2xs);
  }

  .alertas li
  {
    padding: var(--space-4) 0;
    color: var(--color-muted);
  }

  .alertas li.grave strong
  {
    color: var(--color-danger);
  }

  .ocupacao li
  {
    display: grid;
    grid-template-columns: 72px 1fr auto;
    gap: var(--space-8);
    padding: var(--space-4) 0;
  }

  .risco
  {
    color: var(--color-danger);
  }

  .ok
  {
    color: var(--color-ok);
  }

  .linha-aplicada
  {
    margin: 0;
    color: var(--color-ok);
  }

  .link-desfazer
  {
    padding: 0;
    background: none;
    border: 0;
    color: var(--color-accent);
    font: inherit;
    text-decoration: underline;
    cursor: pointer;
  }
</style>
