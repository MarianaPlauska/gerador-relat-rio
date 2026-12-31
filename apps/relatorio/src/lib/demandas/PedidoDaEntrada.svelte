<script lang="ts" module>
  export type ModoPedido = 'ver' | 'adiar' | 'recusar' | 'repetida';
</script>

<script lang="ts">
  import { somarDias, segundaDaSemana } from '@supervisao/core';
  import { Button, Icon, IconButton, Input, Select } from '#lib/ui/index.ts';
  import { ddmm } from '#lib/semana/organizarSemana.ts';
  import type { CamposDemanda } from './crudDemandas.ts';
  import type { Parecida, PedidoEntrada } from './entrada.ts';
  import { PRIORIDADES, sugerir, type PreparoSugestao } from './sugestao.ts';

  let {
    pedido,
    preparo,
    parecidas,
    pessoas,
    modo,
    leitura,
    variosProjetos,
    aomodo,
    aceitar,
    adiar,
    recusar,
    repetir,
  }: {
    pedido: PedidoEntrada;
    preparo: PreparoSugestao;
    parecidas: Parecida[];
    pessoas: { id: string; label: string }[];
    modo: ModoPedido | undefined;
    leitura: boolean;
    variosProjetos: boolean;
    aomodo: (modo: ModoPedido | undefined) => void;
    aceitar: (campos: CamposDemanda) => void;
    adiar: (ate: string) => void;
    recusar: (motivo: string) => void;
    repetir: (codigo: string) => void;
  } = $props();

  // só o que ela mexeu; o resto segue a sugestão
  let mudou = $state<{ titulo?: string; descricao?: string; modulo?: string; prioridade?: string; responsavel?: string; horas?: string; prazo?: string }>({});
  let ate = $state('');
  let motivo = $state('');
  let codigo = $state<string>();

  const doAvant = $derived(!!pedido.cardAvant);
  const numero = (texto: string) =>
  {
    const n = Number(texto.replace(',', '.'));
    return texto.trim() && Number.isFinite(n) && n > 0 ? n : undefined;
  };
  const titulo = $derived(mudou.titulo ?? pedido.titulo);
  const descricao = $derived(mudou.descricao ?? pedido.descricao ?? '');
  const horasEscolhidas = $derived(mudou.horas !== undefined ? numero(mudou.horas) : pedido.horas);
  const sugestao = $derived(sugerir(preparo, {
    titulo, descricao, projeto: pedido.projeto,
    modulo: mudou.modulo ?? pedido.modulo,
    prioridade: mudou.prioridade ?? pedido.prioridade,
    responsavel: mudou.responsavel ?? pedido.responsavel,
    horas: horasEscolhidas,
    prazo: mudou.prazo ?? pedido.prazo,
  }));
  const prazo = $derived(mudou.prazo ?? pedido.prazo ?? sugestao.prazo);
  const proximaSegunda = $derived(somarDias(segundaDaSemana(preparo.hoje), 7));

  const nome = (id: string) => pessoas.find((p) => p.id === id)?.label ?? preparo.pessoas.get(id)?.nome ?? id;
  const horasBr = (n: number) => `${n.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}h`;
  const dataBr = (iso: string) => iso.split('-').reverse().join('/');
  const idade = $derived.by(() =>
  {
    const dias = Math.round((Date.parse(preparo.hoje) - Date.parse(pedido.chegouEm.slice(0, 10))) / 86_400_000);
    return dias <= 0 ? 'hoje' : dias === 1 ? 'ontem' : `há ${dias} dias`;
  });
  const meta = $derived([
    pedido.cardAvant ? `${pedido.cardAvant}, novo no AVANT` : pedido.origem,
    pedido.de ? `de ${pedido.de}` : '',
    variosProjetos ? pedido.projeto : '',
    idade,
  ].filter(Boolean).join(', '));
  const resumo = $derived([sugestao.responsavel ? nome(sugestao.responsavel) : 'sem responsável', horasBr(sugestao.horas), prazo ? `para ${ddmm(prazo)}` : 'sem prazo'].join(', '));
  const completoNoAvant = $derived(doAvant && !!pedido.responsavel && !!pedido.prazo);

  const opcoesModulo = $derived([...new Set([...(preparo.equipes.get(pedido.projeto)?.sistemas.keys() ?? []), sugestao.modulo])].filter(Boolean).sort((a, b) => a.localeCompare(b)));
  const opcoesPrioridade = $derived([...new Set([...PRIORIDADES, sugestao.prioridade])].filter(Boolean));

  const alternar = (novo: ModoPedido) => aomodo(modo === novo ? undefined : novo);

  function confirmarAceite()
  {
    aceitar({
      titulo: titulo.trim() || pedido.titulo,
      descricao,
      modulo: sugestao.modulo,
      prioridade: sugestao.prioridade,
      responsavel: sugestao.responsavel || undefined,
      horasNominais: sugestao.horas,
      prazo: prazo || undefined,
    });
  }

  function enviar(evento: SubmitEvent)
  {
    evento.preventDefault();
    if (modo === 'ver') confirmarAceite();
    else if (modo === 'adiar') adiar(ate || proximaSegunda);
    else if (modo === 'recusar') recusar(motivo);
    else if (modo === 'repetida') repetir(codigo ?? parecidas[0]?.codigo ?? '');
  }
