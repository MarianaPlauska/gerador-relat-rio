<script lang="ts">
  import { estaConcluido, prazoDaFoto, type Snapshot } from '@supervisao/core';
  import type { Dados } from '#lib/armazenamento.ts';
  import { metaDoMes } from '#lib/governanca.ts';
  import { capacidadeComBuffer, configDe, radar48h, wipPorPessoa } from './motorFluxo.ts';

  let { dados, foto, semana, hoje }: { dados: Dados; foto: Snapshot; semana: string; hoje: string } = $props();

  const config = $derived(configDe(dados.fluxo));
  const cards = $derived(foto.cards);
  const abertas = $derived(cards.filter((c) => !estaConcluido(c)));
  const donos = $derived(new Set(abertas.map((c) => c.responsavelEtapaAtual ?? c.responsaveis[0])));
  const pessoas = $derived(dados.pessoas.filter((p) => !p.removidaDaOrganizacao && donos.has(p.id)));
  const wips = $derived(wipPorPessoa(cards, pessoas, config.wipMax));
  const wip = $derived(wips.reduce((s, w) => s + w.wip, 0));
  const limite = $derived(wips.reduce((s, w) => s + w.limite, 0));
  const acima = $derived(wips.filter((w) => w.alerta).map((w) => w.nome.split(' ')[0]));
  // o que sobra do buffer depois do que já foi planejado e do suporte aberto
  const buffer = $derived(pessoas.map((p) => capacidadeComBuffer(p, abertas, config)).reduce((s, c) => ({
    livre: s.livre + Math.min(c.buffer, Math.max(0, c.capacidade - c.planejado - c.suporte)),
    total: s.total + c.buffer,
  }), { livre: 0, total: 0 }));
  const radar = $derived(radar48h(cards, semana, hoje, dados.governancaSemanal?.[semana]?.prazoAssumido));
  const meta = $derived(metaDoMes(hoje));
  const prazo = $derived(prazoDaFoto(foto).pct);
  const horas = (n: number) => n.toLocaleString('pt-BR', { maximumFractionDigits: 0 });
</script>

<section class="saude" aria-label="Saúde do fluxo">
  <a class="item" href="/ritual" data-alerta={acima.length > 0}>
    <span>WIP da equipe</span>
    <strong>{wip}/{limite}</strong>
    <small>{acima.length ? `Acima do limite: ${acima.join(', ')}` : 'Dentro do limite'}</small>
  </a>
  <a class="item" href="/ritual" data-alerta={buffer.total > 0 && buffer.livre === 0}>
    <span>Buffer livre</span>
    <strong>{horas(buffer.livre)}h</strong>
    <small>de {horas(buffer.total)}h reservadas para suporte</small>
  </a>
  <a class="item" href="/ritual" data-alerta={radar.length > 0}>
    <span>Radar das 48h</span>
    <strong>{radar.length}</strong>
    <small>{radar.length ? `${radar.length === 1 ? 'card pede' : 'cards pedem'} aviso antecipado` : 'Nenhum card em risco'}</small>
  </a>
  <a class="item termometro" href="/ritual" data-alerta={prazo !== undefined && prazo < meta}>
    <span>Prazo no mês</span>
    <strong>{prazo !== undefined ? `${prazo}%` : '-'}</strong>
    <small>Meta do PDI {meta}%</small>
    <i style:width="{Math.min(100, ((prazo ?? 0) / meta) * 100)}%"></i>
  </a>
</section>

<style>
  .saude { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px; }
  .item
  {
    position: relative;
    display: grid;
    gap: 2px;
    padding: 10px 12px;
    border: 1px solid var(--l-divisor);
    border-radius: var(--raio);
    background: var(--s-painel);
    color: var(--t-1);
    text-decoration: none;
    overflow: hidden;
    transition: background var(--motion-fast) var(--motion-ease);
  }
  .item:hover { background: var(--s-hover); }
  span { color: var(--t-3); font-size: var(--font-size-2xs); letter-spacing: 0.04em; text-transform: uppercase; }
  strong { font-family: var(--fonte-mono); font-size: var(--font-size-md); font-variant-numeric: tabular-nums; }
  small { color: var(--t-2); font-size: var(--font-size-xs); }
  .item[data-alerta='true'] strong { color: var(--alerta); }
  .termometro i { position: absolute; left: 0; bottom: 0; height: 3px; background: var(--marca); }
  .termometro[data-alerta='true'] i { background: var(--alerta); }
  @media (width <= 760px) { .saude { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
</style>
