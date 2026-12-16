<script lang="ts">
  import { agoraLocal, estaConcluido, somarDias, type CardSnapshot } from '@supervisao/core';
  import type { Dados, GovernancaSemana, IntercorrenciaSemana } from '#lib/armazenamento.ts';
  import { pessoaPeloNome } from '#lib/minhasDemandas.ts';
  import { dataCurta } from '#lib/semana.ts';
  import { Button, Input, MetricBar } from '#lib/ui/index.ts';
  import { horasDaDemanda, nomeDoDono } from '#lib/visao.ts';

  let {
    dados,
    semana,
    projeto,
    gravar,
  }: {
    dados: Dados;
    semana: string;
    projeto: string;
    gravar: () => void;
  } = $props();

  const NOME = 'Mariana Coutinho';
  const sexta = $derived(somarDias(semana, 4));
  const gov = $derived<GovernancaSemana>(dados.governancaSemanal?.[semana] ?? {});
  const pessoa = $derived(pessoaPeloNome(dados, NOME));
  const capacidade = $derived(pessoa?.capacidadeHorasSemana || 40);

  const foto = $derived(
    dados.fotos
      .filter((item) => (item.pasta ?? dados.prefixo ?? 'DEV').toUpperCase() === projeto.toUpperCase() && item.data <= sexta && (item.cards?.length ?? 0) > 0)
      .sort((a, b) => a.data.localeCompare(b.data))
      .at(-1),
  );

  function daMariana(card: CardSnapshot): boolean
  {
    if (pessoa && (card.responsavelEtapaAtual === pessoa.id || card.responsaveis?.includes(pessoa.id))) return true;
    const dono = (nomeDoDono(card, dados.pessoas) || card.responsavelEtapaAtual || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    return dono.includes('mariana');
  }

  const tarefas = $derived((foto?.cards ?? []).filter((card) => daMariana(card) && !/cancel/.test((card.statusCard ?? '').toLowerCase())));
  const intercorrencias = $derived((gov.intercorrencias ?? []).filter((item) => item.pessoa === NOME));
  const horasInter = $derived(intercorrencias.reduce((soma, item) => soma + (item.horas || 0), 0));
  const horasPlanejadas = $derived(tarefas
    .filter((card) => !gov.checklistFeito?.[card.codigo] && !estaConcluido(card))
    .reduce((soma, card) => soma + horasDaDemanda(card), 0));
  const usado = $derived(Math.round((horasPlanejadas + horasInter) * 10) / 10);

  let descricao = $state('');
  let horasTexto = $state('');

  function garantir(): GovernancaSemana
  {
    dados.governancaSemanal ??= {};
    dados.governancaSemanal[semana] ??= {};
    return dados.governancaSemanal[semana]!;
  }

  function publicar()
  {
    dados.governancaSemanal = { ...dados.governancaSemanal };
    gravar();
  }

  function prazoDe(card: CardSnapshot): string
  {
    const prazo = (gov.prazoAssumido?.[card.codigo] || card.vencimento || card.previsao || '').slice(0, 10);
    return prazo ? dataCurta(prazo) : 'sem prazo';
  }

  function alternar(codigo: string)
  {
    const g = garantir();
    const feito = { ...g.checklistFeito };
    if (feito[codigo]) delete feito[codigo];
    else feito[codigo] = agoraLocal();
    g.checklistFeito = feito;
    publicar();
  }

  function horasDe(valor: string): number
  {
    return Math.max(0, Number(String(valor).replace(',', '.')) || 0);
  }

  function registrar(evento: SubmitEvent)
  {
    evento.preventDefault();
    const texto = descricao.trim();
    const horas = horasDe(horasTexto);
    if (!texto || horas <= 0) return;
    const item: IntercorrenciaSemana = {
      id: `ic-${Date.now()}`,
      descricao: texto,
      horas,
      em: agoraLocal(),
      pessoa: NOME,
    };
    const g = garantir();
    g.intercorrencias = [...(g.intercorrencias ?? []), item];
    publicar();
    descricao = '';
    horasTexto = '';
  }

  const pendentes = $derived(tarefas.filter((card) => !gov.checklistFeito?.[card.codigo] && !estaConcluido(card)));
  let enviando = $state(false);
  let avisoSunfy = $state('');

  async function enviarSunfy()
  {
    enviando = true;
    avisoSunfy = '';
    try
    {
      const itens = pendentes.map((card) => ({
        codigo: card.codigo,
        titulo: card.titulo || card.assunto || 'Sem título',
        etapa: card.etapaAtual,
        projeto,
        dia: (gov.prazoAssumido?.[card.codigo] || card.vencimento || card.previsao || '').slice(0, 10) || undefined,
        prioridade: card.prioridadeCard,
      }));
      const resposta = await fetch('/api/sunfy/enviar', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ itens }),
      });
      const corpo = await resposta.json().catch(() => ({})) as { erro?: string; total?: number; erros?: number };
      if (!resposta.ok) avisoSunfy = corpo.erro || `SunFy indisponível (${resposta.status}).`;
      else
      {
        const enviados = (corpo.total ?? 0) - (corpo.erros ?? 0);
        avisoSunfy = `${enviados} ${enviados === 1 ? 'enviado' : 'enviados'} para o SunFy${corpo.erros ? `, ${corpo.erros} com erro` : ''}`;
      }
    }
    catch
    {
      avisoSunfy = 'Sem conexão com o servidor do OrbisOS.';
    }
    finally
    {
      enviando = false;
    }
  }

  function remover(id: string)
  {
    const g = garantir();
    g.intercorrencias = (g.intercorrencias ?? []).filter((item) => item.id !== id);
    publicar();
  }
