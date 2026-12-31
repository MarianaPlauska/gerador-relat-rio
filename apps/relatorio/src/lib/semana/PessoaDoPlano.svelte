<script lang="ts">
  import { Icon, IconButton, MetricBar } from '#lib/ui/index.ts';
  import { ddmm, type PessoaPlano, type SaidaPlano, type TarefaPlano } from './organizarSemana.ts';

  let {
    pessoa,
    sexta,
    fixo = false,
    aoAdiar,
    aoManter,
  }: {
    pessoa: PessoaPlano;
    sexta: string;
    fixo?: boolean;
    aoAdiar: (codigo: string) => void;
    aoManter: (codigo: string) => void;
  } = $props();

  const grupos = $derived([
    { rotulo: 'Comece por', tarefas: pessoa.nesta.filter((t) => t.agora) },
    { rotulo: 'Na sequência', tarefas: pessoa.nesta.filter((t) => !t.agora) },
  ].filter((g) => g.tarefas.length));
  const horas = (n: number) => `${n.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}h`;

  function apoio(t: TarefaPlano): string
  {
    return [
      t.motivo,
      t.veioDe && (t.veioDe.id ? `vem de ${t.veioDe.nome.split(' ')[0]}` : 'estava sem responsável'),
      t.sobra && `sobram ${horas(t.sobra)} para depois`,
    ].filter(Boolean).join(', ');
  }

  const destino = (t: SaidaPlano) => (t.semana ? `Semana de ${ddmm(t.semana)}${t.passaDoPrazo ? ', depois do prazo' : ''}` : 'Sem vaga nas próximas 12 semanas');
</script>

<section aria-label={pessoa.nome}>
  <h2>{pessoa.nome}</h2>
  <MetricBar label={pessoa.chanceTudoPct === undefined ? 'Sem tarefa nesta semana' : `${pessoa.chanceTudoPct}% de chance de fechar tudo até ${ddmm(sexta)}`} used={pessoa.usadas} capacity={pessoa.capacidade} />

  {#each grupos as grupo (grupo.rotulo)}
    <h3>{grupo.rotulo}</h3>
    <ul>
      {#each grupo.tarefas as t (t.codigo)}
        <li>
          <span class="nome">{t.titulo}</span>
          <span class="medida">{horas(t.horas)}{#if t.chancePct !== undefined}<span class="chance">chance {t.chancePct}%</span>{/if}</span>
          <span class="apoio" class:vencida={t.diasVencida > 0}><b>{t.codigo}</b> {apoio(t)}</span>
          {#if !fixo}
            <span class="acao">
              <IconButton label={`Deixar ${t.codigo} para depois`} variant="ghost" onclick={() => aoAdiar(t.codigo)}>
                {#snippet icon()}<Icon name="arrowRight" />{/snippet}
              </IconButton>
            </span>
          {/if}
        </li>
      {/each}
    </ul>
  {/each}

  {#if pessoa.depois.length}
    <details>
      <summary><Icon name="chevron" /> Ficam para depois ({pessoa.depois.length})</summary>
      <ul>
        {#each pessoa.depois as t (t.codigo)}
          <li>
            <span class="nome">{t.titulo}</span>
            <span class="medida">{horas(t.horas)}</span>
            <span class="apoio" class:vencida={t.passaDoPrazo}><b>{t.codigo}</b> {destino(t)}. {t.motivo}</span>
            {#if !fixo}
              <span class="acao">
                <IconButton label={`Manter ${t.codigo} nesta semana`} variant="ghost" onclick={() => aoManter(t.codigo)}>
                  {#snippet icon()}<Icon name="arrowLeft" />{/snippet}
                </IconButton>
              </span>
            {/if}
          </li>
        {/each}
      </ul>
    </details>
  {/if}

  {#if pessoa.espera.length}
    <details>
      <summary><Icon name="chevron" /> Esperando retorno ({pessoa.espera.length})</summary>
      <ul>
        {#each pessoa.espera as t (t.codigo)}
          <li>
            <span class="nome">{t.titulo}</span>
            <span class="medida">sem uso de hora</span>
            <span class="apoio"><b>{t.codigo}</b> {t.motivo}</span>
          </li>
        {/each}
      </ul>
    </details>
  {/if}
</section>

<style>
  section
  {
    display: grid;
    gap: var(--space-8);
    min-width: 0;
    color: var(--color-ink);
    font-family: var(--font-ui);
    font-size: var(--font-size-ui);
  }

  h2,
  h3 { margin: 0; font-weight: 600; }

  h2 { font-family: var(--font-display); font-size: var(--font-size-md); }

  h3
  {
    margin-top: var(--space-8);
    color: var(--color-muted);
    font-family: var(--font-ui);
    font-size: var(--font-size-label);
  }

  ul
  {
    margin: 0;
    padding: 0;
    list-style: none;
  }

  li
  {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto auto;
    align-items: center;
    gap: 0 var(--space-12);
    padding: var(--space-8) 0;
    border-bottom: 1px solid var(--color-line);
  }

  .nome
  {
    display: -webkit-box;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
    overflow-wrap: anywhere;
    line-height: 1.35;
  }

  .medida
  {
    display: grid;
    grid-row: 1 / 3;
    grid-column: 2;
    justify-items: end;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  .chance { color: var(--color-muted); font-size: var(--font-size-label); }

  .apoio
  {
    grid-column: 1;
    grid-row: 2;
    color: var(--color-muted);
    font-size: var(--font-size-label);
    line-height: 1.4;
  }

  .apoio b { font-weight: 600; }
  .vencida { color: var(--color-danger); }

  .acao
  {
    grid-column: 3;
    grid-row: 1 / 3;
  }

  summary
  {
    display: flex;
    align-items: center;
    gap: var(--space-8);
    min-height: var(--space-40);
    color: var(--color-ink);
    font-size: var(--font-size-label);
    font-weight: 600;
    list-style: none;
    cursor: pointer;
  }

  summary::-webkit-details-marker { display: none; }
  summary :global(svg) { transform: rotate(-90deg); }
  details[open] summary :global(svg) { transform: none; }

  summary:focus-visible
  {
    outline: 2px solid var(--color-accent);
    outline-offset: 2px;
  }

  @media (width <= 640px)
  {
    .acao :global(button)
    {
      width: var(--space-40);
      height: var(--space-40);
    }
  }
</style>
