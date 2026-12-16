<script lang="ts">
  import { agoraLocal, estaConcluido, type CardSnapshot, type Pessoa } from '@supervisao/core';
  import type { Dados, GovernancaSemana, SlotDiario } from '#lib/armazenamento.ts';
  import { somenteLeitura } from '#lib/nuvem.svelte.ts';
  import AjudaFormula from '#lib/semana/AjudaFormula.svelte';
  import {
    MATRIZ,
    atrasado,
    celula,
    chanceDeFecharTravados,
    colunaDia,
    diasDaMatriz,
    diasSemFazer,
    feito,
    redistribuirExcedente,
    resumoMatriz,
    slotsAtivos,
    type Movimento,
  } from '#lib/semana/matrizSemana.ts';
  import { Button, Icon, IconButton, Input, Select } from '#lib/ui/index.ts';

  let {
    dados,
    semana,
    projeto,
    cards,
    pessoas,
    hoje,
    garantirGov,
    publicarGov,
    gravarAgora,
  }: {
    dados: Dados;
    semana: string;
    projeto: string;
    cards: CardSnapshot[];
    pessoas: Pessoa[];
    hoje: string;
    garantirGov: () => GovernancaSemana;
    publicarGov: () => void;
    gravarAgora: () => void;
  } = $props();

  const NOMES_DIA = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
  let fimDeSemana = $state(false);
  let editando = $state('');
  let adicionando = $state('');
  let novoCodigo = $state('');
  let novoTravado = $state(false);
  let novoHoras = $state('');
  let novoJanela = $state('');
  let movimentos = $state<Movimento[]>([]);

  const leitura = $derived(somenteLeitura());
  const gov = $derived<GovernancaSemana>(dados.governancaSemanal?.[semana] ?? {});
  const dias = $derived(diasDaMatriz(semana, fimDeSemana));
  const slots = $derived(slotsAtivos(gov.slotsDia).filter((s) => dias.includes(s.dia)));
  const daEquipe = $derived(pessoas.filter((p) => !p.pastas?.length || p.pastas.some((pasta) => pasta.toUpperCase() === projeto.toUpperCase())));
  const celulas = $derived(daEquipe.flatMap((p) => dias.map((d) => celula(p, d, slots))));
  const colunas = $derived(dias.map((d) => colunaDia(d, celulas)));
  const resumo = $derived(resumoMatriz(slots, hoje));
  const chance = $derived(chanceDeFecharTravados(slots, dias, hoje));
  const cardPorCodigo = $derived(new Map(cards.map((c) => [c.codigo, c])));
  const abertos = $derived(cards.filter((c) => !estaConcluido(c)));
  const previa = $derived(leitura ? [] : redistribuirExcedente(slots, daEquipe, dias, hoje, prazoDe));

  function prazoDe(codigo: string): string | undefined
  {
    const card = cardPorCodigo.get(codigo);
    return (gov.prazoAssumido?.[codigo] || card?.vencimento || card?.previsao || '').slice(0, 10) || undefined;
  }

  const horas = (h: number) => `${h.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} h`;
  const pct = (x: number) => `${Math.round(x * 100)}%`;
  const rotuloDia = (d: string) => `${NOMES_DIA[new Date(`${d}T12:00:00`).getDay()]} ${d.slice(8, 10)}/${d.slice(5, 7)}`;
  const curto = (d: string) => NOMES_DIA[new Date(`${d}T12:00:00`).getDay()]!.toLowerCase();

  function gravarSlots(mudar: (atual: Record<string, SlotDiario>) => Record<string, SlotDiario>)
  {
    const g = garantirGov();
    g.slotsDia = mudar({ ...g.slotsDia });
    publicarGov();
    gravarAgora();
  }

  function alterar(id: string, campos: Partial<SlotDiario>)
  {
    gravarSlots((atual) =>
    {
      const slot = atual[id];
      if (slot) atual[id] = { ...slot, ...campos, atualizadoEm: agoraLocal() };
      return atual;
    });
  }

  function mover(slot: SlotDiario, para: string)
  {
    if (para === slot.dia) return;
    const deixouPassar = slot.dia < hoje && !feito(slot);
    alterar(slot.id, {
      dia: para,
      diaOriginal: slot.diaOriginal ?? (deixouPassar ? slot.dia : undefined),
      estadoDia: deixouPassar ? 'prorrogada' : slot.estadoDia,
    });
  }

  function alternarFeito(slot: SlotDiario)
  {
    alterar(slot.id, feito(slot)
      ? { estadoDia: slot.diaOriginal ? 'prorrogada' : 'acao_do_dia', feitoEm: undefined }
      : { estadoDia: 'feita', feitoEm: agoraLocal() });
  }

  function horasDe(valor: string): number | undefined
  {
    const n = Number(String(valor).replace(',', '.'));
    return n > 0 ? n : undefined;
  }

  function abrirAdicao(pessoa: string, dia: string)
  {
    adicionando = `${pessoa}|${dia}`;
    editando = '';
    novoCodigo = opcoesDe(pessoa)[1]?.id ?? '';
    novoTravado = false;
    novoHoras = '';
    novoJanela = '';
  }

  function opcoesDe(pessoa: string): { id: string; label: string }[]
  {
    const dela = (c: CardSnapshot) => c.responsavelEtapaAtual === pessoa || c.responsaveis?.includes(pessoa);
    const ordenados = [...abertos].sort((a, b) => Number(dela(b)) - Number(dela(a)) || a.codigo.localeCompare(b.codigo, 'pt-BR'));
    return [
      { id: '', label: 'Escolha o card' },
      ...ordenados.map((c) => ({ id: c.codigo, label: `${c.codigo} · ${(c.titulo || c.assunto || 'Sem título').slice(0, 48)}` })),
    ];
  }

  function adicionar(evento: SubmitEvent, pessoa: string, dia: string)
  {
    evento.preventDefault();
    const card = cardPorCodigo.get(novoCodigo);
    if (!card) return;
    const repetido = slots.some((s) => s.pessoa === pessoa && s.dia === dia && s.codigo === card.codigo);
    if (repetido) return;
    const id = `sd-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    gravarSlots((atual) => ({
      ...atual,
      [id]: {
        id,
        codigo: card.codigo,
        titulo: card.titulo || card.assunto,
        pessoa,
        dia,
        origem: novoTravado ? 'gestao' : 'autoincluido',
        estadoDia: 'acao_do_dia',
        janelaHorario: novoJanela.trim() || undefined,
        esforcoDiaH: horasDe(novoHoras),
        atualizadoEm: agoraLocal(),
      },
    }));
    adicionando = '';
  }

  function remover(slot: SlotDiario)
  {
    alterar(slot.id, { estadoDia: 'cancelada' });
    editando = '';
  }

  function redistribuir()
  {
    const feitos = previa;
    if (!feitos.length) return;
    gravarSlots((atual) =>
    {
      for (const m of feitos)
      {
        const slot = atual[m.id];
        if (slot) atual[m.id] = { ...slot, dia: m.para, atualizadoEm: agoraLocal() };
      }
      return atual;
    });
    movimentos = feitos;
  }

  const nomePessoa = (id: string) => daEquipe.find((p) => p.id === id)?.nome ?? id;
</script>

<section class="matriz" aria-label="Matriz da semana, pessoa por dia">
  <div class="faixa">
    <p><span>Planejado</span><strong>{resumo.planejado}</strong></p>
    <p>
      <span>Feito</span><strong>{pct(resumo.feitoPct)}</strong>
      <AjudaFormula rotulo="Como o feito é calculado" conta="feitos / planejado" termos={[
        { nome: 'feitos', valor: String(resumo.feitos), definicao: 'itens marcados como feitos na matriz' },
        { nome: 'planejado', valor: String(resumo.planejado), definicao: 'itens postos em algum dia da semana, sem os removidos' },
      ]} />
    </p>
    <p>
      <span>Sem fazer</span><strong>{resumo.semFazer}</strong>
      <AjudaFormula rotulo="Como os itens sem fazer são contados" conta="itens de dia já passado, não feitos" termos={[
        { nome: 'dias sem fazer', valor: 'pela data', definicao: 'dias úteis desde o dia em que o item foi posto até ontem; calculado a cada abertura, nunca gravado' },
      ]} />
    </p>
    <p>
      <span>Gestão · Autoincluído</span><strong>{resumo.gestao} · {resumo.autoincluido}</strong>
      <AjudaFormula rotulo="Como gestão e autoincluído são contados" conta="travados pela gestão e itens incluídos pela própria pessoa, total da equipe" termos={[
        { nome: 'gestão', valor: String(resumo.gestao), definicao: 'itens com cadeado; só saem do dia depois de destravados' },
        { nome: 'autoincluído', valor: String(resumo.autoincluido), definicao: 'demais itens; o total é da equipe, sem separar por pessoa' },
      ]} />
    </p>
    <p class="chance">
      <span>Chance de fechar os {chance.travadosAbertos} travados até o fim da semana</span>
      <strong>{chance.travadosAbertos ? pct(chance.chanceTravados) : 'sem travados abertos'}</strong>
      <AjudaFormula rotulo="Como a chance é calculada" conta={`${MATRIZ.simulacoes.toLocaleString('pt-BR')} simulações com semente fixa: soma dos fechamentos dos ${chance.diasRestantes} dias úteis restantes >= travados abertos`} termos={[
        { nome: 'ritmo', valor: chance.estimativa ? `${MATRIZ.ritmoEstimado[0]} a ${MATRIZ.ritmoEstimado[1]} por dia (estimativa)` : chance.ritmo.join(', '), definicao: chance.estimativa ? 'faixa suposta até a semana ter 2 dias com fechamento registrado' : 'fechamentos por dia útil já registrados nesta semana, sorteados com reposição' },
        { nome: 'todos', valor: pct(chance.chanceTodos), definicao: `chance de fechar os ${chance.abertos} itens abertos` },
        { nome: 'P50 · P85', valor: `${chance.p50} · ${chance.p85}`, definicao: 'itens fechados em metade dos cenários e em 85% deles' },
      ]} />
      {#if chance.estimativa}<em>estimativa</em>{/if}
    </p>
  </div>

  <div class="comandos">
    <label class="fds"><input type="checkbox" bind:checked={fimDeSemana} /> Sábado e domingo</label>
    {#if resumo.autoincluidoAcimaDaMetade}<span class="sinal">Autoincluídos acima da metade do planejado</span>{/if}
    {#if !leitura}
      <Button variant="primary" size="compact" disabled={!previa.length} onclick={redistribuir}>Redistribuir excedente</Button>
    {/if}
  </div>

  {#if movimentos.length}
    <ul class="movimentos" aria-label="Itens movidos">
      {#each movimentos as m (m.id)}
        <li><strong>{m.codigo}</strong> {nomePessoa(m.pessoa)}: {curto(m.de)} para {curto(m.para)}. {m.motivo}</li>
      {/each}
    </ul>
  {/if}

  {#if !daEquipe.length}
    <p class="vazio">Cadastre a equipe do projeto {projeto} para montar a matriz.</p>
  {:else}
    <div class="rolagem">
      <table>
        <thead>
          <tr>
            <th scope="col" class="pessoa">
              Pessoa
              <AjudaFormula rotulo="Como a carga do dia é calculada" conta="útil = planejável do dia x (1 - perda); perda = 12% por card acima de 2, até 60%" termos={[
                { nome: 'planejável do dia', valor: '70% da capacidade / 5', definicao: 'os outros 30% ficam para suporte e imprevistos' },
                { nome: 'perda de troca', valor: 'estimativa', definicao: 'heurística inspirada em Weinberg e Parnin, não medida no time' },
              ]} />
            </th>
            {#each colunas as coluna (coluna.dia)}
              <th scope="col" class:hoje={coluna.dia === hoje} class:estouro={coluna.estouro}>
                <span class="dia">{rotuloDia(coluna.dia)}</span>
                <span class="meta">{coluna.cards} {coluna.cards === 1 ? 'card' : 'cards'} · {horas(coluna.utilH)} úteis · perda {pct(coluna.perda)}</span>
              </th>
            {/each}
          </tr>
        </thead>
        <tbody>
          {#each daEquipe as pessoa (pessoa.id)}
            <tr>
              <th scope="row" class="pessoa">
                <span>{pessoa.nome}</span>
                <span class="meta">{horas((pessoa.capacidadeHorasSemana || 40) * MATRIZ.fatorPlanejavel / 5)} planejáveis por dia</span>
              </th>
              {#each dias as dia (dia)}
                {@const c = celulas.find((x) => x.pessoa === pessoa.id && x.dia === dia)!}
                <td class:hoje={dia === hoje} class:estouro={c.estouro}>
                  {#if c.estouro}<span class="alerta">{c.slots.length} cards · {horas(c.porCardH)} por card</span>{/if}
                  <ul>
                    {#each c.slots as slot (slot.id)}
                      {@const sem = diasSemFazer(slot, hoje)}
                      <li class:feita={feito(slot)} class:atrasado={atrasado(slot, hoje)} class:acao={dia === hoje && !feito(slot)}>
                        <div class="linha">
                          {#if !leitura}
                            <IconButton variant="ghost" size="compact" label={feito(slot) ? `Reabrir ${slot.codigo}` : `Concluir ${slot.codigo}`} onclick={() => alternarFeito(slot)}>
                              {#snippet icon()}<Icon name={feito(slot) ? 'undo' : 'check'} />{/snippet}
                            </IconButton>
                          {/if}
                          <button type="button" class="item" aria-expanded={editando === slot.id} disabled={leitura} onclick={() => { editando = editando === slot.id ? '' : slot.id; adicionando = ''; }}>
                            <strong>{slot.codigo}</strong>
                            <span class="titulo">{slot.titulo || cardPorCodigo.get(slot.codigo)?.titulo || ''}</span>
                          </button>
                          {#if slot.origem === 'gestao'}<span class="cadeado" role="img" aria-label="Travado pela gestão" title="Travado pela gestão"><Icon name="lock" /></span>{/if}
                          {#if slot.esforcoDiaH}<span class="horas">{horas(slot.esforcoDiaH)}</span>{/if}
                        </div>
                        {#if slot.janelaHorario || sem}
                          <span class="meta">
                            {slot.janelaHorario ?? ''}{slot.janelaHorario && sem ? ' · ' : ''}{#if sem}{atrasado(slot, hoje) ? `${sem}d sem fazer` : `adiado de ${curto(slot.diaOriginal ?? slot.dia)}`}{/if}
                          </span>
                        {/if}
                        {#if editando === slot.id}
                          <div class="editor">
                            <Select compact label="Dia" value={slot.dia} disabled={slot.origem === 'gestao'} options={dias.map((d) => ({ id: d, label: rotuloDia(d) }))} aomudar={(d) => mover(slot, d)} />
                            <Input label="Horas no dia" type="number" min="0" step="0.5" value={slot.esforcoDiaH ? String(slot.esforcoDiaH) : ''} aodigitar={(v: string) => alterar(slot.id, { esforcoDiaH: horasDe(v) })} />
                            <Input label="Janela" value={slot.janelaHorario ?? ''} placeholder="até 14:30" aodigitar={(v: string) => alterar(slot.id, { janelaHorario: v.trim() || undefined })} />
                            <label class="trava"><input type="checkbox" checked={slot.origem === 'gestao'} onchange={(e) => alterar(slot.id, { origem: e.currentTarget.checked ? 'gestao' : 'autoincluido' })} /> Travado pela gestão</label>
                            <div class="linha">
                              <IconButton variant="ghost" size="compact" label={`Tirar ${slot.codigo} do dia`} disabled={slot.origem === 'gestao'} onclick={() => remover(slot)}>
                                {#snippet icon()}<Icon name="trash" />{/snippet}
                              </IconButton>
                              <IconButton variant="ghost" size="compact" label="Fechar edição" onclick={() => (editando = '')}>
                                {#snippet icon()}<Icon name="close" />{/snippet}
                              </IconButton>
                            </div>
                          </div>
                        {/if}
                      </li>
                    {/each}
                  </ul>
                  {#if !leitura}
                    {#if adicionando === `${pessoa.id}|${dia}`}
                      <form class="editor" onsubmit={(e) => adicionar(e, pessoa.id, dia)}>
                        <Select compact label="Card" bind:value={novoCodigo} options={opcoesDe(pessoa.id)} />
                        <Input label="Horas no dia" type="number" min="0" step="0.5" bind:value={novoHoras} placeholder="1,5" />
                        <Input label="Janela" bind:value={novoJanela} placeholder="até 14:30" />
                        <label class="trava"><input type="checkbox" bind:checked={novoTravado} /> Travado pela gestão</label>
                        <div class="linha">
                          <Button type="submit" variant="secondary" size="compact" disabled={!novoCodigo}>Pôr no dia</Button>
                          <IconButton variant="ghost" size="compact" label="Cancelar" onclick={() => (adicionando = '')}>
                            {#snippet icon()}<Icon name="close" />{/snippet}
                          </IconButton>
                        </div>
                      </form>
                    {:else}
                      <IconButton variant="ghost" size="compact" label={`Pôr card para ${pessoa.nome} em ${rotuloDia(dia)}`} onclick={() => abrirAdicao(pessoa.id, dia)}>
                        {#snippet icon()}<Icon name="plus" />{/snippet}
                      </IconButton>
                    {/if}
                  {/if}
                </td>
              {/each}
            </tr>
          {/each}
        </tbody>
      </table>
    </div>
  {/if}
</section>

<style>
  .matriz
  {
    display: grid;
    gap: var(--space-12);
    min-width: 0;
  }
  p, span, li, th, td, label, em
  {
    margin: 0;
    color: var(--color-ink);
    font-family: var(--font-ui);
    font-size: var(--font-size-ui);
  }
  .faixa
  {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-8) var(--space-24);
    padding: var(--space-12) 0;
    border-bottom: 1px solid var(--color-line);
  }
  .faixa p
  {
    display: flex;
    align-items: baseline;
    gap: var(--space-8);
  }
  .faixa span, .meta, .vazio, em
  {
    color: var(--color-muted);
    font-size: var(--font-size-sm);
  }
  .faixa strong
  {
    font-family: var(--font-display);
    font-size: var(--font-size-lg);
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }
  .comandos
  {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-12);
  }
  .comandos :global(button) { margin-left: auto; }
  .fds, .trava
  {
    display: inline-flex;
    align-items: center;
    gap: var(--space-8);
    min-height: var(--size-control);
  }
  .sinal { color: var(--color-warn); font-size: var(--font-size-sm); }
  .movimentos
  {
    display: grid;
    gap: var(--space-4);
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .movimentos li { font-size: var(--font-size-sm); }
  .rolagem
  {
    overflow-x: auto;
    border: 1px solid var(--color-line);
    border-radius: var(--radius-panel);
  }
  table
  {
    width: 100%;
    min-width: 960px;
    border-collapse: collapse;
    table-layout: fixed;
  }
  th, td
  {
    padding: var(--space-8);
    border-bottom: 1px solid var(--color-line);
    border-left: 1px solid var(--color-line);
    text-align: left;
    vertical-align: top;
  }
  thead th
  {
    display: table-cell;
    font-weight: 600;
  }
  thead th .dia, thead th .meta, th.pessoa span { display: block; }
  .meta { font-variant-numeric: tabular-nums; }
  .pessoa
  {
    position: sticky;
    left: 0;
    width: 168px;
    border-left: 0;
    background: var(--color-surface);
  }
  .hoje { background: color-mix(in oklch, var(--color-accent) 6%, transparent); }
  td.estouro, th.estouro { border-top: 2px solid var(--color-warn); }
  .alerta
  {
    display: block;
    margin-bottom: var(--space-4);
    color: var(--color-warn);
    font-size: var(--font-size-sm);
    font-variant-numeric: tabular-nums;
  }
  td ul
  {
    display: grid;
    gap: var(--space-4);
    margin: 0 0 var(--space-4);
    padding: 0;
    list-style: none;
  }
  td li
  {
    display: grid;
    gap: var(--space-4);
    padding: var(--space-4) var(--space-4) var(--space-4) var(--space-8);
    border-left: 2px solid transparent;
    border-radius: 0 var(--radius-control) var(--radius-control) 0;
  }
  td li.acao { border-left-color: var(--color-accent); }
  td li.atrasado { border-left-color: var(--color-warn); }
  td li.feita { opacity: 0.55; }
  td li.feita .item { text-decoration: line-through; }
  .linha
  {
    display: flex;
    align-items: center;
    gap: var(--space-4);
    min-width: 0;
  }
  .item
  {
    display: grid;
    flex: 1;
    min-width: 0;
    padding: 0;
    border: 0;
    background: none;
    color: var(--color-ink);
    font: inherit;
    text-align: left;
    cursor: pointer;
  }
  .item:disabled { cursor: default; }
  .item strong
  {
    font-family: var(--font-mono);
    font-size: var(--font-size-sm);
    font-weight: 500;
  }
  .titulo
  {
    overflow: hidden;
    font-size: var(--font-size-sm);
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .cadeado
  {
    display: inline-flex;
    color: var(--color-muted);
  }
  .cadeado :global(svg) { width: 12px; height: 12px; }
  .horas
  {
    color: var(--color-muted);
    font-size: var(--font-size-sm);
    font-variant-numeric: tabular-nums;
    text-align: right;
    white-space: nowrap;
  }
  .editor
  {
    display: grid;
    gap: var(--space-8);
    padding: var(--space-8) 0 var(--space-4);
    border-top: 1px solid var(--color-line);
  }
  em { font-style: normal; }
</style>
