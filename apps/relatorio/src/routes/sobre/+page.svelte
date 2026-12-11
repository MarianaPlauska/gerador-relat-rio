<script lang="ts">
  import { onMount } from 'svelte';
  import OrbitaIcone from '#lib/OrbitaIcone.svelte';

  const capitulos = [
    {
      numero: '01',
      titulo: 'O nome',
      texto: 'Orbis vem de órbita. Não é um planeta desenhado na marca. É o movimento em volta de um centro: a gestão. O que importa fica no meio. O resto gira e se mede a partir dali.',
    },
    {
      numero: '02',
      titulo: 'O que é um OS',
      texto: 'OS é sistema operacional. Num computador, é a camada que faz a máquina servir a quem usa. Aqui, é a camada entre o painel cru e a decisão da semana. Ele não substitui o trabalho. Organiza o que já foi lido para que dê para escrever em cima.',
    },
    {
      numero: '03',
      titulo: 'O que entra',
      texto: 'Entra o que você exporta do painel e o que anota no diário: demandas, prazos, de quem é cada uma, o motivo que você mesma escreveu. Sem essa frase, o relatório não inventa causa. Número de card sozinho não chega na diretoria.',
    },
    {
      numero: '04',
      titulo: 'O que sai',
      texto: 'Sai um relatório com capa, margem, parágrafo e sumário. A semana fica resumida no que você confirmou. O detalhe de cada demanda fica na tabela, com título, não só com o código.',
    },
    {
      numero: '05',
      titulo: 'A semana',
      texto: 'O checklist, os cards e as listas leem o mesmo projeto que você subiu no painel. O que está no seu nome vira a sua fila. O que está com outra pessoa continua visível, separado, para você não misturar a carga.',
    },
    {
      numero: '06',
      titulo: 'Para quem',
      texto: 'Para quem supervisiona uma equipe de desenvolvimento e precisa chegar na reunião com o que aconteceu, o que atrasou e o que a gestão tem de decidir. O resto é arquivo. O centro continua sendo a decisão.',
    },
  ];

  let ativo = $state(0);

  onMount(() =>
  {
    const secoes = [...document.querySelectorAll<HTMLElement>('.capitulo')];
    const observado = new IntersectionObserver((entradas) =>
    {
      for (const entrada of entradas)
      {
        const el = entrada.target as HTMLElement;
        const saindo = entrada.boundingClientRect.top < 0 && entrada.intersectionRatio < 0.55;
        el.classList.toggle('saindo', saindo);
        if (entrada.isIntersecting && entrada.intersectionRatio > 0.45)
          ativo = Number(el.dataset.i ?? 0);
      }
    }, { threshold: [0.2, 0.45, 0.7] });
    for (const secao of secoes) observado.observe(secao);
    return () => observado.disconnect();
  });
</script>

<svelte:head>
  <title>Sobre · OrbisOS</title>
</svelte:head>

<article class="sobre">
  <nav aria-label="Capítulos">
    {#each capitulos as cap, i (cap.numero)}
      <a href="#c{cap.numero}" class:ativo={ativo === i}>{cap.numero}</a>
    {/each}
  </nav>

  <header class="abertura" id="c00">
    <OrbitaIcone tamanho={42} />
    <p class="olho">OrbisOS</p>
    <h1>Um sistema para a semana caber numa página.</h1>
    <p class="lead">Role. Cada capítulo fica, e o de cima sai.</p>
  </header>

  {#each capitulos as cap, i (cap.numero)}
    <section class="capitulo" id="c{cap.numero}" data-i={i}>
      <p class="numero">{cap.numero}</p>
      <h2>{cap.titulo}</h2>
      <p>{cap.texto}</p>
    </section>
  {/each}
</article>

<style>
  .sobre
  {
    color: var(--t-1);
    background: var(--s-canvas);
  }
  nav
  {
    position: fixed;
    z-index: var(--z-status);
    top: 50%;
    left: 18px;
    transform: translateY(-50%);
    display: grid;
    gap: 8px;
  }
  nav a
  {
    color: var(--t-3);
    font-family: var(--fonte-mono);
    font-size: var(--font-size-2xs);
    text-decoration: none;
  }
  nav a.ativo { color: var(--marca); }
  .abertura, .capitulo
  {
    min-height: 100vh;
    display: grid;
    align-content: center;
    max-width: 680px;
    margin: 0 auto;
    padding: 18vh 28px 16vh;
  }
  .olho
  {
    margin: 18px 0 0;
    font-family: var(--fonte-mono);
    font-size: var(--font-size-sm);
    letter-spacing: 0.14em;
    text-transform: uppercase;
    color: var(--marca);
  }
  h1
  {
    margin: 12px 0 0;
    max-width: 14ch;
    font-family: var(--fonte-display);
    font-size: clamp(2.4rem, 6vw, 4.4rem);
    font-weight: 500;
    line-height: 0.95;
    letter-spacing: -0.04em;
  }
  .lead { margin-top: 22px; color: var(--t-2); font-size: var(--font-size-md); }
  .capitulo
  {
    border-top: 1px solid var(--l-divisor);
    transition: opacity 0.55s linear, transform 0.55s linear;
  }
  .capitulo.saindo
  {
    opacity: 0;
    transform: translateY(-10vh);
  }
  .numero
  {
    margin: 0;
    color: var(--marca);
    font-family: var(--fonte-mono);
    font-size: var(--font-size-ui);
  }
  h2
  {
    margin: 8px 0 16px;
    font-family: var(--fonte-display);
    font-size: clamp(2rem, 4vw, 3rem);
    font-weight: 500;
    letter-spacing: -0.03em;
  }
  .capitulo p:last-child
  {
    margin: 0;
    max-width: 38em;
    font-size: var(--font-size-lg);
    line-height: 1.55;
  }
  @media (width <= 720px)
  {
    nav { display: none; }
    .abertura, .capitulo { padding-left: 22px; padding-right: 22px; }
  }
</style>
