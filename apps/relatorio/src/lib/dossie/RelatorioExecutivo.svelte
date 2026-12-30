<script lang="ts">
  import type { DossieVivo, ResumoExecutivoDossie } from './typesDossie.ts';
  import { analisarPeriodo, fmtHoras } from './analisePeriodo.ts';
  import { formatarDataBrDossie } from './parserAvantExpandido.ts';
  import { janelasDasOndas } from './pdfVetorial/ondas.ts';
  import { Button, Icon, IconButton } from '#lib/ui/index.ts';

  interface Props
  {
    dossie: DossieVivo;
    resumo: ResumoExecutivoDossie;
    chancePct: number;
    aoAlterar: (resumo: ResumoExecutivoDossie) => void;
    aoRegerar: () => void;
    aoRefinar: () => void;
    refinando: boolean;
  }

  let { dossie, resumo, chancePct, aoAlterar, aoRegerar, aoRefinar, refinando }: Props = $props();
  const analise = $derived(analisarPeriodo(dossie));
  const conta = $derived(analise.conta);
  const historico = $derived(dossie.historico);
  const meta = $derived(dossie.parametros.metaConfiancaPct ?? 85);
  const temDiaAgora = $derived(janelasDasOndas(dossie).DEZ.diasUteis > 0);
  const maiorCarga = $derived(Math.max(1, ...analise.equipe.map((p) => Math.max(p.horasPeriodo, p.horasAbertas))));
  const pct = (horas: number) => `${Math.max(0, (horas / maiorCarga) * 100)}%`;
  const editarLista = (texto: string, campo: 'protecao' | 'suporteAlinhamento') => aoAlterar({
    ...resumo,
    regrasOperacao: { ...resumo.regrasOperacao, [campo]: texto.split('\n').map((linha) => linha.trim()).filter(Boolean) },
    atualizadoManualmente: true,
  });
  const confirmacoes = $derived(resumo.confirmacoesGestao ?? []);
  const salvarConfirmacoes = (lista: string[]) => aoAlterar({ ...resumo, confirmacoesGestao: lista, atualizadoManualmente: true });
  function adicionarConfirmacao(evento: Event): void
  {
    const campo = evento.currentTarget as HTMLTextAreaElement;
    if (!campo.value.trim()) return;
    salvarConfirmacoes([...confirmacoes, campo.value]);
    campo.value = '';
  }
</script>