</script>

<section class="checklist" aria-label="Checklist de Mariana Coutinho">
  <header>
    <h2>Meu checklist</h2>
    <p>{NOME} · {dataCurta(semana)} a {dataCurta(sexta)}</p>
    <div class="sunfy">
      <Button type="button" variant="ghost" size="compact" disabled={enviando || !pendentes.length} onclick={enviarSunfy}>
        {enviando ? 'Enviando' : 'Enviar para SunFy'}
      </Button>
      {#if avisoSunfy}<span class="aviso" role="status">{avisoSunfy}</span>{/if}
    </div>
  </header>
  <MetricBar label="Planejado + intercorrências / capacidade útil" used={usado} capacity={capacidade} />

  {#if tarefas.length}
    <ul>
      {#each tarefas as card (card.codigo)}
        {@const feito = !!gov.checklistFeito?.[card.codigo] || estaConcluido(card)}
        <li>
          <label>
            <input type="checkbox" checked={feito} onchange={() => alternar(card.codigo)} />
            <span>
              <strong>{card.codigo}</strong>
              {card.titulo || card.assunto || 'Sem título'}
            </span>
          </label>
          <span class="meta">{horasDaDemanda(card)}h · {prazoDe(card)} · {card.prioridadeCard || 'sem prioridade'}</span>
        </li>
      {/each}
    </ul>
  {:else}
    <p class="vazio">Nenhuma demanda no seu nome nesta semana.</p>
  {/if}

  {#if intercorrencias.length}
    <ul class="imprevistos">
      {#each intercorrencias as item (item.id)}
        <li>
          <span>{item.descricao} · {item.horas.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}h</span>
          <Button type="button" variant="ghost" size="compact" onclick={() => remover(item.id)}>Tirar</Button>
        </li>
      {/each}
    </ul>
  {/if}

  <form class="linha" onsubmit={registrar}>
    <Input label="Intercorrência" bind:value={descricao} placeholder="Suporte cliente X" />
    <Input label="Horas" type="number" min="0" step="0.5" bind:value={horasTexto} placeholder="1,5" />
    <Button type="submit" variant="secondary" size="compact" disabled={!descricao.trim() || !(horasDe(horasTexto) > 0)}>Registrar intercorrência</Button>
  </form>
</section>

<style>
  .checklist
  {
    display: grid;
    gap: var(--space-12);
  }
  header
  {
    display: grid;
    gap: var(--space-4);
  }
  h2, p, span
  {
    margin: 0;
    color: var(--color-ink);
    font-family: var(--font-ui);
    font-size: var(--font-size-ui);
  }
  h2
  {
    font-family: var(--font-display);
    font-size: var(--font-size-md);
    font-weight: 600;
  }
  header p, .vazio, .meta
  {
    color: var(--color-muted);
    font-size: var(--font-size-sm);
  }
  .sunfy
  {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-8);
  }
  .aviso
  {
    color: var(--color-muted);
    font-size: var(--font-size-sm);
    font-variant-numeric: tabular-nums;
  }
  ul
  {
    display: grid;
    gap: 0;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  li
  {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-8);
    padding: var(--space-8) 0;
    border-bottom: 1px solid var(--color-line);
  }
  label
  {
    display: flex;
    align-items: center;
    gap: var(--space-8);
    min-width: 0;
  }
  strong
  {
    font-family: var(--font-mono);
    font-weight: 500;
  }
  .linha
  {
    display: flex;
    flex-wrap: wrap;
    align-items: end;
    gap: var(--space-8);
  }
  .linha :global(label)
  {
    flex: 1 1 12rem;
  }
</style>
