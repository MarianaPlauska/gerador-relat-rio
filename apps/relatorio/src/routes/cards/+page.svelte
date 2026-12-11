<script lang="ts">
  import { page } from '$app/state';
  import { agoraLocal, semAcento, aplicarControle, type CardSnapshot, type ControleCard, type OrigemLeitura, type Ritmo } from '@supervisao/core';
  import { carregar, salvar, type Dados } from '#lib/armazenamento.ts';
  import { demandasDoPainel } from '#lib/minhasDemandas.ts';
  import { lerSessao } from '#lib/sessao.ts';

  let dados = $state<Dados>(carregar());
  const painelInicial = demandasDoPainel(dados, lerSessao()?.nome);
  let dataFoto = $state(painelInicial.foto?.data ?? dados.fotos.at(-1)?.data ?? '');
  let pessoa = $state('');
  let soMinhas = $state(false);
  let busca = $state(page.url.searchParams.get('q') ?? '');
  let origem = $state<'' | OrigemLeitura>('');
  let ritmosVisiveis = $state<Ritmo[]>(['atrasado', 'em_risco', 'no_ritmo']);

  const hoje = agoraLocal().slice(0, 10);
  const nomesRitmo: Record<Ritmo, string> = { atrasado: 'atrasado', em_risco: 'em risco', no_ritmo: 'no ritmo' };
  const nomesStatus: Record<NonNullable<CardSnapshot['etapaAtualStatus']>, string> = {
    rodando: 'rodando',
    aguardando_start: 'aguardando start',
    parada_na_fila: 'parada na fila',
  };

  const leitura = $derived(demandasDoPainel(dados, lerSessao()?.nome));
  const minhas = $derived(new Set(leitura.minhas.map((c) => c.codigo)));
  const foto = $derived(dados.fotos.find((f) => f.data === dataFoto) ?? leitura.foto);
  const linhas = $derived(
    (foto?.cards ?? [])
      .filter((c) => !soMinhas || minhas.has(c.codigo))
      .filter((c) => !origem || c.origens.includes(origem))
      .map((painel) => ({ painel, card: aplicarControle(painel, dataFoto, dados.controle[painel.codigo]) }))
      .filter(({ card }) => !busca || semAcento(`${card.codigo} ${card.titulo}`).includes(semAcento(busca)))
      .filter(({ card }) => !pessoa || card.responsavelEtapaAtual === pessoa || card.responsaveis.includes(pessoa))
      .sort((a, b) => (a.card.previsao ?? '9999').localeCompare(b.card.previsao ?? '9999')),
  );
  const visiveis = $derived(linhas.filter(({ card }) => !card.ritmoPainel || ritmosVisiveis.includes(card.ritmoPainel)));
  const contagem = (r: Ritmo) => linhas.filter(({ card }) => card.ritmoPainel === r).length;
  const nomePessoa = (id?: string) => dados.pessoas.find((p) => p.id === id)?.nome ?? id ?? '-';
  const dataCurta = (iso?: string) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(2, 4)}` : '-');

  // o controle antigo (de antes desta foto) não vale mais, começa do zero
  function marcar(codigo: string, campos: Omit<ControleCard, 'atualizadoEm'>)
  {
    const atual = dados.controle[codigo];
    const base = atual && atual.atualizadoEm >= dataFoto ? atual : {};
    dados.controle[codigo] = { ...base, ...campos, atualizadoEm: hoje < dataFoto ? dataFoto : hoje };
    salvar($state.snapshot(dados));
  }

  function desfazer(codigo: string)
  {
    delete dados.controle[codigo];
    salvar($state.snapshot(dados));
  }

  function avancar(card: CardSnapshot, passo: number)
  {
    const novo = Math.max(0, Math.min(card.etapasTotal ?? Infinity, (card.etapasConcluidas ?? 0) + passo));
    marcar(card.codigo, { etapasConcluidas: novo });
  }

  function alternarRitmo(r: Ritmo)
  {
    ritmosVisiveis = ritmosVisiveis.includes(r) ? ritmosVisiveis.filter((x) => x !== r) : [...ritmosVisiveis, r];
  }
</script>

<main>
  <header>
    <h1>Quem está cuidando de quê</h1>
    <p class="dica">{leitura.projeto}: {leitura.minhas.length} {leitura.minhas.length === 1 ? 'sua' : 'suas'} · {leitura.outras.length} de outras pessoas.</p>
    <label class="marca"><input type="checkbox" bind:checked={soMinhas} /> Só as minhas</label>
    <label>Foto de
      <select bind:value={dataFoto}>
        {#each dados.fotos as f (f.data)}<option value={f.data}>{dataCurta(f.data)}</option>{/each}
      </select>
    </label>
    <label>Responsável
      <select bind:value={pessoa}>
        <option value="">Todos</option>
        {#each dados.pessoas as p (p.id)}<option value={p.id}>{p.nome}</option>{/each}
      </select>
    </label>
    <label>Buscar
      <input bind:value={busca} placeholder="DEV-198 ou palavra" />
    </label>
    <label>Trecho
      <select bind:value={origem}>
        <option value="em_execucao">Em execução</option>
        <option value="fila">Fila</option>
        <option value="cronograma">Cronograma</option>
        <option value="">Todos</option>
      </select>
    </label>
  </header>

  {#if !foto}
    <p class="dica">Nenhuma foto salva ainda. Cole o painel na tela de entrada.</p>
  {:else}
    <div class="chips">
      {#each Object.entries(nomesRitmo) as [r, nome] (r)}
        <button class="chip {r}" class:desligado={!ritmosVisiveis.includes(r as Ritmo)} onclick={() => alternarRitmo(r as Ritmo)}>
          {nome} <b>{contagem(r as Ritmo)}</b>
        </button>
      {/each}
      <span class="dica">{visiveis.length} cards · ordenado pela previsão</span>
    </div>

    <div class="rolagem">
      <table>
        <thead>
          <tr>
            <th>Card</th><th>Demanda</th><th class="num">Nível</th><th>Etapa atual · quem</th>
            <th class="num">Etapas</th><th>Previsão</th><th>Ritmo</th><th></th>
          </tr>
        </thead>
        <tbody>
          {#each visiveis as { painel, card } (card.codigo)}
            {@const mexido = dados.controle[card.codigo] && card !== painel}
            <tr class:mexido>
              <td><span class="codigo">{card.codigo}</span></td>
              <td class="demanda">
                <b>{card.sistema ?? ''}</b>
                <small>{card.titulo ?? ''}</small>
              </td>
              <td class="num">{card.criticidade ?? '-'}</td>
              <td class="etapa">
                <input value={card.etapaAtual ?? ''} onchange={(e) => marcar(card.codigo, { etapaAtual: e.currentTarget.value })} />
                <div class="quem">
                  <select value={card.responsavelEtapaAtual ?? ''} onchange={(e) => marcar(card.codigo, { responsavelEtapaAtual: e.currentTarget.value || undefined })}>
                    <option value="">-</option>
                    {#each dados.pessoas as p (p.id)}<option value={p.id}>{p.nome}</option>{/each}
                  </select>
                  ·
                  <select value={card.etapaAtualStatus ?? ''} onchange={(e) => marcar(card.codigo, { etapaAtualStatus: (e.currentTarget.value || undefined) as CardSnapshot['etapaAtualStatus'] })}>
                    <option value="">-</option>
                    {#each Object.entries(nomesStatus) as [s, nome] (s)}<option value={s}>{nome}</option>{/each}
                  </select>
                  {#if card.etapaAtualStatus === 'rodando' && card.etapaAtualRodandoHaDias !== undefined && !mexido}
                    há {String(card.etapaAtualRodandoHaDias).replace('.', ',')} d
                  {/if}
                </div>
                {#if mexido && (painel.etapaAtual !== card.etapaAtual || painel.responsavelEtapaAtual !== card.responsavelEtapaAtual)}
                  <small class="painel">painel: {painel.etapaAtual ?? '-'} · {nomePessoa(painel.responsavelEtapaAtual)}</small>
                {/if}
              </td>
              <td class="num etapas">
                <button onclick={() => avancar(card, -1)} title="Voltar uma etapa">−</button>
                <span>{card.etapasConcluidas ?? '?'}/{card.etapasTotal ?? '?'}</span>
                <button onclick={() => avancar(card, 1)} title="Concluir a etapa atual">+</button>
                {#if mexido && painel.etapasConcluidas !== card.etapasConcluidas}
                  <small class="painel">painel: {painel.etapasConcluidas ?? '?'}/{painel.etapasTotal ?? '?'}</small>
                {/if}
              </td>
              <td>{dataCurta(card.previsao)}</td>
              <td>
                {#if card.ritmoPainel}<span class="pilula {card.ritmoPainel}">{nomesRitmo[card.ritmoPainel]}</span>{/if}
              </td>
              <td>
                {#if mexido}<button class="link" onclick={() => desfazer(card.codigo)} title="Voltar ao que está no painel">desfazer</button>{/if}
              </td>
            </tr>
          {/each}
        </tbody>
      </table>
    </div>
    <p class="dica">
      O que você muda aqui fica marcado em amarelo e vale até você salvar uma foto mais nova do painel.
      O ritmo é sempre o do painel do gestor.
    </p>
  {/if}
</main>

<style>
  header
  {
    display: flex;
    flex-wrap: wrap;
    gap: 12px;
    align-items: center;
  }
  h1
  {
    margin-right: auto;
  }
  .chips
  {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
    margin: 12px 0;
  }
  .chip
  {
    border-radius: var(--radius-pill);
    border: 1px solid var(--borda-forte);
    background: var(--superficie);
    padding: 4px 12px;
    cursor: var(--cursor-clique);
  }
  .chip.desligado
  {
    opacity: 0.4;
    text-decoration: line-through;
  }
  .rolagem
  {
    overflow-x: auto;
    background: var(--superficie);
    border: 1px solid var(--borda);
    border-radius: var(--radius-panel);
  }
  table
  {
    border-collapse: collapse;
    width: 100%;
    font-size: var(--font-size-label);
  }
  th
  {
    text-transform: uppercase;
    font-size: var(--font-size-xs);
    letter-spacing: 0.05em;
    color: var(--suave);
    text-align: left;
  }
  th, td
  {
    border-bottom: 1px solid var(--superficie-2);
    padding: 10px 8px;
    vertical-align: top;
  }
  .num
  {
    text-align: right;
  }
  .codigo
  {
    display: inline-block;
    border: 1px solid var(--borda-forte);
    border-radius: var(--radius-panel);
    padding: 4px 8px;
    font-weight: 600;
    white-space: nowrap;
  }
  .demanda
  {
    max-width: 380px;
  }
  .demanda small, .painel
  {
    display: block;
    color: var(--suave);
  }
  .etapa input
  {
    font-weight: 600;
    border: 1px solid transparent;
    background: transparent;
    padding: 2px;
    width: 100%;
  }
  .etapa input:hover, .etapa input:focus
  {
    border-color: var(--borda-forte);
    background: var(--superficie);
  }
  .quem
  {
    color: var(--suave);
    white-space: nowrap;
  }
  .quem select
  {
    border: none;
    background: transparent;
    color: inherit;
  }
  .etapas
  {
    white-space: nowrap;
  }
  .etapas span
  {
    display: inline-block;
    min-width: 44px;
    text-align: center;
    font-variant-numeric: tabular-nums;
  }
  .etapas button
  {
    width: 24px;
  }
  .pilula
  {
    border-radius: var(--radius-pill);
    padding: 2px 10px;
    font-size: var(--font-size-ui);
    white-space: nowrap;
  }
  .no_ritmo
  {
    background: var(--verde-fundo);
    color: var(--verde);
    border-color: var(--verde);
  }
  .em_risco
  {
    background: var(--amarelo-fundo);
    color: var(--amarelo);
    border-color: var(--amarelo);
  }
  .atrasado
  {
    background: var(--vermelho-fundo);
    color: var(--vermelho);
    border-color: var(--vermelho);
  }
  .mexido
  {
    background: var(--amarelo-fundo);
  }
  .painel
  {
    font-size: var(--font-size-sm);
    font-style: italic;
  }
  .link
  {
    border: none;
    background: none;
    color: var(--azul);
    text-decoration: underline;
    cursor: var(--cursor-clique);
  }
  .dica
  {
    color: var(--suave);
    font-size: var(--font-size-label);
  }
</style>
