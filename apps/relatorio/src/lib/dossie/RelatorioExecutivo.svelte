<script lang="ts">
  import type { DossieVivo, ResumoExecutivoDossie } from './typesDossie.ts';
  import { montarDadosResumoExecutivo } from './resumoExecutivo.ts';
  import { Button } from '#lib/ui/index.ts';

  interface Props
  {
    dossie: DossieVivo;
    resumo: ResumoExecutivoDossie;
    aoAlterar: (resumo: ResumoExecutivoDossie) => void;
    aoRegerar: () => void;
    aoRefinar: () => void;
    refinando: boolean;
  }

  let { dossie, resumo, aoAlterar, aoRegerar, aoRefinar, refinando }: Props = $props();
  const dados = $derived(montarDadosResumoExecutivo(dossie, resumo));
  const fmt = (valor: number) => valor.toLocaleString('pt-BR', { maximumFractionDigits: 1 });
  const editar = (texto: string, campo: 'resumoDireto') => aoAlterar({ ...resumo, [campo]: texto, atualizadoManualmente: true });
  const editarLista = (texto: string, campo: 'confirmacoesGestao' | 'protecao' | 'suporteAlinhamento') =>
  {
    const linhas = texto.split('\n').map((linha) => linha.trim()).filter(Boolean);
    if (campo === 'confirmacoesGestao') aoAlterar({ ...resumo, confirmacoesGestao: linhas, atualizadoManualmente: true });
    else aoAlterar({
      ...resumo,
      regrasOperacao: {
        protecao: resumo.regrasOperacao?.protecao ?? [],
        suporteAlinhamento: resumo.regrasOperacao?.suporteAlinhamento ?? [],
        [campo]: linhas,
      },
      atualizadoManualmente: true,
    });
  };
</script>

