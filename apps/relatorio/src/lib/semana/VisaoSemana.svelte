<script lang="ts">
  import { somarDias } from '@supervisao/core';
  import type { Dados, NotasRelatorio } from '#lib/armazenamento.ts';
  import { dataCurta } from '#lib/semana.ts';
  import { abertasDaFoto, baseDaMeta, contasDasCitadas, fotoAteSemana, nomeDoDono } from '#lib/visao.ts';

  let { dados, semana, hoje }: { dados: Dados; semana: string; hoje: string } = $props();

  let busca = $state('');
  let enviando = $state(false);
  let erro = $state('');

  const sexta = $derived(somarDias(semana, 4));
  const foto = $derived(fotoAteSemana(dados, sexta));
  const abertas = $derived(abertasDaFoto(foto));
  const notas = $derived<NotasRelatorio>(dados.relatorios[semana] ?? {});
  const citadas = $derived(notas.citadas ?? []);
  const marcadas = $derived(abertas.filter((card) => citadas.includes(card.codigo)));
  const contas = $derived(contasDasCitadas(marcadas, dados, hoje));
  const base = $derived(baseDaMeta(dados, semana, hoje));
  const filtradas = $derived.by(() =>
  {
    const q = busca.trim().toLowerCase();
    if (!q) return abertas;
    return abertas.filter((card) => `${card.codigo} ${card.titulo ?? ''} ${card.assunto ?? ''}`.toLowerCase().includes(q));
  });

  const horas = (n: number) => n.toLocaleString('pt-BR', { maximumFractionDigits: 1 });

  function gravar(parcial: Partial<NotasRelatorio>)
  {
    dados.relatorios[semana] = { ...dados.relatorios[semana], ...parcial };
  }

  function alternar(codigo: string, marcado: boolean)
  {
    const atual = new Set(dados.relatorios[semana]?.citadas ?? []);
    if (marcado) atual.add(codigo);
    else atual.delete(codigo);
    gravar({ citadas: [...atual] });
  }

  async function propor()
  {
    if (!base.pronta || enviando) return;
    enviando = true;
    erro = '';
    try
    {
      const resposta = await fetch('/api/ia/meta', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          horasPorPessoa: base.horasPorPessoa,
          repetidas: base.repetidas,
          vencidas: base.vencidas,
          horasRepetidas: base.horasRepetidas,
          capacidade: base.capacidade,
        }),
      });
      const corpo = await resposta.json() as { formula?: string; valor?: number; erro?: string };
      if (!resposta.ok || !corpo.formula) throw new Error(corpo.erro || 'A API não respondeu.');
      gravar({ metaProposta: corpo.formula });
    }
    catch (falha)
    {
      erro = falha instanceof Error ? falha.message : 'Não consegui propor a meta.';
    }
    finally
    {
      enviando = false;
    }
  }

  function aprovar()
  {
    const frase = (dados.relatorios[semana]?.metaProposta ?? '').trim();
    if (!frase) return;
    gravar({ metaProposta: frase, metaAprovada: frase, metaValor: base.valor });
  }
</script>