<section class="relatorio-executivo" aria-label="Relatório do dossiê">
  <header class="relatorio-cabecalho">
    <div>
      <h2>Relatório do período</h2>
      <p class="apoio">{formatarDataBrDossie(conta.inicio)} a {formatarDataBrDossie(conta.fim)} · {temDiaAgora ? `${chancePct}% de chance de fechar a janela atual` : 'sem dia útil na janela atual'}</p>
    </div>
    <div class="acoes-relatorio">
      <Button size="compact" variant="ghost" onclick={aoRegerar}>Refazer textos</Button>
      <Button size="compact" variant="secondary" loading={refinando} onclick={aoRefinar}>Refinar com IA</Button>
    </div>
  </header>

  <section>
    <h3>Resumo direto</h3>
    <textarea aria-label="Resumo direto" rows="3" value={resumo.resumoDireto} onchange={(e) => aoAlterar({ ...resumo, resumoDireto: e.currentTarget.value, atualizadoManualmente: true })}></textarea>
  </section>

  <section>
    <h3>{analise.precisaMexer ? 'Por que precisamos mexer no cronograma' : 'Como o cronograma cabe no período'}</h3>
    <ul class="motivos">
      {#each analise.motivos as motivo (motivo.titulo)}
        <li><strong>{motivo.titulo}.</strong> {motivo.texto}</li>
      {/each}
    </ul>
  </section>

  <section>
    <h3>Como a conta do tempo foi feita</h3>
    <dl class="contas">
      <div>
        <dt>Dias de trabalho reais</dt>
        <dd class="apoio">{conta.diasCalendario} no calendário, menos {conta.fimDeSemana} de fim de semana, menos {conta.folgas} de recesso e feriado</dd>
        <dd class="resultado">{conta.diasUteis} dias</dd>
      </div>
      {#if historico?.horasSeguras}
        <div>
          <dt>Tempo seguro de entrega ({meta}%)</dt>
          <dd class="apoio">Tempo que cobriu {meta}% das {historico.entregues} tarefas já entregues</dd>
          <dd class="resultado">{fmtHoras(historico.horasSeguras)}h</dd>
        </div>
      {/if}
      {#if historico?.suporte}
        <div>
          <dt>Fatia do suporte</dt>
          <dd class="apoio">{historico.suporte} chamados em {historico.total} tarefas lidas; o plano reserva {conta.reservaPct}%</dd>
          <dd class="resultado">{Math.round((historico.suporte / historico.total) * 100)}%</dd>
        </div>
      {/if}
      <div>
        <dt>Dias livres para projetos</dt>
        <dd class="apoio">{conta.diasUteis} dias úteis x {100 - conta.reservaPct}%, por pessoa</dd>
        <dd class="resultado">cerca de {conta.diasLivres} dias</dd>
      </div>
    </dl>
  </section>

  <section>
    <h3>Como está a equipe hoje</h3>
    <ul class="equipe">
      {#each analise.equipe as pessoa (pessoa.nome)}
        {@const acima = pessoa.horasAbertas > pessoa.horasLivres}
        <li>
          <div class="quem"><strong>{pessoa.nome}</strong><span class="apoio">{pessoa.abertas} em aberto, {pessoa.criticasAltas} críticas ou altas</span></div>
          <svg class="trilho" role="img" aria-label={`${pessoa.nome}: ${fmtHoras(pessoa.horasAbertas)}h em aberto de ${fmtHoras(pessoa.horasLivres)}h livres`}>
            <title>{fmtHoras(pessoa.horasPeriodo)}h no período: {fmtHoras(pessoa.horasLivres)}h para projetos e {fmtHoras(pessoa.horasPeriodo - pessoa.horasLivres)}h para suporte</title>
            <rect class="periodo" y="0" height="14" width={pct(pessoa.horasPeriodo)} />
            <rect class="suporte" y="0" height="14" x={pct(pessoa.horasLivres)} width={pct(pessoa.horasPeriodo - pessoa.horasLivres)} />
            <rect class="aberto" y="3" height="8" width={pct(Math.min(pessoa.horasAbertas, pessoa.horasLivres))} />
            {#if acima}<rect class="passou" y="3" height="8" x={pct(pessoa.horasLivres)} width={pct(pessoa.horasAbertas - pessoa.horasLivres)} />{/if}
          </svg>
          <div class="horas"><strong>{fmtHoras(pessoa.horasAbertas)}h de {fmtHoras(pessoa.horasLivres)}h livres</strong><span class="apoio" class:risco={acima}>{acima ? `Passa em ${fmtHoras(pessoa.horasAbertas - pessoa.horasLivres)}h` : `Sobram ${fmtHoras(pessoa.horasLivres - pessoa.horasAbertas)}h`}</span></div>
        </li>
      {/each}
    </ul>
    <p class="legenda apoio"><i class="aberto"></i> Em aberto <i class="passou"></i> Acima do limite <i class="periodo"></i> Livre para projetos <i class="suporte"></i> Suporte ({conta.reservaPct}%)</p>
    {#if historico}
      <div class="rolagem">
        <table>
          <thead><tr><th>Responsável</th><th class="numero">Já entregou</th><th class="numero">Em aberto</th><th class="numero">Tempo comum</th><th class="numero">Tempo seguro ({meta}%)</th></tr></thead>
          <tbody>
            {#each analise.equipe as pessoa (pessoa.nome)}
              <tr>
                <td>{pessoa.nome}</td>
                <td class="numero">{pessoa.entregues ?? 0}</td>
                <td class="numero">{pessoa.abertas}</td>
                <td class="numero">{pessoa.horasComum !== undefined ? `${fmtHoras(pessoa.horasComum)}h` : 'sem base'}</td>
                <td class="numero">{pessoa.horasSeguras !== undefined ? `${fmtHoras(pessoa.horasSeguras)}h` : 'poucas entregas'}</td>
              </tr>
            {/each}
          </tbody>
        </table>
      </div>
    {:else}
      <p class="apoio">Entregas e tempo por pessoa aparecem quando a leitura traz as tarefas concluídas.</p>
    {/if}
  </section>

  <section>
    <h3>O que vamos manter, adiantar ou adiar</h3>
    {#each analise.grupos as grupo (grupo.id)}
      <article class="grupo">
        <div class="fazer"><strong>{grupo.fazer}</strong><span class="apoio">{grupo.janela}</span></div>
        <div class="tarefas">
          {#each grupo.pessoas as pessoa (pessoa.nome)}
            <div>
              <strong>{pessoa.nome}</strong>
              <ul>{#each pessoa.tarefas as tarefa (tarefa.codigo)}<li><span class="codigo">{tarefa.codigo}</span> {tarefa.titulo}</li>{/each}</ul>
            </div>
          {/each}
        </div>
        <div class="decisao"><span class="prazo">{grupo.prazo}</span><p>{grupo.motivo}</p></div>
      </article>
    {:else}
      <p class="apoio">Nenhuma tarefa em aberto.</p>
    {/each}
  </section>

  <section>
    <h3>Plano de ação</h3>
    <div class="plano">
      <label>{analise.parteA.titulo}
        <textarea rows="6" value={resumo.regrasOperacao.protecao.join('\n')} onchange={(e) => editarLista(e.currentTarget.value, 'protecao')}></textarea>
      </label>
      <label>{analise.parteB.titulo}
        <textarea rows="6" value={resumo.regrasOperacao.suporteAlinhamento.join('\n')} onchange={(e) => editarLista(e.currentTarget.value, 'suporteAlinhamento')}></textarea>
      </label>
    </div>
  </section>

  <section>
    <h3>Confirmações pendentes da gestão</h3>
    <ul class="confirmacoes">
      {#each confirmacoes as item, indice (`${indice}-${item}`)}
        <li>
          <textarea aria-label={`Confirmação ${indice + 1}`} rows="1" value={item} onchange={(e) => salvarConfirmacoes(confirmacoes.map((atual, i) => i === indice ? e.currentTarget.value : atual))}></textarea>
          <IconButton label={`Remover confirmação ${indice + 1}`} size="compact" variant="ghost" onclick={() => salvarConfirmacoes(confirmacoes.filter((_, i) => i !== indice))}>{#snippet icon()}<Icon name="close" />{/snippet}</IconButton>
        </li>
      {/each}
      <li><textarea aria-label="Nova confirmação" rows="1" placeholder="Adicionar confirmação" onchange={adicionarConfirmacao}></textarea></li>
    </ul>
    <label class="ocultar-pdf"><input type="checkbox" checked={Boolean(resumo.ocultarConfirmacoesPdf)} onchange={(e) => aoAlterar({ ...resumo, ocultarConfirmacoesPdf: e.currentTarget.checked, atualizadoManualmente: true })} /> Deixar fora do PDF</label>
  </section>
</section>

<style>
  .relatorio-executivo { display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--space-24); max-width: 1100px; margin: 0 auto; color: var(--color-ink); font: var(--font-size-ui)/1.45 var(--font-ui); }
  .relatorio-cabecalho { display: flex; align-items: center; justify-content: space-between; gap: var(--space-12); flex-wrap: wrap; }
  h2, h3, p, ul { margin: 0; }
  h2 { font: 600 var(--font-size-md)/1.2 var(--font-display); }
  h3 { margin-bottom: var(--space-8); font: 600 var(--font-size-ui)/1.3 var(--font-display); }
  ul { padding: 0; list-style: none; }
  .apoio { color: var(--color-muted); font-size: var(--font-size-label); font-weight: 400; }
  .apoio.risco { color: var(--color-danger); font-weight: 600; }
  .acoes-relatorio { display: flex; align-items: center; gap: var(--space-8); }
  textarea { width: 100%; field-sizing: content; resize: vertical; border: 1px solid var(--color-line); border-radius: var(--radius-control); padding: var(--space-8) var(--space-12); background: var(--color-field); color: var(--color-ink); font: var(--font-size-ui)/1.45 var(--font-ui); }
  .motivos { display: grid; gap: var(--space-8); }
  .contas { margin: 0; }
  .contas div { display: grid; grid-template-columns: minmax(0, 15rem) minmax(0, 1fr) auto; align-items: baseline; gap: var(--space-12); padding: var(--space-8) 0; border-bottom: 1px solid var(--color-line); }
  .contas dt { font-weight: 600; }
  .contas dd { margin: 0; }
  .resultado { font-size: var(--font-size-md); font-weight: 600; font-variant-numeric: tabular-nums; text-align: right; white-space: nowrap; }
  .equipe { display: grid; gap: var(--space-12); }
  .equipe li { display: grid; grid-template-columns: minmax(0, 13rem) minmax(0, 1fr) 11rem; align-items: center; gap: var(--space-12); }
  .quem, .horas, .fazer { display: grid; }
  .horas { font-variant-numeric: tabular-nums; text-align: right; }
  .trilho { display: block; width: 100%; height: 14px; }
  .trilho .periodo { fill: var(--color-field); }
  .trilho .suporte { fill: var(--color-line-strong); }
  .trilho .aberto { fill: var(--color-ok); }
  .trilho .passou { fill: var(--color-danger); }
  .legenda .periodo { border: 1px solid var(--color-line-strong); background: var(--color-field); }
  .legenda .suporte { background: var(--color-line-strong); }
  .legenda .aberto { background: var(--color-ok); }
  .legenda .passou { background: var(--color-danger); }
  .legenda { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-4) var(--space-8); margin-top: var(--space-12); }
  .legenda i { flex: none; width: 10px; height: 10px; }
  .legenda i:not(:first-child) { margin-left: var(--space-8); }
  .rolagem { margin-top: var(--space-12); overflow-x: auto; }
  table { width: 100%; border-collapse: collapse; text-align: left; font-size: var(--font-size-label); }
  th, td { padding: var(--space-8); border-bottom: 1px solid var(--color-line); }
  th { color: var(--color-muted); font-size: var(--font-size-label); font-weight: 600; letter-spacing: normal; text-transform: none; white-space: nowrap; }
  .numero { font-variant-numeric: tabular-nums; text-align: right; }
  .grupo { display: grid; grid-template-columns: 10rem minmax(0, 1fr) minmax(0, 18rem); gap: var(--space-16); padding: var(--space-12) 0; border-top: 1px solid var(--color-line); }
  .fazer { align-content: start; }
  .tarefas { display: grid; gap: var(--space-8); }
  .codigo { color: var(--color-muted); font-variant-numeric: tabular-nums; white-space: nowrap; }
  .prazo { font-weight: 600; font-variant-numeric: tabular-nums; }
  .plano { display: grid; grid-template-columns: 1fr 1fr; gap: var(--space-16); }
  .plano label { display: grid; align-content: start; gap: var(--space-8); font-weight: 600; }
  .confirmacoes { display: grid; gap: var(--space-4); }
  .confirmacoes li { display: grid; grid-template-columns: minmax(0, 1fr) var(--size-control); align-items: start; gap: var(--space-4); }
  .confirmacoes textarea { resize: none; }
  .ocultar-pdf { display: inline-flex; align-items: center; gap: var(--space-8); min-height: 36px; margin-top: var(--space-8); color: var(--color-muted); font-size: var(--font-size-label); }
  :global(.relatorio-executivo :focus-visible) { outline: 2px solid var(--color-accent); outline-offset: 2px; }

  @media (width <= 1024px) {
    .grupo { grid-template-columns: 9rem minmax(0, 1fr); }
    .decisao { grid-column: 2; }
  }
  @media (width <= 640px) {
    .contas div { grid-template-columns: minmax(0, 1fr) auto; }
    .contas dd.apoio { grid-column: 1 / -1; grid-row: 2; }
    .equipe li, .grupo, .plano { grid-template-columns: minmax(0, 1fr); gap: var(--space-8); }
    .horas { text-align: left; }
    .decisao { grid-column: auto; }
  }
</style>
