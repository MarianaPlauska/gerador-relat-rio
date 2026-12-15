<script lang="ts">
  import type { DossieVivo, ResumoExecutivoDossie } from './typesDossie.ts';
  import { montarDadosResumoExecutivo } from './resumoExecutivo.ts';
  import { Button, Icon, IconButton } from '#lib/ui/index.ts';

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
  const editarLista = (texto: string, campo: 'protecao' | 'suporteAlinhamento') =>
  {
    const linhas = texto.split('\n').map((linha) => linha.trim()).filter(Boolean);
    aoAlterar({
      ...resumo,
      regrasOperacao: {
        protecao: resumo.regrasOperacao?.protecao ?? [],
        suporteAlinhamento: resumo.regrasOperacao?.suporteAlinhamento ?? [],
        [campo]: linhas,
      },
      atualizadoManualmente: true,
    });
  };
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

<section class="relatorio-executivo" aria-label="Prévia editável do resumo executivo">
  <header class="relatorio-cabecalho">
    <div><h2>Resumo para a diretoria</h2><span class="janela">{dados.janela}</span></div>
    <div class="acoes-relatorio">
      <strong class:risco={dados.chancePct < 70}>{dados.chancePct}%</strong>
      <Button size="compact" variant="ghost" onclick={aoRegerar}>Regerar</Button>
      <Button size="compact" variant="secondary" loading={refinando} onclick={aoRefinar}>Refinar texto</Button>
    </div>
  </header>

  <details class="bloco-relatorio" open><summary>Resumo direto</summary><textarea aria-label="Resumo direto" rows="2" value={resumo.resumoDireto} oninput={(e) => editar(e.currentTarget.value, 'resumoDireto')}></textarea></details>

  <dl class="kpis">
    <div><dt>Entregas na janela</dt><dd>{dados.entregasJanela}</dd></div>
    <div><dt>Ocupação planejada</dt><dd>{dados.ocupacaoPct}%</dd></div>
    <div><dt>Frentes simultâneas</dt><dd>{dados.frentesSimultaneas}</dd></div>
    <div><dt>Decisões da gestão</dt><dd>{dados.decisoesGestao}</dd></div>
  </dl>

  <details class="bloco-relatorio" open><summary>1. Capacidade por pessoa</summary>
    <div class="grafico-capacidade">
      {#each dados.pessoas as pessoa (pessoa.nome)}
        <div class="linha-pessoa"><span>{pessoa.nome}</span><div class="trilho"><progress class:estouro={pessoa.sobrecarregada} value={Math.min(pessoa.horas, pessoa.capacidadeTotal)} max={pessoa.capacidadeTotal || 1} aria-label={`Carga de ${pessoa.nome}`}></progress><b></b></div><code>{fmt(pessoa.horas)}h / {fmt(pessoa.capacidadeTotal)}h ({pessoa.ocupacaoPct}%)</code></div>
      {/each}
    </div>
    <p class="legenda"><i></i> Planejado <i class="reserva"></i> Reserva de suporte <i class="corte"></i> Corte saudável</p>
  </details>

  <details class="bloco-relatorio" open><summary>2. O que fecha na janela atual</summary><div class="rolagem"><table><thead><tr><th>Código</th><th>Entrega</th><th>Responsável</th><th>Esforço</th><th>Situação</th></tr></thead><tbody>
    {#each dados.fechaAgora as item, indice (`${item.codigo}-${indice}`)}<tr><td><code>{item.codigo}</code></td><td>{item.entrega}</td><td>{item.responsavel}</td><td>{fmt(item.esforco)}h</td><td>{item.situacao}</td></tr>{/each}
  </tbody></table></div></details>

  <details class="bloco-relatorio" open><summary>3. Próximas janelas</summary>{#each dados.proximasOndas as onda, indiceOnda (`${onda.onda}-${indiceOnda}`)}
    {#if onda.itens.length}<h4>{onda.onda} · {onda.janela}</h4><div class="rolagem"><table><thead><tr><th>Demanda</th><th>Responsável</th><th>Esforço</th><th>Motivo</th></tr></thead><tbody>{#each onda.itens as item, indice (`${onda.onda}-${item.codigo}-${indice}`)}<tr><td><code>{item.codigo}</code> · {item.entrega}</td><td>{item.responsavel}</td><td>{fmt(item.esforco)}h</td><td>{item.motivo}</td></tr>{/each}</tbody></table></div>    {/if}
  {/each}</details>

  <details class="bloco-relatorio editaveis" open><summary>4. Confirmações pendentes da gestão</summary>
    <label class="ocultar-pdf"><input type="checkbox" checked={Boolean(resumo.ocultarConfirmacoesPdf)} onchange={(e) => aoAlterar({ ...resumo, ocultarConfirmacoesPdf: e.currentTarget.checked, atualizadoManualmente: true })} /> Ocultar seção no PDF</label>
    <ul class="confirmacoes">
      {#each confirmacoes as item, indice (`${indice}-${item}`)}
        <li>
          <textarea aria-label={`Confirmação ${indice + 1}`} rows="1" value={item} onchange={(e) => salvarConfirmacoes(confirmacoes.map((atual, i) => i === indice ? e.currentTarget.value : atual))}></textarea>
          <IconButton label={`Remover confirmação ${indice + 1}`} size="compact" variant="ghost" onclick={() => salvarConfirmacoes(confirmacoes.filter((_, i) => i !== indice))}>{#snippet icon()}<Icon name="close" />{/snippet}</IconButton>
        </li>
      {/each}
      <li><textarea aria-label="Nova confirmação" rows="1" placeholder="Adicionar confirmação" onchange={adicionarConfirmacao}></textarea></li>
    </ul>
  </details>
  <details class="bloco-relatorio editaveis" open><summary>5. Regras até o recesso</summary><div class="regras"><label>Proteção<textarea aria-label="Proteção do cronograma, uma regra por linha" rows="4" value={(resumo.regrasOperacao?.protecao ?? []).join('\n')} oninput={(e) => editarLista(e.currentTarget.value, 'protecao')}></textarea></label><label>Suporte<textarea aria-label="Suporte e alinhamento, uma regra por linha" rows="4" value={(resumo.regrasOperacao?.suporteAlinhamento ?? []).join('\n')} oninput={(e) => editarLista(e.currentTarget.value, 'suporteAlinhamento')}></textarea></label></div></details>
</section>

<style>
  @layer routes {
    .relatorio-executivo{display:grid;gap:var(--space-12);max-width:1100px;margin:0 auto;color:var(--color-ink);font:var(--font-size-ui)/1.35 var(--font-ui)}
    .relatorio-cabecalho{display:flex;align-items:center;justify-content:space-between;gap:var(--space-12);flex-wrap:wrap}
    h2,h4,p{margin:0} h2{font:600 var(--font-size-md)/1.2 var(--font-display)} h4{font-size:var(--font-size-sm);margin:var(--space-8) 0 var(--space-4)}
    .janela{display:block;color:var(--color-muted);font-size:var(--font-size-xs)}
    .relatorio-cabecalho strong{font:600 var(--font-size-ui) var(--font-mono);color:var(--color-ok)} .relatorio-cabecalho strong.risco{color:var(--color-warn)}
    .acoes-relatorio{display:flex;align-items:center;gap:var(--space-8)}
    .bloco-relatorio{padding-top:var(--space-4)}
    .bloco-relatorio summary{cursor:pointer;font-size:var(--font-size-label);font-weight:600;margin-bottom:var(--space-8)}
    textarea{width:100%;resize:vertical;border:1px solid var(--color-line);border-radius:var(--radius-control);padding:var(--space-8);background:var(--color-field);color:var(--color-ink);font:var(--font-size-ui)/1.4 var(--font-ui)}
    .ocultar-pdf{display:inline-flex;align-items:center;gap:var(--space-8);margin-bottom:var(--space-8);font-size:var(--font-size-sm);color:var(--color-muted);cursor:pointer}
    .confirmacoes{display:grid;gap:var(--space-4);margin:0;padding:0;list-style:none} .confirmacoes li{display:grid;grid-template-columns:minmax(0,1fr) var(--size-control);align-items:start;gap:var(--space-4)} .confirmacoes textarea{field-sizing:content;resize:none}
    .kpis{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));margin:0;border-block:1px solid var(--color-line)} .kpis div{padding:var(--space-8) var(--space-12);border-right:1px solid var(--color-line)} .kpis div:last-child{border:0} dt{color:var(--color-muted);font-size:var(--font-size-xs)} dd{margin:var(--space-4) 0 0;font:600 var(--font-size-lg) var(--font-mono)}
    .grafico-capacidade{display:grid;gap:var(--space-4)} .linha-pessoa{display:grid;grid-template-columns:minmax(100px,150px) minmax(100px,1fr) minmax(165px,auto);align-items:center;gap:var(--space-8)} .trilho{height:10px;background:var(--color-hover);position:relative}.trilho progress{width:100%;height:10px;display:block;appearance:none;border:0;background:transparent}.trilho progress::-webkit-progress-bar{background:transparent}.trilho progress::-webkit-progress-value{background:var(--color-ok)}.trilho progress.estouro::-webkit-progress-value{background:var(--color-danger)}.trilho progress::-moz-progress-bar{background:var(--color-ok)}.trilho progress.estouro::-moz-progress-bar{background:var(--color-danger)} .trilho b{position:absolute;left:70%;top:-2px;height:14px;border-left:1px dashed var(--color-muted)} code{font:var(--font-size-2xs) var(--font-mono)}
    .legenda{display:flex;align-items:center;gap:var(--space-4);font-size:var(--font-size-xs);color:var(--color-muted)} .legenda i{width:8px;height:8px;background:var(--color-ok)} .legenda i.reserva{margin-left:var(--space-8);background:var(--color-hover)} .legenda i.corte{margin-left:var(--space-8);height:10px;width:0;border-left:1px dashed var(--color-muted);background:none}
    .rolagem{overflow-x:auto} table{width:100%;border-collapse:collapse;text-align:left;font-size:var(--font-size-sm)} th,td{padding:var(--space-4) var(--space-8);border-bottom:1px solid var(--color-line)} th{color:var(--color-muted);font-weight:600;white-space:nowrap} .regras{display:grid;grid-template-columns:1fr 1fr;gap:var(--space-12)} .regras label{display:grid;gap:var(--space-4);font-size:var(--font-size-sm);color:var(--color-muted)}
    :global(.relatorio-executivo :focus-visible){outline:2px solid var(--color-accent);outline-offset:2px}
    @media (width <= 760px){.kpis{grid-template-columns:repeat(2,1fr)} .linha-pessoa{grid-template-columns:90px 1fr}.linha-pessoa code{grid-column:2}.regras{grid-template-columns:1fr}.relatorio-cabecalho{align-items:flex-start;gap:var(--space-8)}}
  }
</style>