<section class="cartao visao">
  <div class="miolo">
    <div>
      <h2>Visão da semana</h2>
      <p class="apoio">O que você viu, o que trava, o que a diretoria precisa saber. Marque as demandas de que este texto fala.</p>
      <textarea rows="6" value={notas.visao ?? ''} placeholder="Escreva a visão desta semana." oninput={(e) => gravar({ visao: e.currentTarget.value })}></textarea>
      {#if foto}
        <label class="busca">Busca
          <input placeholder="Código ou título" bind:value={busca} />
        </label>
        <ul>
          {#each filtradas as card (card.codigo)}
            <li>
              <label>
                <input type="checkbox" checked={citadas.includes(card.codigo)} onchange={(e) => alternar(card.codigo, e.currentTarget.checked)} />
                <span class="codigo">{card.codigo}</span>
                <span>{card.titulo || card.assunto || 'Sem título'}</span>
                <span class="dono">{nomeDoDono(card, dados.pessoas) || 'sem responsável'}</span>
              </label>
            </li>
          {:else}
            <li class="vazio">{abertas.length ? 'Nenhuma demanda com esse código ou título.' : 'A última foto não tem demanda aberta.'}</li>
          {/each}
        </ul>
        <p class="apoio">Lista da foto de {dataCurta(foto.data)}. {abertas.length} abertas.</p>
      {:else}
        <p class="apoio">Não há foto do painel até {dataCurta(sexta)}. O CSV continua no diário.</p>
      {/if}
    </div>
    <aside>
      <h2>Contas das marcadas</h2>
      {#if !marcadas.length}
        <p>Nenhuma demanda marcada. As contas ficam de fora até você escolher do que este texto fala.</p>
      {:else}
        <p><b>{contas.quantidade}</b> {contas.quantidade === 1 ? 'demanda citada' : 'demandas citadas'}</p>
        <p><b>{horas(contas.horas)} h</b> estimadas{#if contas.capacidade > 0}, capacidade de {horas(contas.capacidade)} h de quem está com elas{/if}.</p>
        <p>{contas.frasePrazo}</p>
        {#if contas.semCadastro}
          <p>Não achei o seu nome no cadastro. {contas.outras} {contas.outras === 1 ? 'está' : 'estão'} com outra pessoa.</p>
        {:else}
          <p><b>{contas.minhas}</b> no seu nome, <b>{contas.outras}</b> com outra pessoa.</p>
        {/if}
      {/if}
    </aside>
  </div>

  <div class="meta">
    <h2>Meta das duas semanas</h2>
    {#if !base.pronta}
      {#each base.faltas as falta (falta)}<p>{falta}</p>{/each}
    {:else}
      <p>{base.repetidas} {base.repetidas === 1 ? 'demanda se repete' : 'demandas se repetem'}. {base.vencidas} {base.vencidas === 1 ? 'tem' : 'têm'} data anterior a hoje.</p>
      <button type="button" disabled={enviando} onclick={propor}>{enviando ? 'Propondo...' : 'Propor meta'}</button>
      {#if erro}<p class="erro">{erro}</p>{/if}
      {#if notas.metaProposta}
        <label class="formula">Fórmula
          <textarea rows="3" value={notas.metaProposta} oninput={(e) => gravar({ metaProposta: e.currentTarget.value })}></textarea>
        </label>
        {#if base.valor !== undefined}
          <p>Com as duas fotos, essa conta dá {base.valor.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}.</p>
        {:else}
          <p>A capacidade dessas pessoas não está cadastrada, então a frase fica sem número.</p>
        {/if}
        <button type="button" class="principal" onclick={aprovar}>Aprovar meta</button>
      {/if}
      {#if notas.metaAprovada}
        <p>No PDF: {notas.metaAprovada}{#if typeof notas.metaValor === 'number'} ({notas.metaValor.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}){/if}</p>
      {/if}
    {/if}
  </div>
</section>

<style>
  .miolo
  {
    display: grid;
    grid-template-columns: minmax(0, 1.5fr) minmax(220px, 0.7fr);
    gap: 20px;
  }
  h2 { margin: 0 0 8px; }
  textarea, input { width: 100%; }
  .busca { display: block; margin: 12px 0 8px; font-size: var(--font-size-label); }
  ul
  {
    list-style: none;
    margin: 0;
    padding: 0;
    max-height: 280px;
    overflow: auto;
    border: 1px solid var(--borda);
    border-radius: var(--raio-pequeno);
  }
  li { border-bottom: 1px solid var(--borda); }
  li:last-child { border-bottom: 0; }
  li label
  {
    display: grid;
    grid-template-columns: auto auto minmax(0, 1fr) auto;
    gap: 8px;
    align-items: center;
    padding: 6px 8px;
  }
  li input { width: auto; }
  .codigo { font-family: var(--font-mono); font-size: var(--font-size-label); }
  .dono { color: var(--t-2, var(--suave)); font-size: var(--font-size-ui); }
  .vazio { padding: 10px; }
  aside
  {
    background: var(--superficie-2, transparent);
    border: 1px solid var(--borda);
    border-radius: var(--raio-pequeno);
    padding: 12px;
  }
  aside p, .meta p { margin: 8px 0; }
  .meta { margin-top: 18px; }
  .formula { display: block; margin: 10px 0; }
  .erro { color: var(--erro); }
  button { margin-right: 8px; }
  @media (width <= 800px)
  {
    .miolo { grid-template-columns: 1fr; }
  }
</style>
