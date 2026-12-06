<script lang="ts">
  import { estaConcluido, somarDias, type CardSnapshot } from '@supervisao/core';
  import type { Dados, GovernancaSemana } from '#lib/armazenamento.ts';
  import { linhaDoExtrato } from '#lib/governanca.ts';
  import { dataCurta } from '#lib/semana.ts';
  import Badge from '#lib/ui/Badge.svelte';
  import { horasDaDemanda } from '#lib/visao.ts';
  import
  {
    NOMES_CATEGORIA, RECOMENDACAO_FATIAR, bufferPeloHistorico, calibracao, capacidadeComBuffer, categoriaDoTipo, rightSizing, sugerirPrazoSLE, wipPorPessoa,
    type ConfigFluxo, type MapaSle,
  } from './motorFluxo.ts';

  let { dados, semana, cards, sle, config, hoje, garantirGov, gravarAgora }: {
    dados: Dados;
    semana: string;
    cards: CardSnapshot[];
    sle: MapaSle;
    config: ConfigFluxo;
    hoje: string;
    garantirGov: () => GovernancaSemana;
    gravarAgora: () => void;
  } = $props();

  const gov = $derived<GovernancaSemana>(dados.governancaSemanal?.[semana] ?? {});
  const pessoas = $derived(dados.pessoas.filter((p) => !p.removidaDaOrganizacao));
  const abertas = $derived(cards.filter((c) => !estaConcluido(c)));
  const capacidades = $derived(pessoas.map((p) => capacidadeComBuffer(p, abertas, config)));
  const wips = $derived(new Map(wipPorPessoa(cards, pessoas, config.wipMax).map((w) => [w.pessoaId, w])));
  const calibrar = $derived(calibracao(dados.governancaSemanal, somarDias(semana, -7), config));
  const dono = (c: CardSnapshot) => c.responsavelEtapaAtual ?? c.responsaveis[0];
  const nome = (id?: string) => dados.pessoas.find((p) => p.id === id)?.nome ?? id ?? 'Sem responsável';
  const prazoCsv = (c: CardSnapshot) => c.vencimento ?? c.previsao;
  // o compromisso começa na segunda do plano, ou na abertura se o card entrou depois
  const prazoSle = (c: CardSnapshot) => sugerirPrazoSLE(c.sistema, c.abertura && c.abertura > semana ? c.abertura : semana, sle);
  const linhas = $derived([...abertas]
    .sort((a, b) => nome(dono(a)).localeCompare(nome(dono(b))) || (prazoCsv(a) ?? '9999').localeCompare(prazoCsv(b) ?? '9999'))
    .map((card) => ({ card, sle: prazoSle(card), tamanho: rightSizing(card, sle, config) })));
  const horas = (n: number) => n.toLocaleString('pt-BR', { maximumFractionDigits: 1 });
  const pct = (n: number, total: number) => `${Math.min(100, total ? (n / total) * 100 : 0)}%`;

  function definirPrazo(codigo: string, valor: string)
  {
    const g = garantirGov();
    g.prazoAssumido = { ...g.prazoAssumido };
    if (valor) g.prazoAssumido[codigo] = valor;
    else delete g.prazoAssumido[codigo];
  }

  function marcarFatiar(codigo: string, valor: boolean)
  {
    const g = garantirGov();
    g.fatiar = { ...g.fatiar, [codigo]: valor };
  }

  function definirBuffer(pessoaId: string, valor: string)
  {
    const n = Number(valor);
    const bufferPorPessoa = { ...dados.fluxo?.bufferPorPessoa };
    if (valor === '' || !Number.isFinite(n)) delete bufferPorPessoa[pessoaId];
    else bufferPorPessoa[pessoaId] = Math.min(80, Math.max(0, n));
    dados.fluxo = { ...dados.fluxo, bufferPorPessoa };
  }

  function definirAjuste(campo: 'bufferPct' | 'wipMax', valor: string)
  {
    const n = Number(valor);
    dados.fluxo = { ...dados.fluxo, [campo]: valor === '' || !Number.isFinite(n) ? undefined : n };
  }

  function congelar()
  {
    const g = garantirGov();
    g.extrato = {
      em: hoje,
      linhas: linhas.map(({ card, sle: sugerido, tamanho }) =>
      {
        const prazo = g.prazoAssumido?.[card.codigo] ?? prazoCsv(card);
        return { ...linhaDoExtrato(card, dados.pessoas), ...(prazo ? { prazo } : {}), prazoSle: sugerido, ...(tamanho.fatiar || g.fatiar?.[card.codigo] ? { fatiar: true } : {}) };
      }),
    };
    g.extratoSegundaApresentado = true;
    g.extratoApresentadoEm = hoje;
    dados.governancaSemanal = { ...dados.governancaSemanal };
    gravarAgora();
  }
