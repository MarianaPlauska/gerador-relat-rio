<script lang="ts">
  import { somarDias } from '@supervisao/core';
  import type { Dados } from '../armazenamento.ts';
  import { carregarGitMd } from '../correlacao/motorCorrelacao.ts';
  import { diasDaMatriz, slotsAtivos } from '../semana/matrizSemana.ts';
  import { Icon, Input } from '../ui/index.ts';
  import { fotosDoProjeto, leituraParaPlanejar } from '../visao.ts';
  import { calcularCustoInvisivel, CHAVE_CUSTO_HORA } from './custoInvisivel.ts';
  import { radarGargalo } from './gargaloPosCodigo.ts';
  import { detectarSilos, SILOS } from './silosConhecimento.ts';

  let { dados, projeto, semana, hoje }: { dados: Dados; projeto: string; semana: string; hoje: string } = $props();

  let aberto = $state(false);
  let custoTexto = $state(localStorage.getItem(CHAVE_CUSTO_HORA) ?? '');
  const custoHora = $derived(Math.max(0, Number(custoTexto.replace(',', '.')) || 0));

  function guardarCusto(valor: string)
  {
    custoTexto = valor;
    if (valor.trim()) localStorage.setItem(CHAVE_CUSTO_HORA, valor.trim());
    else localStorage.removeItem(CHAVE_CUSTO_HORA);
  }

  const cards = $derived(leituraParaPlanejar(dados, semana, somarDias(semana, 4), projeto).foto?.cards ?? []);
  const gov = $derived(dados.governancaSemanal?.[semana] ?? {});
  const pessoas = $derived(dados.pessoas.filter((p) => !p.removidaDaOrganizacao));

  const custo = $derived(calcularCustoInvisivel({
    custoHora,
    slots: slotsAtivos(gov.slotsDia),
    pessoas: pessoas.map((p) => ({ id: p.id, nome: p.nome, capacidadeHorasSemana: p.capacidadeHorasSemana ?? 40 })),
    dias: diasDaMatriz(semana, false),
    chamadosSemana: gov.intercorrencias?.length ?? 0,
    cards,
    gov,
  }));
  const silos = $derived(detectarSilos({ fotos: fotosDoProjeto(dados, projeto, true), gitMd: carregarGitMd(projeto), pessoas: dados.pessoas, hoje }));
  const gargalo = $derived(radarGargalo(cards, hoje));
  const reais = (n: number) => n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });
  const resumo = $derived([
    custoHora > 0 ? `${reais(custo.totalReais)} invisíveis` : '',
    silos.length ? `${silos.length} ${silos.length === 1 ? 'silo' : 'silos'}` : 'sem silos',
    gargalo.gargalo ? `represa em ${gargalo.colunas.find((c) => c.id === gargalo.gargalo)!.nome}` : 'sem represa',
  ].filter(Boolean).join(' · '));
</script>

<section class="radar" aria-label="Radar de inteligência">
  <button type="button" class="cabeca" aria-expanded={aberto} onclick={() => (aberto = !aberto)}>
    <span class="seta" class:recolhida={!aberto}><Icon name="chevron" /></span>
    <strong>Radar de inteligência</strong>
    <span class="resumo">{resumo}</span>
  </button>

  {#if aberto}
    <div class="leituras">
      <section aria-label="Custo invisível da semana">
        <h3>Custo invisível da semana</h3>
        <div class="custo-hora">
          <Input label="Custo-hora médio (R$)" type="number" min={0} step="any" value={custoTexto} aodigitar={guardarCusto} hint="Fica só neste navegador" />
        </div>
        {#if custoHora > 0}
          <p class="numero">{reais(custo.totalReais)} <span>em {custo.totalHoras.toLocaleString('pt-BR')} h</span></p>
          <ul>
            {#each custo.linhas as linha (linha.id)}
              <li><span>{linha.texto}</span><span class="valor">{reais(linha.reais)}</span></li>
            {/each}
          </ul>
        {/if}
      </section>

      <section aria-label="Silos de conhecimento">
        <h3>Silos de conhecimento</h3>
        {#if silos.length}
          <ul>
            {#each silos as silo (silo.modulo)}
              <li class="silo">
                <span><strong>{silo.modulo}</strong>: {silo.pessoa} com {silo.demandas} de {silo.totalDemandas} demandas ({Math.round(silo.concentracao * 100)}%)</span>
                <span class="mudo">{silo.sugestao}</span>
              </li>
            {/each}
          </ul>
        {:else}
          <p class="mudo">Nenhum módulo com {Math.round(SILOS.concentracao * 100)}% ou mais na mão de uma pessoa nos últimos {SILOS.janelaDias} dias.</p>
        {/if}
      </section>

      <section aria-label="Gargalo pós-código">
        <h3>Gargalo pós-código</h3>
        <p>{gargalo.leitura}</p>
        <ul>
          {#each gargalo.colunas as coluna (coluna.id)}
            <li class:represa={coluna.id === gargalo.gargalo}>
              <span>{coluna.nome}</span>
              <span class="valor">{coluna.cards} {coluna.cards === 1 ? 'card' : 'cards'}{coluna.mediaDias ? ` · ${coluna.mediaDias.toLocaleString('pt-BR')} d` : ''}</span>
            </li>
          {/each}
        </ul>
        {#if gargalo.foraDoMapa}<p class="mudo">{gargalo.foraDoMapa} sem etapa reconhecida ficaram fora.</p>{/if}
      </section>
    </div>
  {/if}
</section>

<style>
  .radar {
    border-top: 1px solid var(--color-line);
    color: var(--color-ink);
    font-family: var(--font-ui);
    font-size: var(--font-size-ui);
  }

  .cabeca {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-8);
    width: 100%;
    min-height: var(--size-control);
    padding: var(--space-8) 0;
    border: 0;
    background: none;
    color: inherit;
    font: inherit;
    text-align: left;
    cursor: pointer;
  }

  .seta { display: inline-flex; transition: transform 120ms; }
  .seta.recolhida { transform: rotate(-90deg); }

  .resumo, .mudo {
    color: var(--color-muted);
    font-size: var(--font-size-sm);
    font-variant-numeric: tabular-nums;
  }

  .leituras {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(16rem, 1fr));
    gap: var(--space-16) var(--space-24);
    padding-bottom: var(--space-12);
  }

  h3 {
    margin: 0 0 var(--space-8);
    font-family: var(--font-display);
    font-size: var(--font-size-ui);
  }

  p { margin: 0 0 var(--space-8); }

  .custo-hora { max-width: 12rem; margin-bottom: var(--space-8); }

  .numero {
    font-family: var(--font-display);
    font-size: var(--font-size-lg);
    font-variant-numeric: tabular-nums;
  }

  .numero span {
    color: var(--color-muted);
    font-family: var(--font-ui);
    font-size: var(--font-size-sm);
  }

  ul {
    display: grid;
    margin: 0;
    padding: 0;
    list-style: none;
    font-size: var(--font-size-sm);
  }

  li {
    display: flex;
    justify-content: space-between;
    gap: var(--space-12);
    padding: var(--space-4) 0;
    border-bottom: 1px solid var(--color-line);
  }

  li.silo { flex-direction: column; gap: var(--space-4); }

  li.represa { color: var(--color-warn); font-weight: 600; }

  .valor {
    flex-shrink: 0;
    text-align: right;
    font-variant-numeric: tabular-nums;
  }
</style>