</script>

<li class:aberto={!!modo}>
  <div class="linha">
    <button type="button" class="texto" data-primitive aria-expanded={modo === 'ver'} onclick={() => alternar('ver')}>
      <span class="titulo">{pedido.titulo}</span>
      <span class="meta">{meta}</span>
      {#if parecidas[0]}<span class="parece">Parece com {parecidas[0].codigo}, {parecidas[0].titulo}</span>{/if}
    </button>
    <p class="resumo"><span>{completoNoAvant ? 'No AVANT' : 'Sugestão'}</span>{resumo}</p>
    {#if !leitura}
      <div class="acoes">
        <IconButton label="Aceitar {pedido.titulo}" variant="ghost" onclick={confirmarAceite}>{#snippet icon()}<Icon name="check" />{/snippet}</IconButton>
        <IconButton label="Adiar" variant="ghost" expanded={modo === 'adiar'} onclick={() => alternar('adiar')}>{#snippet icon()}<Icon name="calendar" />{/snippet}</IconButton>
        <IconButton label="Marcar como repetido" variant="ghost" expanded={modo === 'repetida'} onclick={() => alternar('repetida')}>{#snippet icon()}<Icon name="copy" />{/snippet}</IconButton>
        <IconButton label="Recusar" variant="ghost" expanded={modo === 'recusar'} onclick={() => alternar('recusar')}>{#snippet icon()}<Icon name="close" />{/snippet}</IconButton>
      </div>
    {/if}
  </div>

  {#if modo}
    <form class="painel" onsubmit={enviar}>
      {#if modo === 'ver'}
        {#if doAvant}
          {#if descricao}<p class="descricao">{descricao}</p>{/if}
          <p>
            {pedido.prazo ? `Prazo no AVANT: ${dataBr(pedido.prazo)}.` : 'Está sem prazo no AVANT.'}
            {#if !pedido.prazo && sugestao.prazo}Sugestão: {dataBr(sugestao.prazo)}. {sugestao.prazoPorque}.{/if}
          </p>
        {:else}
          <Input label="Título" value={titulo} aodigitar={(v) => (mudou.titulo = v)} />
          <label class="area">
            <span>Descrição</span>
            <textarea rows="3" value={descricao} oninput={(e) => (mudou.descricao = e.currentTarget.value)}></textarea>
          </label>
          <div class="campos">
            <Select label="Prioridade" value={sugestao.prioridade} aomudar={(v) => (mudou.prioridade = v)} options={[{ id: '', label: 'Sem prioridade' }, ...opcoesPrioridade.map((p) => ({ id: p, label: p }))]} />
            {#if opcoesModulo.length}
              <Select label="Módulo" value={sugestao.modulo} aomudar={(v) => (mudou.modulo = v)} options={[{ id: '', label: 'Sem módulo' }, ...opcoesModulo.map((m) => ({ id: m, label: m }))]} />
            {:else}
              <Input label="Módulo" value={sugestao.modulo} aodigitar={(v) => (mudou.modulo = v)} />
            {/if}
            <Select label="Responsável" value={sugestao.responsavel} aomudar={(v) => (mudou.responsavel = v)} options={[{ id: '', label: 'Sem responsável' }, ...pessoas]} hint={sugestao.responsavelPorque} />
            <Input label="Horas" type="number" min={0.5} step={0.5} value={mudou.horas ?? String(sugestao.horas)} aodigitar={(v) => (mudou.horas = v)} hint={sugestao.horasPorque} />
            <Input label="Prazo" type="date" value={prazo} aodigitar={(v) => (mudou.prazo = v)} hint={mudou.prazo === undefined || mudou.prazo === sugestao.prazo ? sugestao.prazoPorque : sugestao.prazo ? `A sugestão era ${dataBr(sugestao.prazo)}` : ''} />
          </div>
          {#if sugestao.citado && sugestao.citado !== prazo}
            <p>O pedido fala em {dataBr(sugestao.citado)}. <button type="button" class="link" data-primitive onclick={() => (mudou.prazo = sugestao.citado)}>Usar essa data</button></p>
          {/if}
        {/if}
        {#if sugestao.alerta}<p class="alerta">{sugestao.alerta}.</p>{/if}
        {#if !leitura}<div><Button variant="primary" type="submit">{doAvant ? 'Aceitar' : 'Aceitar e criar demanda'}</Button></div>{/if}
      {:else if modo === 'adiar'}
        <div class="curto">
          <Input label="Volta para a entrada em" type="date" min={somarDias(preparo.hoje, 1)} value={ate || proximaSegunda} aodigitar={(v) => (ate = v)} />
          <Button variant="primary" type="submit">Adiar</Button>
        </div>
      {:else if modo === 'recusar'}
        <div class="curto">
          <Input label="Motivo, se quiser guardar" bind:value={motivo} placeholder="Fora do escopo, já resolvido por telefone" />
          <Button variant="primary" type="submit">Recusar</Button>
        </div>
      {:else}
        {#if parecidas.length}
          <fieldset>
            <legend>Já existe como</legend>
            {#each parecidas as p, i (p.codigo)}
              <label class="opcao">
                <input type="radio" name="parecida-{pedido.id}" checked={codigo === undefined ? i === 0 : codigo === p.codigo} onchange={() => (codigo = p.codigo)} />
                <span>{p.codigo}, {p.titulo} <small>{p.porque}{p.concluida ? ', concluída' : ''}</small></span>
              </label>
            {/each}
          </fieldset>
        {/if}
        <div class="curto">
          <Input label={parecidas.length ? 'Ou outro código' : 'Código da demanda que já existe'} value={parecidas.some((p) => p.codigo === codigo) ? '' : codigo ?? ''} aodigitar={(v) => (codigo = v || undefined)} placeholder="DEV-120" />
          <Button variant="primary" type="submit" disabled={!codigo && !parecidas.length}>Marcar como repetido</Button>
        </div>
      {/if}
      {#if doAvant && modo !== 'ver'}
        <p>{pedido.cardAvant} continua aberta no AVANT. Aqui ela só sai do plano da semana.</p>
      {/if}
    </form>
  {/if}
</li>

<style>
  li { border-bottom: 1px solid var(--color-line); }

  .linha
  {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 17rem) auto;
    align-items: center;
    gap: var(--space-16);
    padding: var(--space-8) 0;
  }

  .texto
  {
    display: grid;
    gap: var(--space-4);
    min-height: var(--space-40);
    padding: var(--space-4) 0;
    border: 0;
    border-radius: var(--radius-none);
    background: transparent;
    color: var(--color-ink);
    font-family: var(--font-ui);
    font-size: var(--font-size-label);
    text-align: left;
    cursor: pointer;
  }

  .texto:hover .titulo { color: var(--color-accent); }

  .texto:focus-visible
  {
    outline: 2px solid var(--color-accent);
    outline-offset: 2px;
  }

  .titulo { font-weight: 600; overflow-wrap: anywhere; }
  .meta { color: var(--color-muted); }
  .parece { color: var(--color-warn); overflow-wrap: anywhere; }

  p
  {
    margin: 0;
    max-width: 72ch;
    color: var(--color-muted);
    font-family: var(--font-ui);
    font-size: var(--font-size-label);
    line-height: 1.5;
  }

  .resumo
  {
    display: grid;
    color: var(--color-ink);
    font-variant-numeric: tabular-nums;
  }

  .resumo span { color: var(--color-muted); }
  .descricao { color: var(--color-ink); white-space: pre-wrap; overflow-wrap: anywhere; }
  .alerta { color: var(--color-warn); }

  .acoes
  {
    display: flex;
    gap: var(--space-4);
  }

  .painel
  {
    display: grid;
    gap: var(--space-12);
    max-width: 880px;
    padding: var(--space-4) 0 var(--space-24);
  }

  .campos
  {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(13rem, 1fr));
    align-items: start;
    gap: var(--space-12);
  }

  .curto
  {
    display: grid;
    grid-template-columns: minmax(0, 22rem) auto;
    align-items: end;
    justify-content: start;
    gap: var(--space-12);
  }

  .area
  {
    display: grid;
    gap: var(--space-4);
    color: var(--color-muted);
    font-family: var(--font-ui);
    font-size: var(--font-size-label);
    font-weight: 600;
  }

  textarea
  {
    padding: var(--space-8) var(--space-12);
    resize: vertical;
    border: 1px solid var(--color-line-strong);
    border-radius: var(--radius-control);
    background: var(--color-field);
    color: var(--color-ink);
    font-family: var(--font-ui);
    font-size: var(--font-size-ui);
    line-height: 1.5;
  }

  fieldset
  {
    display: grid;
    gap: var(--space-4);
    margin: 0;
    padding: 0;
    border: 0;
  }

  legend
  {
    padding: 0;
    color: var(--color-muted);
    font-family: var(--font-ui);
    font-size: var(--font-size-label);
    font-weight: 600;
  }

  .opcao
  {
    display: flex;
    align-items: center;
    gap: var(--space-8);
    min-height: var(--space-32);
    color: var(--color-ink);
    font-family: var(--font-ui);
    font-size: var(--font-size-label);
  }

  .opcao small { color: var(--color-muted); font-size: var(--font-size-label); }

  .link
  {
    padding: 0;
    border: 0;
    background: transparent;
    color: var(--color-accent);
    font-family: var(--font-ui);
    font-size: var(--font-size-label);
    text-decoration: underline;
    cursor: pointer;
  }

  @media (width <= 900px)
  {
    .linha { grid-template-columns: minmax(0, 1fr) auto; gap: var(--space-4) var(--space-16); }
    .texto { grid-column: 1 / -1; }
    .resumo { display: block; }
    .resumo span::after { content: ': '; }
  }

  @media (width <= 640px)
  {
    .linha { grid-template-columns: minmax(0, 1fr); }
    .acoes { gap: var(--space-8); }
    .acoes :global(button) { width: var(--space-40); height: var(--space-40); }
    .curto { grid-template-columns: minmax(0, 1fr); }
    .opcao { min-height: var(--space-40); }
    .link { min-height: var(--space-40); }
  }
</style>
