<script lang="ts">
  import SimboloOrbis from '#lib/brand/SimboloOrbis.svelte';
  import Badge from '#lib/ui/Badge.svelte';
  import Button from '#lib/ui/Button.svelte';
  import Drawer from '#lib/ui/Drawer.svelte';
  import Field from '#lib/ui/Field.svelte';
  import IconButton from '#lib/ui/IconButton.svelte';
  import InputGroup from '#lib/ui/InputGroup.svelte';
  import MetricCard from '#lib/ui/MetricCard.svelte';
  import ProgressBar from '#lib/ui/ProgressBar.svelte';
  import Surface from '#lib/ui/Surface.svelte';
  import Tabs from '#lib/ui/Tabs.svelte';

  type Variante = 'trajetoria' | 'eclipse' | 'reticulo';

  const opcoes: {
    id: Variante;
    indice: string;
    nome: string;
    conceito: string;
    criterio: string;
  }[] = [
    {
      id: 'trajetoria',
      indice: '01',
      nome: 'Trajetória',
      conceito: 'A órbita existe, mas não é fechada. Os intervalos representam passagem, leitura e continuidade.',
      criterio: 'Mais dinâmica e distintiva no header.',
    },
    {
      id: 'eclipse',
      indice: '02',
      nome: 'Eclipse',
      conceito: 'Uma elipse inclinada cruza um eixo de precisão. A forma comunica sistema, movimento e controle.',
      criterio: 'Mais editorial e elegante no login.',
    },
    {
      id: 'reticulo',
      indice: '03',
      nome: 'Retículo',
      conceito: 'Arcos segmentados formam coordenadas ao redor de um núcleo quadrado, como uma mira de telemetria.',
      criterio: 'Mais técnica e legível em 16 px.',
    },
  ];

  const temas = [
    {
      id: 'escuro',
      nome: 'Modo escuro',
      marca: '#66B982',
      sobreMarca: '#0A0C0F',
      contraste: '8,23:1',
      nivel: 'AAA',
      superficies: [
        { nome: 'Canvas', valor: '#0A0C0F' },
        { nome: 'Painel', valor: '#111419' },
        { nome: 'Elevada', valor: '#191D24' },
        { nome: 'Hover', valor: '#222731' },
      ],
    },
    {
      id: 'claro',
      nome: 'Modo claro',
      marca: '#236A43',
      sobreMarca: '#FFFFFF',
      contraste: '6,53:1',
      nivel: 'AA',
      superficies: [
        { nome: 'Canvas', valor: '#F5F6F8' },
        { nome: 'Painel', valor: '#FFFFFF' },
        { nome: 'Elevada', valor: '#F0F2F5' },
        { nome: 'Hover', valor: '#E7EAF0' },
      ],
    },
  ] as const;

  const tipos = [
    { classe: 'display-xl', nome: 'Display 56', uso: 'Login e manifesto', texto: 'Clareza em órbita' },
    { classe: 'display-lg', nome: 'Display 36', uso: 'Seção principal', texto: 'Posição, período, desvio.' },
    { classe: 'titulo', nome: 'UI 20', uso: 'Título de tela', texto: 'Diário do painel' },
    { classe: 'corpo', nome: 'UI 14', uso: 'Leitura e controles', texto: 'Acompanhe o trabalho sem perder o contexto operacional.' },
    { classe: 'mono', nome: 'Mono 12', uso: 'IDs, datas e métricas', texto: 'KITU  ·  DEV-345  ·  23/11  ·  08:42' },
  ];

  let selecionada = $state<Variante>('reticulo');
  let abaKit = $state('operacao');
  let entradaKit = $state('');
  let campoKit = $state('KITU');
  let gavetaKit = $state(false);
  const opcaoAtual = $derived(opcoes.find((opcao) => opcao.id === selecionada)!);
</script>

<svelte:head>
  <title>Guia de marca — OrbisOS</title>
</svelte:head>

