<script lang="ts">
  import { estaConcluido, type CardSnapshot, type Pessoa } from '@supervisao/core';
  import type { Dados } from '#lib/armazenamento.ts';
  import { fotosDoProjeto } from '#lib/visao.ts';
  import { NOMES_CATEGORIA, configDe, rightSizing, slePorTipo, wipPorPessoa } from './motorFluxo.ts';

  let { dados, cards, pessoas, data }: { dados: Dados; cards: CardSnapshot[]; pessoas: Pessoa[]; data: string } = $props();

  const config = $derived(configDe(dados.fluxo));
  // a leitura que está entrando conta no histórico junto com as fotos guardadas
  const sle = $derived(slePorTipo([...fotosDoProjeto(dados), { data, cards }], config));
  const grandes = $derived(cards.filter((c) => !estaConcluido(c) && rightSizing(c, sle, config).fatiar).map((c) => c.codigo));
  const wipAlto = $derived(wipPorPessoa(cards, pessoas, config.wipMax).filter((w) => w.alerta));
</script>

{#if cards.length}
  <section class="alertas" aria-label="Fluxo desta leitura">
    <p>
      <b>P85 por tipo:</b>
      {#each [sle.suporte, sle.sistema] as s (s.categoria)}
        <span class="num">{NOMES_CATEGORIA[s.categoria]} {s.p85Dias} {s.p85Dias === 1 ? 'dia útil' : 'dias úteis'} ({s.fonte === 'historico' ? `${s.dias?.n} entregas` : 'padrão, pouco histórico'})</span>
      {/each}
    </p>
    {#if grandes.length}
      <p class="alerta"><b>Fatiar antes de comprometer:</b> <span class="mono">{grandes.join(', ')}</span> passam de {config.tetoDias} dias úteis, do P85 do tipo ou têm etapa acima de {config.tetoEtapaHoras}h.</p>
    {/if}
    {#each wipAlto as w (w.pessoaId)}
      <p class="alerta"><b>{w.nome}:</b> {w.alerta} (<span class="mono">{w.codigos.join(', ')}</span>).</p>
    {/each}
    <a href="/ritual">Abrir o ritual da semana</a>
  </section>
{/if}

<style>
  .alertas
  {
    display: grid;
    gap: 4px;
    margin: 8px 0;
    padding: 10px 12px;
    border: 1px solid var(--l-divisor);
    border-radius: var(--raio);
    background: var(--s-painel);
    font-size: var(--font-size-ui);
  }
  p { margin: 0; color: var(--t-2); }
  span.num { margin-left: 8px; font-variant-numeric: tabular-nums; }
  .mono { font-family: var(--fonte-mono); }
  .alerta { color: var(--t-1); padding-left: 8px; border-left: 3px solid var(--alerta); }
  a { justify-self: start; color: var(--marca); font-size: var(--font-size-sm); }
</style>
