<script lang="ts">
  import { estaConcluido, type CardSnapshot, type Pessoa } from '@supervisao/core';
  import type { Dados } from '#lib/armazenamento.ts';
  import { fotosDoProjeto } from '#lib/visao.ts';
  import { NOMES_CATEGORIA, configDe, rightSizing, slePorTipo, wipPorPessoa } from './motorFluxo.ts';

  let { parte, dados, cards, pessoas, data }: { parte: 'alertas' | 'prazos'; dados: Dados; cards: CardSnapshot[]; pessoas: Pessoa[]; data: string } = $props();

  const config = $derived(configDe(dados.fluxo));
  // a leitura que está entrando conta no histórico junto com as fotos guardadas
  const sle = $derived(slePorTipo([...fotosDoProjeto(dados), { data, cards }], config));
  const grandes = $derived(cards.filter((c) => !estaConcluido(c) && rightSizing(c, sle, config).fatiar).map((c) => c.codigo));
  const wipAlto = $derived(wipPorPessoa(cards, pessoas, config.wipMax).filter((w) => w.alerta));
</script>

{#if parte === 'prazos' && cards.length}
  <section class="alertas" aria-label="Prazo usual por tipo">
    <p>
      <b>85% das entregas fecham em até:</b>
      {#each [sle.suporte, sle.sistema] as s (s.categoria)}
        <span class="prazo">{NOMES_CATEGORIA[s.categoria]} {s.p85Dias} {s.p85Dias === 1 ? 'dia útil' : 'dias úteis'} ({s.fonte === 'historico' ? `${s.dias?.n} entregas` : 'padrão, pouco histórico'})</span>
      {/each}
    </p>
    <a href="/ritual">Abrir o ritual da semana</a>
  </section>
{:else if parte === 'alertas' && (grandes.length || wipAlto.length)}
  <section class="alertas" aria-label="Alertas desta leitura">
    {#if grandes.length}
      <p class="alerta"><b>Fatiar antes de comprometer:</b> <span class="mono">{grandes.join(', ')}</span> passam de {config.tetoDias} dias úteis, do P85 do tipo ou têm etapa acima de {config.tetoEtapaHoras}h.</p>
    {/if}
    {#each wipAlto as w (w.pessoaId)}
      <p class="alerta"><b>{w.nome}:</b> {w.alerta} (<span class="mono">{w.codigos.join(', ')}</span>).</p>
    {/each}
  </section>
{/if}

<style>
  .alertas
  {
    display: grid;
    gap: 4px;
    margin: 12px 0 0;
    font-size: var(--font-size-ui);
  }
  p { margin: 0; color: var(--t-2); }
  .prazo { margin-left: 8px; font-variant-numeric: tabular-nums; }
  .mono { font-family: var(--fonte-mono); }
  .alerta { color: var(--t-1); padding-left: 8px; border-left: 3px solid var(--alerta); }
  a { justify-self: start; color: var(--marca); font-size: var(--font-size-sm); }
</style>