<main class="brandbook">
  <header class="abertura">
    <span class="capitulo maquina">OrbisOS / Brandbook 01</span>
    <div>
      <h1>Uma identidade para<br />sistemas em movimento.</h1>
      <p>Grafites neutros, assinatura esmeralda e geometria orbital própria. Retículo é a marca oficial; as demais direções permanecem como registro do processo.</p>
    </div>
    <div class="assinatura">
      <SimboloOrbis variante={selecionada} tamanho={48} />
      <span class="wordmark"><b>Orbis</b><i>OS</i></span>
    </div>
  </header>

  <section class="secao">
    <div class="secao-cabecalho">
      <span class="numero maquina">01</span>
      <div>
        <h2>Símbolo</h2>
        <p>Três direções construídas em SVG puro, com traço de 2 unidades no grid de 64. Todas preservam núcleo, trajetória e ponto de leitura sem reproduzir o símbolo ⊙.</p>
      </div>
    </div>

    <div class="opcoes">
      {#each opcoes as opcao (opcao.id)}
        <article class="opcao" class:selecionada={selecionada === opcao.id}>
          <button type="button" class="escolher" onclick={() => (selecionada = opcao.id)} aria-pressed={selecionada === opcao.id}>
            <span class="opcao-indice maquina">{opcao.indice}</span>
            <span class="simbolo-grande"><SimboloOrbis variante={opcao.id} tamanho={112} titulo={`Símbolo ${opcao.nome}`} /></span>
            <span class="opcao-nome">{opcao.nome}{#if opcao.id === 'reticulo'} <i class="oficial">oficial</i>{/if}</span>
          </button>
          <p>{opcao.conceito}</p>
          <small>{opcao.criterio}</small>
          <div class="escalas" aria-label={`${opcao.nome} em três tamanhos`}>
            <span><SimboloOrbis variante={opcao.id} tamanho={48} /><i>48</i></span>
            <span><SimboloOrbis variante={opcao.id} tamanho={20} /><i>20</i></span>
            <span class="favicon"><SimboloOrbis variante={opcao.id} tamanho={16} /><i>16</i></span>
          </div>
        </article>
      {/each}
    </div>

    <div class="lockup">
      <div class="lockup-marca">
        <SimboloOrbis variante={selecionada} tamanho={40} />
        <span class="wordmark grande"><b>Orbis</b><i>OS</i></span>
      </div>
      <div>
        <span class="maquina">{selecionada === 'reticulo' ? 'Marca oficial' : 'Estudo alternativo'}</span>
        <strong>{opcaoAtual.nome}</strong>
        <p>{opcaoAtual.criterio}</p>
      </div>
    </div>
  </section>

  <section class="secao">
    <div class="secao-cabecalho">
      <span class="numero maquina">02</span>
      <div>
        <h2>Esmeralda sobre neutros profundos</h2>
        <p>A assinatura identifica ação, foco e posição ativa. A profundidade continua vindo da luminância das superfícies, sem preto absoluto ou branco estourado.</p>
      </div>
    </div>

    <div class="temas">
      {#each temas as tema (tema.id)}
        <article class="tema tema-{tema.id}">
          <header>
            <div>
              <span class="maquina">{tema.nome}</span>
              <h3>Assinatura <code>{tema.marca}</code></h3>
            </div>
            <SimboloOrbis variante="reticulo" tamanho={40} />
          </header>
          <div class="escala-cores">
            {#each tema.superficies as cor (cor.nome)}
              <div class="cor">
                <span class="amostra" style:background={cor.valor}></span>
                <strong>{cor.nome}</strong>
                <code>{cor.valor}</code>
              </div>
            {/each}
          </div>
          <div class="assinatura-componentes">
            <button style:background={tema.marca} style:color={tema.sobreMarca} style:border-color={tema.marca}>Guardar no projeto</button>
            <span class="foco-demo" style:border-color={tema.marca}>Campo em foco</span>
            <a href="#componentes">Link operacional</a>
            <small>Contraste do CTA <b>{tema.contraste}</b> · WCAG {tema.nivel}</small>
          </div>
        </article>
      {/each}
    </div>

    <div class="regras-cor">
      <div>
        <span class="amostra-texto assinatura-cor">Aa</span>
        <b>Assinatura</b>
        <code>foco · ação · seleção</code>
      </div>
      <div>
        <span class="amostra-texto primario">Aa</span>
        <b>Texto primário</b>
        <code>#D8DCE3 / #1B1F27</code>
      </div>
      <div>
        <span class="amostra-texto secundario">Aa</span>
        <b>Texto secundário</b>
        <code>#A9B0BC / #4D5563</code>
      </div>
      <div class="status">
        <span><i class="ponto ok"></i> Operando</span>
        <span><i class="ponto alerta"></i> Atenção</span>
        <span><i class="ponto erro"></i> Erro</span>
        <small>Verde, âmbar e vermelho continuam restritos a estados reais.</small>
      </div>
    </div>
  </section>

  <section class="secao">
    <div class="secao-cabecalho">
      <span class="numero maquina">03</span>
      <div>
        <h2>Sistema tipográfico</h2>
        <p>Space Grotesk dá voz à marca e aos números de alta leitura. IBM Plex Sans mantém a interface precisa. IBM Plex Mono identifica dados técnicos.</p>
      </div>
    </div>

    <div class="tipos">
      {#each tipos as tipo (tipo.nome)}
        <div class="tipo">
          <div><b>{tipo.nome}</b><span>{tipo.uso}</span></div>
          <p class={tipo.classe}>{tipo.texto}</p>
        </div>
      {/each}
    </div>
    <div class="wordmark-regra">
      <span class="wordmark gigante"><b>Orbis</b><i>OS</i></span>
      <p><b>Orbis</b> em 600; <b>OS</b> em 400 com +0,02 em. O Retículo recebe a cor de assinatura; o wordmark preserva contraste tipográfico e legibilidade.</p>
    </div>
  </section>

  <section class="secao">
    <div class="secao-cabecalho">
      <span class="numero maquina">04</span>
      <div>
        <h2>Iconografia e grafismo</h2>
        <p>Ícones de 20 px, traço de 1,5 px, terminais arredondados e sem caracteres Unicode como ▸ ou ▾. Setas e estados são sempre desenhados.</p>
      </div>
    </div>

    <div class="linguagem">
      <div class="icones">
        <span>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6" /></svg>
          Avançar
        </span>
        <span>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M4 12h10M4 17h16" /></svg>
          Lista
        </span>
        <span>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12m0 0 4-4m-4 4-4-4M5 19h14" /></svg>
          Capturar
        </span>
        <span>
          <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8" /><path d="M8.5 12.5 11 15l5-6" /></svg>
          Concluído
        </span>
      </div>

      <div class="textura">
        <div class="coordenadas">
          <span class="maquina">X 032</span>
          <span class="maquina">Y 018</span>
        </div>
        <div class="arco" aria-hidden="true"></div>
        <p>Grade de coordenadas a 4% de opacidade e um arco matemático isolado. Uso permitido somente em áreas de marca, nunca atrás de formulários ou dados.</p>
      </div>
    </div>
  </section>

  <section class="secao componentes" id="componentes">
    <div class="secao-cabecalho">
      <span class="numero maquina">05</span>
      <div>
        <h2>Componentes de referência</h2>
        <p>Estados completos, ritmo tátil e componentes reais do produto — sem amostras cenográficas.</p>
      </div>
    </div>
    <div class="kit-real">
      <div class="kit-botoes">
        <Button variant="primary">Guardar no projeto</Button>
        <Button>Emitir PDF</Button>
        <Button variant="ghost">Cancelar</Button>
        <Button variant="primary" disabled>Guardar no projeto</Button>
        <IconButton label="Adicionar" onclick={() => undefined}>
          {#snippet icon()}
            <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 4v12M4 10h12" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" /></svg>
          {/snippet}
        </IconButton>
        <Button variant="secondary" onclick={() => (gavetaKit = true)}>Abrir drawer</Button>
      </div>
      <Field label="Projeto ativo" hint="Usado no diário e na barra de status.">
        <input class="ui-control" bind:value={campoKit} />
      </Field>
      <InputGroup bind:value={entradaKit} placeholder="Novo projeto" label="Novo projeto" actionLabel="Criar projeto" disabled={!entradaKit.trim()} onaction={() => (entradaKit = '')} />
      <Tabs bind:value={abaKit} items={[{ id: 'operacao', label: 'Operação', count: 4 }, { id: 'historico', label: 'Histórico', count: 12 }, { id: 'telemetria', label: 'Telemetria' }]} />
      <ProgressBar value={68} label="Progresso de referência" />
      <div class="kit-metricas">
        <MetricCard label="Carga da equipe" value="72%" progress={72} detail="28h de 40h comprometidas" interactive />
        <MetricCard label="Conferência" value="5/7" progress={71} tone="warning" detail="2 arquivos aguardando contexto" interactive />
      </div>
      <Surface interactive>
        <div class="kit-superficie">
          <strong>Superfície interativa</strong>
          <span>Hover sobe 1px e reforça a borda — sem glow.</span>
        </div>
      </Surface>
      <div class="kit-badges">
        <Badge dot tone="brand">Em leitura</Badge>
        <Badge dot tone="success">Sincronizado</Badge>
        <Badge dot tone="warning">Atenção</Badge>
        <Badge dot tone="danger">Desvio</Badge>
      </div>
    </div>
  </section>
</main>

<Drawer bind:open={gavetaKit} title="Drawer de referência">
  <p>Contexto do projeto, equipe e regras entram neste painel — nunca como coluna permanente.</p>
</Drawer>

<style>
  :global(body)
  {
    --orb-black: var(--color-ink);
    --orb-canvas: var(--color-ink);
    --orb-panel: var(--color-ink);
    --orb-raised: var(--color-ink);
    --orb-hover: var(--color-ink);
    --orb-light: var(--color-line);
    --orb-brand: var(--color-ok);
  }
  .brandbook
  {
    max-width: 1440px;
    padding: 0;
    background: var(--orb-canvas);
    color: var(--orb-light);
  }
  .abertura
  {
    min-height: min(680px, calc(100vh - 68px));
    padding: clamp(32px, 6vw, 88px);
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-content: space-between;
    gap: 48px;
    background: linear-gradient(color-mix(in oklch, var(--color-ink) 8%, transparent) 1px, transparent 1px),
      linear-gradient(90deg, color-mix(in oklch, var(--color-ink) 8%, transparent) 1px, transparent 1px),
      radial-gradient(circle at 82% 18%, var(--ok-fundo), transparent 28%),
      var(--orb-black);
    background-size: 48px 48px, 48px 48px, auto, auto;
    border-bottom: 1px solid color-mix(in oklch, var(--color-ink) 10%, transparent);
  }
  .capitulo
  {
    grid-column: 1 / -1;
    color: var(--color-muted);
    font-size: var(--font-size-sm);
  }
  .abertura > div:nth-child(2)
  {
    align-self: end;
  }
  .abertura h1
  {
    max-width: 13ch;
    margin: 0 0 24px;
    font-family: var(--font-display);
    font-size: clamp(3rem, 7vw, 6.5rem);
    font-weight: 500;
    line-height: 0.96;
    letter-spacing: -0.06em;
  }
  .abertura p
  {
    max-width: 58ch;
    margin: 0;
    color: var(--color-muted);
    font-size: var(--font-size-md);
  }
  .assinatura
  {
    align-self: end;
    display: flex;
    align-items: center;
    gap: 16px;
  }
  .assinatura :global(.simbolo)
  {
    color: var(--orb-brand);
  }
  .wordmark
  {
    font-family: var(--font-display);
    font-size: var(--font-size-lg);
    letter-spacing: -0.035em;
    white-space: nowrap;
  }
  .wordmark b
  {
    font-weight: 600;
  }
  .wordmark i
  {
    margin-left: 0.08em;
    font-style: normal;
    font-weight: 400;
    letter-spacing: 0.02em;
  }
  .wordmark.grande
  {
    font-size: var(--font-size-lg);
  }
  .wordmark.gigante
  {
    font-size: clamp(3rem, 8vw, 7rem);
  }
  .secao
  {
    padding: clamp(40px, 6vw, 88px);
    border-bottom: 1px solid color-mix(in oklch, var(--color-ink) 8%, transparent);
  }
  .secao-cabecalho
  {
    display: grid;
    grid-template-columns: 48px minmax(0, 660px);
    gap: 24px;
    margin-bottom: 40px;
  }
  .numero
  {
    color: var(--color-ink);
    font-size: var(--font-size-sm);
  }
  .secao h2
  {
    margin: 0 0 8px;
    font-family: var(--font-display);
    font-size: clamp(1.75rem, 3vw, 2.75rem);
    font-weight: 500;
    letter-spacing: -0.035em;
  }
  .secao-cabecalho p
  {
    margin: 0;
    color: var(--color-muted);
  }
  .opcoes
  {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 24px;
  }
  .opcao
  {
    display: grid;
    grid-template-rows: auto auto auto 1fr;
    gap: 14px;
    padding: 20px 0 0;
    background: transparent;
    border: none;
    border-top: 1px solid color-mix(in oklch, var(--color-ink) 12%, transparent);
    transition: border-color 160ms;
  }
  .opcao:hover
  {
    background: transparent;
    border-color: color-mix(in oklch, var(--color-ink) 28%, transparent);
  }
  .opcao.selecionada
  {
    border-top: 2px solid var(--orb-brand);
    box-shadow: none;
  }
  .opcao.selecionada :global(.simbolo)
  {
    color: var(--orb-brand);
  }
  .escolher
  {
    width: 100%;
    padding: 0;
    display: grid;
    grid-template-columns: auto 1fr;
    gap: 8px;
    background: transparent;
    border: none;
    color: inherit;
    text-align: left;
  }
  .escolher:hover:not(:disabled)
  {
    background: transparent;
    border: none;
  }
  .opcao-indice
  {
    color: var(--color-ink);
    font-size: var(--font-size-2xs);
  }
  .simbolo-grande
  {
    grid-column: 1 / -1;
    min-height: 160px;
    display: grid;
    place-items: center;
  }
  .opcao-nome
  {
    grid-column: 1 / -1;
    font-family: var(--font-display);
    font-size: var(--font-size-lg);
    font-weight: 600;
  }
  .oficial
  {
    display: inline-block;
    margin-left: 6px;
    padding: 2px 5px;
    border: 1px solid var(--ok-fundo);
    border-radius: var(--radius-pill);
    color: var(--orb-brand);
    font-family: var(--fonte-mono);
    font-size: var(--font-size-2xs);
    font-style: normal;
    font-weight: 400;
    letter-spacing: 0.04em;
    vertical-align: middle;
  }
  .opcao p
  {
    margin: 0;
    color: var(--color-muted);
    font-size: var(--font-size-label);
  }
  .opcao small
  {
    color: var(--color-muted);
  }
  .escalas
  {
    align-self: end;
    min-height: 80px;
    display: flex;
    align-items: end;
    gap: 24px;
    padding-top: 16px;
    border-top: 1px solid color-mix(in oklch, var(--color-ink) 8%, transparent);
  }
  .escalas span
  {
    display: grid;
    justify-items: center;
    gap: 6px;
  }
  .escalas i
  {
    color: var(--color-ink);
    font-family: var(--fonte-mono);
    font-size: var(--font-size-2xs);
    font-style: normal;
  }
  .favicon
  {
    padding: 8px;
    background: var(--color-surface);
    color: var(--color-ink);
  }
  .lockup
  {
    margin-top: 40px;
    padding: 28px 0;
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 24px;
    background: transparent;
    color: var(--orb-light);
    border-top: 1px solid color-mix(in oklch, var(--color-ink) 10%, transparent);
    border-bottom: 1px solid color-mix(in oklch, var(--color-ink) 10%, transparent);
  }
  .lockup-marca
  {
    display: flex;
    align-items: center;
    gap: 14px;
  }
  .lockup-marca :global(.simbolo)
  {
    color: var(--orb-brand);
  }
  .lockup > div:last-child
  {
    display: grid;
    justify-items: end;
  }
  .lockup .maquina
  {
    font-size: var(--font-size-2xs);
    opacity: 0.58;
  }
  .lockup strong
  {
    font-family: var(--font-display);
    font-size: var(--font-size-lg);
  }
  .lockup p
  {
    margin: 0;
    font-size: var(--font-size-sm);
  }
  .temas
  {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: clamp(24px, 4vw, 56px);
  }
  .tema
  {
    padding: 24px 0 0;
    border: none;
    border-top: 1px solid color-mix(in oklch, var(--color-ink) 16%, transparent);
    background: transparent;
    color: var(--color-line);
  }
  .tema-claro
  {
    padding: 24px;
    border-top-color: color-mix(in oklch, var(--color-ink) 16%, transparent);
    background: var(--color-surface);
    color: var(--color-ink);
  }
  .tema > header
  {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
    margin-bottom: 20px;
  }
  .tema > header div
  {
    display: grid;
    gap: 3px;
  }
  .tema > header h3
  {
    margin: 0;
    color: inherit;
    font-family: var(--font-display);
    font-size: var(--font-size-md);
  }
  .tema > header :global(.simbolo)
  {
    color: var(--color-ok);
  }
  .tema-claro > header :global(.simbolo)
  {
    color: var(--color-ok);
  }
  .tema-claro code
  {
    color: var(--color-ink);
  }
  .escala-cores
  {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 8px;
  }
  .cor
  {
    display: grid;
    gap: 4px;
    padding: 0;
  }
  .amostra
  {
    height: 88px;
    margin: 0 0 8px;
    border: 1px solid color-mix(in oklch, var(--color-ink) 8%, transparent);
  }
  .assinatura-componentes
  {
    margin-top: 16px;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 10px;
  }
  .assinatura-componentes button
  {
    min-height: 38px;
    font-weight: 600;
  }
  .foco-demo
  {
    min-height: 38px;
    padding: 8px 10px;
    display: inline-flex;
    align-items: center;
    border: 1px solid;
    border-radius: var(--radius-control);
    box-shadow: var(--shadow-focus);
    font-size: var(--font-size-ui);
  }
  .tema-claro .foco-demo
  {
    box-shadow: var(--shadow-focus);
  }
  .assinatura-componentes a
  {
    color: var(--color-ok);
    font-size: var(--font-size-ui);
    font-weight: 500;
    text-decoration: none;
  }
  .tema-claro .assinatura-componentes a
  {
    color: var(--color-ok);
  }
  .assinatura-componentes small
  {
    flex-basis: 100%;
    color: var(--color-muted);
    font-family: var(--fonte-mono);
    font-size: var(--font-size-2xs);
  }
  .tema-claro .assinatura-componentes small
  {
    color: var(--color-ink);
  }
  code
  {
    color: var(--color-muted);
    font-family: var(--fonte-mono);
    font-size: var(--font-size-2xs);
  }
  .regras-cor
  {
    margin-top: 48px;
    display: grid;
    grid-template-columns: repeat(3, 1fr) 1.5fr;
    gap: clamp(20px, 4vw, 48px);
    background: transparent;
    border-top: 1px solid color-mix(in oklch, var(--color-ink) 10%, transparent);
  }
  .regras-cor > div
  {
    padding: 24px 0 0;
    display: grid;
    gap: 6px;
    background: transparent;
  }
  .amostra-texto
  {
    font-family: var(--font-display);
    font-size: var(--font-size-lg);
  }
  .assinatura-cor { color: var(--orb-brand); }
  .primario { color: var(--color-line); }
  .secundario { color: var(--color-muted); }
  .status span
  {
    display: flex;
    align-items: center;
    gap: 8px;
    color: var(--color-muted);
    font-size: var(--font-size-sm);
  }
  .status small
  {
    margin-top: 6px;
    color: var(--color-ink);
  }
  .ponto
  {
    width: 6px;
    height: 6px;
    border-radius: var(--radius-dot);
  }
  .ponto.ok { background: var(--color-ok); }
  .ponto.alerta { background: var(--color-accent); }
  .ponto.erro { background: var(--color-danger); }
  .tipos
  {
    border-top: 1px solid color-mix(in oklch, var(--color-ink) 10%, transparent);
  }
  .tipo
  {
    padding: 24px 0;
    display: grid;
    grid-template-columns: 160px minmax(0, 1fr);
    align-items: baseline;
    gap: 24px;
    border-bottom: 1px solid color-mix(in oklch, var(--color-ink) 8%, transparent);
  }
  .tipo > div
  {
    display: grid;
  }
  .tipo > div b
  {
    font-size: var(--font-size-sm);
  }
  .tipo > div span
  {
    color: var(--color-ink);
    font-size: var(--font-size-2xs);
  }
  .tipo p
  {
    margin: 0;
  }
  .display-xl, .display-lg, .wordmark
  {
    font-family: var(--font-display);
  }
  .display-xl
  {
    font-size: clamp(2.5rem, 6vw, 4.5rem);
    line-height: 1;
    letter-spacing: -0.055em;
  }
  .display-lg
  {
    font-size: clamp(2rem, 4vw, 3rem);
    line-height: 1.05;
    letter-spacing: -0.045em;
  }
  .titulo
  {
    font-family: var(--fonte-ui);
    font-size: var(--font-size-lg);
    line-height: 1.3;
    letter-spacing: -0.01em;
  }
  .corpo
  {
    color: var(--color-muted);
    font-family: var(--fonte-ui);
    font-size: var(--font-size-label);
    line-height: 1.5;
  }
  .mono
  {
    font-family: var(--fonte-mono);
    font-size: var(--font-size-sm);
    line-height: 1.5;
    letter-spacing: 0.01em;
  }
  .wordmark-regra
  {
    padding-top: 32px;
    display: flex;
    justify-content: space-between;
    align-items: end;
    gap: 32px;
  }
  .wordmark-regra p
  {
    max-width: 42ch;
    margin: 0;
    color: var(--color-muted);
    font-size: var(--font-size-label);
  }
  .linguagem
  {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 12px;
  }
  .icones
  {
    display: grid;
    grid-template-columns: repeat(2, 1fr);
    gap: 1px;
    background: color-mix(in oklch, var(--color-ink) 8%, transparent);
    border: 1px solid color-mix(in oklch, var(--color-ink) 8%, transparent);
  }
  .icones span
  {
    min-height: 120px;
    padding: 16px;
    display: grid;
    place-items: center;
    align-content: center;
    gap: 12px;
    background: var(--orb-panel);
    color: var(--color-muted);
    font-size: var(--font-size-sm);
  }
  .icones svg
  {
    width: 24px;
    height: 24px;
    fill: none;
    stroke: var(--orb-brand);
    stroke-width: 1.5;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  .textura
  {
    position: relative;
    min-height: 242px;
    padding: 20px;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    overflow: hidden;
    background: linear-gradient(color-mix(in oklch, var(--color-ink) 8%, transparent) 1px, transparent 1px),
      linear-gradient(90deg, color-mix(in oklch, var(--color-ink) 8%, transparent) 1px, transparent 1px),
      var(--orb-panel);
    background-size: 24px 24px;
    border: 1px solid color-mix(in oklch, var(--color-ink) 8%, transparent);
  }
  .coordenadas
  {
    display: flex;
    justify-content: space-between;
    color: var(--color-ink);
    font-size: var(--font-size-2xs);
  }
  .arco
  {
    position: absolute;
    right: -72px;
    top: 24px;
    width: 230px;
    height: 230px;
    border: 1px solid var(--ok-fundo);
    border-radius: var(--radius-dot);
  }
  .arco::before
  {
    content: '';
    position: absolute;
    left: 34px;
    top: 34px;
    width: 6px;
    height: 6px;
    border-radius: var(--radius-dot);
    background: var(--orb-brand);
  }
  .textura p
  {
    position: relative;
    max-width: 42ch;
    margin: 0;
    color: var(--color-muted);
    font-size: var(--font-size-sm);
  }
  .kit-real
  {
    max-width: 880px;
    display: grid;
    gap: 24px;
    padding: 28px;
    border-top: 1px solid color-mix(in oklch, var(--color-ink) 12%, transparent);
    border-bottom: 1px solid color-mix(in oklch, var(--color-ink) 12%, transparent);
    background: color-mix(in srgb, var(--orb-panel) 82%, transparent);
  }
  .kit-botoes, .kit-badges
  {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 10px;
  }
  .kit-real > :global(.grupo)
  {
    max-width: 360px;
  }
  .kit-metricas
  {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 12px;
  }
  .kit-superficie
  {
    display: grid;
    gap: 6px;
    padding: 16px;
  }
  .kit-superficie strong
  {
    color: var(--t-1);
    font-size: var(--font-size-label);
  }
  .kit-superficie span
  {
    color: var(--t-3);
    font-size: var(--font-size-ui);
  }
  @media (width <= 900px)
  {
    .opcoes, .temas
    {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
    .regras-cor, .linguagem
    {
      grid-template-columns: 1fr 1fr;
    }
    .kit-metricas
    {
      grid-template-columns: 1fr;
    }
  }
  @media (width <= 640px)
  {
    .abertura
    {
      grid-template-columns: 1fr;
      min-height: 560px;
    }
    .assinatura
    {
      justify-self: start;
    }
    .secao-cabecalho, .tipo
    {
      grid-template-columns: 1fr;
      gap: 8px;
    }
    .opcoes, .temas, .escala-cores, .regras-cor, .linguagem
    {
      grid-template-columns: 1fr;
    }
    .wordmark-regra, .lockup
    {
      align-items: start;
      flex-direction: column;
    }
    .lockup > div:last-child
    {
      justify-items: start;
    }
  }
</style>