<section class="relatorio-executivo" aria-label="Prévia editável do resumo executivo">
  <header class="relatorio-cabecalho">
    <div><span class="sobretitulo">{dados.projeto} · Base AVANT</span><h2>Resumo executivo para diretoria</h2><span class="janela">Janela {dados.janela}</span></div>
    <strong class:risco={dados.chancePct < 70}>Plano seguro · {dados.chancePct}%</strong>
  </header>
  <div class="acoes-relatorio">
    <Button size="compact" variant="ghost" onclick={aoRegerar}>Regerar do plano</Button>
    <Button size="compact" variant="secondary" loading={refinando} onclick={aoRefinar}>Refinar texto (IA)</Button>
  </div>

  <section class="bloco-relatorio"><h3>Resumo direto</h3><textarea aria-label="Resumo direto" rows="2" value={resumo.resumoDireto} oninput={(e) => editar(e.currentTarget.value, 'resumoDireto')}></textarea></section>

  <dl class="kpis">
    <div><dt>Entregas na janela</dt><dd>{dados.entregasJanela}</dd></div>
    <div><dt>Ocupação planejada</dt><dd>{dados.ocupacaoPct}%</dd></div>
    <div><dt>Frentes simultâneas</dt><dd>{dados.frentesSimultaneas}</dd></div>
    <div><dt>Decisões da gestão</dt><dd>{dados.decisoesGestao}</dd></div>
  </dl>

  <section class="bloco-relatorio"><h3>1. Capacidade por pessoa</h3>
    <div class="grafico-capacidade">
      {#each dados.pessoas as pessoa (pessoa.nome)}
        <div class="linha-pessoa"><span>{pessoa.nome}</span><div class="trilho"><progress class:estouro={pessoa.sobrecarregada} value={Math.min(pessoa.horas, pessoa.capacidadeTotal)} max={pessoa.capacidadeTotal || 1} aria-label={`Carga de ${pessoa.nome}`}></progress><b></b></div><code>{fmt(pessoa.horas)}h / {fmt(pessoa.capacidadeTotal)}h ({pessoa.ocupacaoPct}%)</code></div>
      {/each}
    </div>
    <p class="legenda"><i></i> Planejado <i class="reserva"></i> Reserva de suporte <i class="corte"></i> Corte saudável</p>
  </section>

  <section class="bloco-relatorio"><h3>2. O que fecha na janela atual</h3><div class="rolagem"><table><thead><tr><th>Código</th><th>Entrega</th><th>Responsável</th><th>Esforço</th><th>Situação</th></tr></thead><tbody>
    {#each dados.fechaAgora as item, indice (`${item.codigo}-${indice}`)}<tr><td><code>{item.codigo}</code></td><td>{item.entrega}</td><td>{item.responsavel}</td><td>{fmt(item.esforco)}h</td><td>{item.situacao}</td></tr>{/each}
  </tbody></table></div></section>

  <section class="bloco-relatorio"><h3>3. Próximas janelas</h3>{#each dados.proximasOndas as onda, indiceOnda (`${onda.onda}-${indiceOnda}`)}
    {#if onda.itens.length}<h4>{onda.onda} · {onda.janela}</h4><div class="rolagem"><table><thead><tr><th>Demanda</th><th>Responsável</th><th>Esforço</th><th>Motivo</th></tr></thead><tbody>{#each onda.itens as item, indice (`${onda.onda}-${item.codigo}-${indice}`)}<tr><td><code>{item.codigo}</code> · {item.entrega}</td><td>{item.responsavel}</td><td>{fmt(item.esforco)}h</td><td>{item.motivo}</td></tr>{/each}</tbody></table></div>{/if}
  {/each}</section>

  <section class="bloco-relatorio editaveis"><h3>4. Confirmações da gestão</h3><textarea aria-label="Confirmações da gestão, uma por linha" rows="4" value={(resumo.confirmacoesGestao ?? []).join('\n')} oninput={(e) => editarLista(e.currentTarget.value, 'confirmacoesGestao')}></textarea></section>
  <section class="bloco-relatorio editaveis"><h3>5. Regras até o recesso</h3><div class="regras"><label>Proteção<textarea aria-label="Proteção do cronograma, uma regra por linha" rows="4" value={(resumo.regrasOperacao?.protecao ?? []).join('\n')} oninput={(e) => editarLista(e.currentTarget.value, 'protecao')}></textarea></label><label>Suporte<textarea aria-label="Suporte e alinhamento, uma regra por linha" rows="4" value={(resumo.regrasOperacao?.suporteAlinhamento ?? []).join('\n')} oninput={(e) => editarLista(e.currentTarget.value, 'suporteAlinhamento')}></textarea></label></div></section>
</section>

<style>
  @layer routes {
    .relatorio-executivo{display:grid;gap:var(--space-12);max-width:1100px;margin:0 auto;color:var(--color-ink);font:var(--font-size-ui)/1.35 var(--font-ui)}
    .relatorio-cabecalho{display:flex;align-items:center;justify-content:space-between;border-bottom:1px solid var(--color-line);padding-bottom:var(--space-8)}
    h2,h3,h4,p{margin:0} h2{font:600 var(--font-size-lg)/1.2 var(--font-display)} h3{font-size:var(--font-size-label);margin-bottom:var(--space-8)} h4{font-size:var(--font-size-sm);margin:var(--space-8) 0 var(--space-4)}
    .sobretitulo,.janela{display:block;color:var(--color-muted);font-size:var(--font-size-xs)}
    .relatorio-cabecalho strong{font:600 var(--font-size-ui) var(--font-mono);color:var(--color-ok)} .relatorio-cabecalho strong.risco{color:var(--color-warn)}
    .acoes-relatorio{display:flex;justify-content:flex-end;gap:var(--space-8)}
    .bloco-relatorio{border-top:1px solid var(--color-line);padding-top:var(--space-8)}
    textarea{width:100%;resize:vertical;border:1px solid var(--color-line);border-radius:var(--radius-control);padding:var(--space-8);background:var(--color-field);color:var(--color-ink);font:var(--font-size-ui)/1.4 var(--font-ui)}
    .kpis{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));margin:0;border-block:1px solid var(--color-line)} .kpis div{padding:var(--space-8) var(--space-12);border-right:1px solid var(--color-line)} .kpis div:last-child{border:0} dt{color:var(--color-muted);font-size:var(--font-size-xs)} dd{margin:var(--space-4) 0 0;font:600 var(--font-size-lg) var(--font-mono)}
    .grafico-capacidade{display:grid;gap:var(--space-4)} .linha-pessoa{display:grid;grid-template-columns:minmax(100px,150px) minmax(100px,1fr) minmax(165px,auto);align-items:center;gap:var(--space-8)} .trilho{height:10px;background:var(--color-hover);position:relative}.trilho progress{width:100%;height:10px;display:block;appearance:none;border:0;background:transparent}.trilho progress::-webkit-progress-bar{background:transparent}.trilho progress::-webkit-progress-value{background:var(--color-ok)}.trilho progress.estouro::-webkit-progress-value{background:var(--color-danger)}.trilho progress::-moz-progress-bar{background:var(--color-ok)}.trilho progress.estouro::-moz-progress-bar{background:var(--color-danger)} .trilho b{position:absolute;left:70%;top:-2px;height:14px;border-left:1px dashed var(--color-muted)} code{font:var(--font-size-2xs) var(--font-mono)}
    .legenda{display:flex;align-items:center;gap:var(--space-4);font-size:var(--font-size-xs);color:var(--color-muted)} .legenda i{width:8px;height:8px;background:var(--color-ok)} .legenda i.reserva{margin-left:var(--space-8);background:var(--color-hover)} .legenda i.corte{margin-left:var(--space-8);height:10px;width:0;border-left:1px dashed var(--color-muted);background:none}
    .rolagem{overflow-x:auto} table{width:100%;border-collapse:collapse;text-align:left;font-size:var(--font-size-sm)} th,td{padding:var(--space-4) var(--space-8);border-bottom:1px solid var(--color-line)} th{color:var(--color-muted);font-weight:600;white-space:nowrap} .regras{display:grid;grid-template-columns:1fr 1fr;gap:var(--space-12)} .regras label{display:grid;gap:var(--space-4);font-size:var(--font-size-sm);color:var(--color-muted)}
    :global(.relatorio-executivo :focus-visible){outline:2px solid var(--color-accent);outline-offset:2px}
    @media (width <= 760px){.kpis{grid-template-columns:repeat(2,1fr)} .linha-pessoa{grid-template-columns:90px 1fr}.linha-pessoa code{grid-column:2}.regras{grid-template-columns:1fr}.relatorio-cabecalho{align-items:flex-start;gap:var(--space-8)}}
  }
</style>
