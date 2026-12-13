<script lang="ts">
  import { agoraLocal, definicoesPadrao, diasUteisEntre, estaConcluido, somarDias, vencendoEm48h, type CardSnapshot } from '@supervisao/core';
  import type { Dados, GovernancaSemana } from '#lib/armazenamento.ts';
  import { dataCurta } from '#lib/semana.ts';
  import { Button, EmptyState, Input } from '#lib/ui/index.ts';
  import { aplicarEtapas } from './etapas.ts';

  let {
    dados,
    semana,
    cards,
    hoje,
    garantirGov,
    publicarGov,
    gravarAgora,
  }: {
    dados: Dados;
    semana: string;
    cards: CardSnapshot[];
    hoje: string;
    avisoLeitura: string;
    garantirGov: () => GovernancaSemana;
    publicarGov: () => void;
    gravarAgora: () => void;
  } = $props();

  const gov = $derived<GovernancaSemana>(dados.governancaSemanal?.[semana] ?? {});
  const preparados = $derived(aplicarEtapas(cards, gov));
  const nome = (id?: string) => dados.pessoas.find((pessoa) => pessoa.id === id)?.nome ?? id ?? 'Sem responsável';
  const dono = (card: CardSnapshot) => card.responsavelEtapaAtual ?? card.responsaveis[0];

  let datas = $state<Record<string, string>>({});
  let feedback = $state('');

  function prazoDe(card: CardSnapshot): string
  {
    return (gov.prazoAssumido?.[card.codigo] || card.vencimento || card.previsao || '').slice(0, 10);
  }

  function parado(card: CardSnapshot): boolean
  {
    if ((card.etapaAtualRodandoHaDias ?? 0) > 3) return true;
    if ((card.atrasoDias ?? 0) > 3) return true;
    if (card.etapaAtualStatus === 'parada_na_fila' && card.abertura)
    {
      return diasUteisEntre(card.abertura, hoje, definicoesPadrao.feriados) > 3;
    }
    return false;
  }

  const itens = $derived.by(() =>
  {
    const abertos = preparados.filter((card) => !estaConcluido(card) && !gov.saiuDaMeta?.[card.codigo] && gov.acoesQuarta?.[card.codigo]?.status !== 'adiado');
    const comPrazo = abertos.map((card) =>
    {
      const prazo = gov.prazoAssumido?.[card.codigo];
      return prazo ? { ...card, vencimento: prazo } : card;
    });
    const vencendo = new Map(vencendoEm48h(comPrazo, hoje, definicoesPadrao.feriados).map((item) => [item.card.codigo, item]));
    const lista: { card: CardSnapshot; motivos: string[]; prazo: string }[] = [];
    for (const card of abertos)
    {
      const prazo = prazoDe(card);
      const vence = vencendo.get(card.codigo);
      const atrasado = card.ritmoPainel === 'atrasado' || card.situacao === 'atrasado' || (!!prazo && prazo < hoje);
      const travado = parado(card);
      if (!vence && !atrasado && !travado) continue;
      const motivos: string[] = [];
      if (vence) motivos.push(vence.diasUteis === 0 ? 'Vence hoje' : `Vence em ${vence.diasUteis} d.u.`);
      else if (atrasado) motivos.push(prazo ? `Atrasado desde ${dataCurta(prazo)}` : 'Atrasado');
      if (travado) motivos.push('Parado há mais de 3 d.u.');
      lista.push({ card, motivos, prazo });
    }
    return lista;
  });

  function cobrar(card: CardSnapshot)
  {
    const externo = (gov.dependenciaPorItem?.[card.codigo] || '').trim() || 'responsável externo não informado';
    const g = garantirGov();
    g.acoesQuarta = {
      ...g.acoesQuarta,
      [card.codigo]: { status: 'cobrado', nota: externo, em: agoraLocal() },
    };
    publicarGov();
    gravarAgora();
    feedback = `${card.codigo} cobrado agora. Responsável externo: ${externo}.`;
  }

  function adiar(card: CardSnapshot, data: string)
  {
    if (!data) return;
    const g = garantirGov();
    const prazo = prazoDe(card);
    g.renegociacoes = {
      ...g.renegociacoes,
      [card.codigo]: {
        em: agoraLocal(),
        ...(prazo ? { prazoOriginal: prazo } : {}),
        prazoNovo: data,
        chamadosCriticos: 0,
        horasSuporte: 0,
        mensagem: 'Prazo adiado no radar de quarta.',
      },
    };
    g.prazoAssumido = { ...g.prazoAssumido, [card.codigo]: data };
    publicarGov();
    gravarAgora();
    feedback = `${card.codigo} passou para ${dataCurta(data)}.`;
  }

  function passar(card: CardSnapshot)
  {
    const g = garantirGov();
    const em = agoraLocal();
    g.acoesQuarta = { ...g.acoesQuarta, [card.codigo]: { status: 'adiado', em, nota: 'Próxima semana' } };
    g.saiuDaMeta = { ...g.saiuDaMeta, [card.codigo]: { em, motivo: 'proxima_semana' } };
    g.prazoAssumido = { ...g.prazoAssumido, [card.codigo]: somarDias(semana, 11) };
    const proxima = somarDias(semana, 7);
    dados.governancaSemanal ??= {};
    const seguinte = dados.governancaSemanal[proxima] ?? {};
    dados.governancaSemanal[proxima] = {
      ...seguinte,
      prazoAssumido: { ...seguinte.prazoAssumido, [card.codigo]: somarDias(proxima, 4) },
    };
    publicarGov();
    gravarAgora();
    feedback = `${card.codigo} saiu da meta desta semana.`;
  }