</script>

{#if calibrar.length}
  <section class="aviso-calibracao">
    <h2>Calibração para esta semana</h2>
    {#each calibrar as c (c.motivo)}<p>{c.recomendacao}</p>{/each}
  </section>
{/if}

<div class="planejamento-grid">
<section class="bloco capacidade-bloco">
  <header class="cab">
    <div>
      <h2>Capacidade e buffer por pessoa</h2>
      <p class="apoio">Planejável até {100 - config.bufferPct}% da semana. O resto fica reservado para suporte e urgências.</p>
    </div>
    <label>Buffer padrão (%) <input class="ui-control num" type="number" min="0" max="80" step="5" value={dados.fluxo?.bufferPct ?? ''} placeholder={String(config.bufferPct)} oninput={(e) => definirAjuste('bufferPct', e.currentTarget.value)} /></label>
    <label>WIP máximo <input class="ui-control num" type="number" min="1" max="6" value={dados.fluxo?.wipMax ?? ''} placeholder={String(config.wipMax)} oninput={(e) => definirAjuste('wipMax', e.currentTarget.value)} /></label>
  </header>

  {#each capacidades as c (c.pessoaId)}
    {@const wip = wips.get(c.pessoaId)}
    {@const pessoa = pessoas.find((p) => p.id === c.pessoaId)!}
    {@const historico = bufferPeloHistorico(cards, pessoa, hoje)}
    <article class="pessoa">
      <div class="linha-pessoa">
        <strong>{c.nome}</strong>
        <span class="num">{horas(c.planejado)}h planejadas de {horas(c.planejavel)}h</span>
        {#if c.risco}<Badge tone="danger">Risco de buffer</Badge>{/if}
        {#if wip}<Badge tone={wip.alerta ? 'danger' : 'neutral'}>{wip.alerta ?? `WIP ${wip.wip}/${wip.limite}`}</Badge>{/if}
        <label class="buffer">Buffer
          <input class="ui-control num" type="number" min="0" max="80" step="5" value={dados.fluxo?.bufferPorPessoa?.[c.pessoaId] ?? ''} placeholder={String(config.bufferPct)} oninput={(e) => definirBuffer(c.pessoaId, e.currentTarget.value)} aria-label="Buffer de {c.nome} em %" />%
        </label>
        {#if historico !== undefined && historico !== c.bufferPct}
          <button type="button" class="ui-button" data-variant="ghost" onclick={() => definirBuffer(c.pessoaId, String(historico))}>Usar o histórico de suporte ({historico}%)</button>
        {/if}
      </div>
      <div class="trilho" aria-label="{c.nome}: {horas(c.planejado)}h planejadas, limite {horas(c.planejavel)}h, buffer {horas(c.buffer)}h">
        <i class="planejado" class:acima={c.risco} style:width={pct(c.planejado, c.capacidade)}></i>
        <i class="buffer-zona" style:left={pct(c.planejavel, c.capacidade)} style:width={pct(c.buffer, c.capacidade)}></i>
        <i class="suporte" style:left={pct(c.planejavel, c.capacidade)} style:width={pct(Math.min(c.suporte, c.buffer), c.capacidade)}></i>
        <b class="limite" style:left={pct(c.planejavel, c.capacidade)}></b>
      </div>
      <p class="apoio num">Limite {100 - c.bufferPct}%: {horas(c.planejavel)}h. Buffer {c.bufferPct}%: {horas(c.buffer)}h reservadas, {horas(c.suporte)}h de suporte aberto. Capacidade {horas(c.capacidade)}h.</p>
    </article>
  {:else}
    <p class="apoio">Cadastre a equipe em Meu perfil para ver a capacidade.</p>
  {/each}
</section>

<section class="bloco compromisso-bloco">
  <header class="cab">
    <div>
      <h2>Compromisso da semana</h2>
      <div class="referencias-sle" aria-label="Referência de prazo por tipo">
        {#each Object.values(sle) as s (s.categoria)}
          <span>{NOMES_CATEGORIA[s.categoria]} <b>P50 {s.p50Dias}d · P85 {s.p85Dias}d</b><small>{s.fonte === 'historico' ? `${s.dias?.n} entregas` : 'referência padrão'}</small></span>
        {/each}
      </div>
    </div>
    <button type="button" class="ui-button" data-variant="primary" disabled={!linhas.length} onclick={congelar}>Congelar plano da semana (extrato de segunda)</button>
  </header>
  {#if gov.extrato}<p class="apoio">Plano congelado em {dataCurta(gov.extrato.em)} com {gov.extrato.linhas.length} cards. Congelar de novo troca o estimado da semana.</p>{/if}

  {#if !linhas.length}
    <p class="apoio">Nenhuma demanda aberta nesta leitura.</p>
    <a class="ui-button importar" data-variant="primary" href="/painel">Importar CSV</a>
  {:else}
    <div class="tabela" role="table">
      <div class="th" role="row">
        <span>Card</span><span>Tipo</span><span>Responsável</span><span>Horas</span><span>Prazo P85</span><span>Prazo assumido</span><span>Tamanho</span>
      </div>
      {#each linhas as { card, sle: sugerido, tamanho } (card.codigo)}
        {@const assumido = gov.prazoAssumido?.[card.codigo] ?? prazoCsv(card) ?? ''}
        <div class="tr" role="row">
          <span class="card"><b class="mono">{card.codigo}</b> {card.titulo || card.assunto || 'Sem título'}</span>
          <span><Badge tone={categoriaDoTipo(card.sistema) === 'suporte' ? 'warning' : 'neutral'}>{card.sistema || 'Sem tipo'}</Badge></span>
          <span>{nome(dono(card))}</span>
          <span class="num">{horasDaDemanda(card) ? `${horas(horasDaDemanda(card))}h` : '-'}</span>
          <span class="num">{dataCurta(sugerido)}</span>
          <span>
            <input class="ui-control" type="date" value={assumido} onchange={(e) => definirPrazo(card.codigo, e.currentTarget.value)} aria-label="Prazo assumido de {card.codigo}" />
            {#if assumido && assumido < sugerido}<small class="alerta">antes do P85</small>{/if}
          </span>
          <span class="tamanho">
            {#if tamanho.fatiar}
              <span title={tamanho.motivos.join('. ')}><Badge tone="warning">{tamanho.motivos[0]}</Badge></span>
              <label class="marca"><input type="checkbox" checked={!!gov.fatiar?.[card.codigo]} onchange={(e) => marcarFatiar(card.codigo, e.currentTarget.checked)} /> Vou fatiar</label>
              <small>{RECOMENDACAO_FATIAR}</small>
            {:else}
              <span class="apoio">Cabe</span>
            {/if}
          </span>
        </div>
      {/each}
    </div>
  {/if}
</section>
</div>

<style>
  .planejamento-grid
  {
    display:grid;
    grid-template-columns:minmax(0,1fr) minmax(0,1.35fr);
    border-top:1px solid var(--l-divisor);
    border-bottom:1px solid var(--l-divisor);
  }
  .bloco
  {
    display: grid;
    gap: 10px;
    min-width:0;
    padding: 18px 20px 18px 0;
    border:0;
    border-radius:0;
    background:transparent;
  }
  .compromisso-bloco { align-content: start; padding:18px 0 18px 20px; border-left:1px solid var(--l-divisor); }
  .aviso-calibracao { border-color: var(--alerta); background: var(--alerta-fundo); }
  .aviso-calibracao p { margin: 0; color: var(--t-1); font-size: 0.84rem; }
  h2 { margin: 0; font-size: 1rem; }
  .cab { display: flex; flex-wrap: wrap; align-items: end; gap: 10px 16px; }
  .cab > div { flex: 1; min-width: 240px; }
  .cab label { display: grid; gap: 4px; color: var(--t-2); font-size: 0.74rem; }
  .apoio { margin: 0; color: var(--t-3); font-size: 0.76rem; }
  .num { font-variant-numeric: tabular-nums; }
  input.num { width: 76px; }
  .mono { font-family: var(--fonte-mono); }
  .referencias-sle { display:flex; flex-wrap:wrap; gap:8px 18px; color:var(--t-2); font-size:.74rem; }
  .referencias-sle span { display:grid; gap:2px; }
  .referencias-sle b { color:var(--t-1); font-variant-numeric:tabular-nums; font-weight:500; }
  .referencias-sle small { color:var(--t-3); }
  .importar { align-self: start; width: fit-content; height: 36px; box-sizing: border-box; }
  .pessoa { display: grid; gap: 6px; padding: 10px 0; border-top: 1px solid var(--l-divisor); }
  .linha-pessoa { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; font-size: 0.82rem; }
  .linha-pessoa .num { color: var(--t-2); }
  .buffer { display: flex; align-items: center; gap: 6px; margin-left: auto; color: var(--t-2); font-size: 0.74rem; }
  .trilho { position: relative; height: 12px; border-radius: 99px; background: var(--s-elevada); overflow: hidden; }
  .trilho i { position: absolute; top: 0; bottom: 0; }
  .planejado { left: 0; background: var(--marca); border-radius: 99px 0 0 99px; }
  .planejado.acima { background: var(--erro); }
  .buffer-zona { background: repeating-linear-gradient(135deg, var(--l-divisor) 0 4px, transparent 4px 8px); }
  .suporte { background: var(--alerta); opacity: 0.75; }
  .limite { position: absolute; top: -2px; bottom: -2px; width: 2px; background: var(--t-1); }
  .tabela { display: grid; font-size: 0.8rem; }
  .th, .tr
  {
    display: grid;
    grid-template-columns: minmax(200px, 2fr) 120px 110px 60px 80px 150px minmax(170px, 1.3fr);
    gap: 8px;
    align-items: start;
    padding: 8px 0;
    border-bottom: 1px solid var(--l-divisor);
  }
  .th { color: var(--t-3); font-size: 0.68rem; text-transform: uppercase; }
  .card { min-width: 0; }
  .tamanho { display: grid; gap: 4px; }
  .tamanho small { color: var(--t-3); font-size: 0.7rem; }
  .marca { display: flex; align-items: center; gap: 6px; color: var(--t-2); font-size: 0.74rem; }
  .alerta { display: block; color: var(--alerta); font-size: 0.7rem; }
  @media (max-width: 1000px)
  {
    .planejamento-grid { grid-template-columns:1fr; }
    .bloco, .compromisso-bloco { padding:16px 0; }
    .compromisso-bloco { border-left:0; border-top:1px solid var(--l-divisor); }
    .th { display: none; }
    .tr { grid-template-columns: 1fr 1fr; }
    .card { grid-column: 1 / -1; }
  }
</style>
