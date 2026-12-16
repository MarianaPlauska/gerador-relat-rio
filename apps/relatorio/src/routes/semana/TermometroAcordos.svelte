<script lang="ts">
  import { agoraLocal, type CardSnapshot } from '@supervisao/core';
  import type { Dados, GovernancaSemana } from '#lib/armazenamento.ts';
  import { avaliarAcordos } from '#lib/semana/acordos.ts';
  import { Icon } from '#lib/ui/index.ts';

  let { dados, semana, cards, gov, hoje }: {
    dados: Dados;
    semana: string;
    cards: CardSnapshot[];
    gov: GovernancaSemana;
    hoje: string;
  } = $props();

  const acordos = $derived(avaliarAcordos({
    segunda: semana,
    hoje,
    agora: agoraLocal(),
    cards,
    gov,
    atas: dados.atas ?? [],
    nomeDaPessoa: (id) => dados.pessoas.find((p) => p.id === id)?.nome.split(' ')[0] ?? id,
  }));
  const rompidos = $derived(acordos.filter((a) => !a.ok));
  const cumpridos = $derived(acordos.filter((a) => a.ok && !a.semDados));
  const semDados = $derived(acordos.filter((a) => a.ok && a.semDados));
</script>

<section class="termometro" class:rompido={rompidos.length > 0} aria-label="Acordos do time">
  {#if !rompidos.length}
    <p class="silencio">
      <span class="ok"><Icon name="check" /></span>
      <span>{cumpridos.length} de {acordos.length} acordos dentro do combinado</span>
      {#if semDados.length}
        <span class="mudo">Sem dado para medir: {semDados.map((a) => a.nome.toLowerCase()).join('; ')}</span>
      {/if}
    </p>
  {:else}
    <h2><Icon name="alert" /> {rompidos.length === 1 ? '1 acordo rompido' : `${rompidos.length} acordos rompidos`}</h2>
    {#each rompidos as acordo (acordo.id)}
      <div class="acordo">
        <h3>{acordo.nome}</h3>
        <ul>
          {#each acordo.quebras as quebra, i (i)}
            <li>{quebra.texto}</li>
          {/each}
        </ul>
      </div>
    {/each}
    {#if cumpridos.length}
      <p class="mudo">Dentro do combinado: {cumpridos.map((a) => a.nome.toLowerCase()).join('; ')}</p>
    {/if}
  {/if}
</section>

<style>
  .termometro {
    display: grid;
    gap: var(--space-8);
    padding: var(--space-8) 0;
    border-bottom: 1px solid var(--color-line);
    color: var(--color-ink);
    font-family: var(--font-ui);
    font-size: var(--font-size-ui);
  }

  .rompido {
    padding-left: var(--space-12);
    border-left: 3px solid var(--color-warn);
  }

  .silencio {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-4) var(--space-12);
    margin: 0;
    font-variant-numeric: tabular-nums;
  }

  .ok { display: inline-flex; color: var(--color-ok); }

  .mudo {
    margin: 0;
    color: var(--color-muted);
    font-size: var(--font-size-sm);
  }

  h2 {
    display: flex;
    align-items: center;
    gap: var(--space-8);
    margin: 0;
    color: var(--color-warn);
    font-family: var(--font-display);
    font-size: var(--font-size-ui);
  }

  h3 {
    margin: 0;
    font-size: var(--font-size-ui);
  }

  .acordo { display: grid; gap: var(--space-4); }

  ul {
    display: grid;
    gap: var(--space-4);
    margin: 0;
    padding-left: var(--space-16);
    font-size: var(--font-size-sm);
    font-variant-numeric: tabular-nums;
  }
</style>