</script>

<section class="bloco" aria-label="Radar das 48 horas">
  <header>
    <h2>Quarta, 48 horas</h2>
    <p>Vence em até 2 dias úteis, está atrasado ou parado há mais de 3 dias úteis. A fila atual entra mesmo sem extrato congelado.</p>
  </header>
  {#if feedback}<p role="status">{feedback}</p>{/if}
  {#if !itens.length}
    <EmptyState title="Nada nesta janela" text="Nenhuma entrega aberta vence em 48h, está atrasada ou parada há mais de 3 dias úteis." />
  {:else}
    <ul>
      {#each itens as entrada (entrada.card.codigo)}
        <li>
          <p>
            <strong>{entrada.card.codigo}</strong>
            {entrada.card.titulo || entrada.card.assunto || 'Sem título'}
          </p>
          <p class="nota">{nome(dono(entrada.card))}. {entrada.motivos.join(' · ')}</p>
          <div class="acoes">
            <Button type="button" variant="ghost" size="compact" onclick={() => cobrar(entrada.card)}>Cobrar / Destravar</Button>
            <Input
              label={`Novo prazo de ${entrada.card.codigo}`}
              type="date"
              value={datas[entrada.card.codigo] ?? entrada.prazo}
              aodigitar={(valor) =>
              {
                datas = { ...datas, [entrada.card.codigo]: valor };
                adiar(entrada.card, valor);
              }}
            />
            <Button type="button" variant="ghost" size="compact" onclick={() => passar(entrada.card)}>Passar p/ próxima semana</Button>
          </div>
        </li>
      {/each}
    </ul>
  {/if}
</section>

<style>
  .bloco
  {
    display: grid;
    gap: var(--space-12);
  }
  header
  {
    display: grid;
    gap: var(--space-4);
  }
  h2
  {
    margin: 0;
    color: var(--color-ink);
    font-family: var(--font-display);
    font-size: var(--font-size-md);
    font-weight: 600;
  }
  p
  {
    margin: 0;
    color: var(--color-ink);
    font-family: var(--font-ui);
    font-size: var(--font-size-ui);
  }
  .nota, header p
  {
    color: var(--color-muted);
    font-size: var(--font-size-sm);
  }
  strong
  {
    font-family: var(--font-mono);
    font-weight: 500;
  }
  ul
  {
    display: grid;
    gap: var(--space-12);
    margin: 0;
    padding: 0;
    list-style: none;
  }
  li
  {
    display: grid;
    gap: var(--space-8);
    padding-bottom: var(--space-12);
    border-bottom: 1px solid var(--color-line);
  }
  .acoes
  {
    display: flex;
    flex-wrap: wrap;
    align-items: end;
    gap: var(--space-8);
  }
</style>
