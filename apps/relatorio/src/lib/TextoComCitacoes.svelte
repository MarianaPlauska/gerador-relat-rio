<script lang="ts">
  import type { CardSnapshot, Pessoa } from '@supervisao/core';
  import { nomeDoDono } from './visao.ts';

  let {
    valor = '',
    cards,
    pessoas,
    placeholder = '',
    rows = 4,
    onmudar,
  }: {
    valor?: string;
    cards: CardSnapshot[];
    pessoas: Pessoa[];
    placeholder?: string;
    rows?: number;
    onmudar: (texto: string) => void;
  } = $props();

  let caixa = $state<HTMLTextAreaElement | undefined>();
  let aberto = $state(false);
  let indice = $state(0);
  let ancora = $state(0);
  let filtro = $state('');

  const sugestoes = $derived.by(() =>
  {
    if (!aberto) return [];
    const q = filtro.trim().toLowerCase();
    const vistos = new Set<string>();
    return cards.filter((card) =>
    {
      if (!card.codigo || vistos.has(card.codigo)) return false;
      vistos.add(card.codigo);
      if (!q) return true;
      return `${card.codigo} ${card.titulo ?? ''} ${card.assunto ?? ''}`.toLowerCase().includes(q);
    }).slice(0, 8);
  });

  function ler(el: HTMLTextAreaElement)
  {
    const pos = el.selectionStart ?? 0;
    const ate = el.value.slice(0, pos);
    const hash = ate.lastIndexOf('#');
    if (hash < 0 || ate.slice(hash + 1).includes('\n'))
    {
      aberto = false;
      return;
    }
    const trecho = ate.slice(hash + 1);
    if (trecho !== filtro) indice = 0;
    ancora = hash;
    filtro = trecho;
    aberto = true;
  }

  function escolher(card: CardSnapshot)
  {
    if (!caixa) return;
    const pos = caixa.selectionStart ?? valor.length;
    const antes = valor.slice(0, ancora);
    const depois = valor.slice(pos);
    const separador = depois.startsWith(' ') || depois.startsWith('\n') || depois.length === 0 ? '' : ' ';
    const novo = `${antes}${card.codigo}${separador}${depois}`;
    const cursor = antes.length + card.codigo.length + separador.length;
    aberto = false;
    onmudar(novo);
    queueMicrotask(() =>
    {
      caixa?.focus();
      caixa?.setSelectionRange(cursor, cursor);
    });
  }

  function tecla(evento: KeyboardEvent)
  {
    if (!aberto || !sugestoes.length) return;
    if (evento.key === 'ArrowDown')
    {
      evento.preventDefault();
      indice = (indice + 1) % sugestoes.length;
    }
    else if (evento.key === 'ArrowUp')
    {
      evento.preventDefault();
      indice = (indice - 1 + sugestoes.length) % sugestoes.length;
    }
    else if (evento.key === 'Enter' && !evento.shiftKey)
    {
      evento.preventDefault();
      const card = sugestoes[indice];
      if (card) escolher(card);
    }
    else if (evento.key === 'Escape') aberto = false;
  }
</script>

<div class="citacoes">
  <textarea
    bind:this={caixa}
    {rows}
    {placeholder}
    value={valor}
    aria-autocomplete="list"
    oninput={(e) => { onmudar(e.currentTarget.value); ler(e.currentTarget); }}
    onkeydown={tecla}
    onclick={(e) => ler(e.currentTarget)}
    onkeyup={(e) => { if (!['ArrowDown', 'ArrowUp', 'Enter', 'Escape'].includes(e.key)) ler(e.currentTarget); }}
  ></textarea>
  {#if aberto && sugestoes.length}
    <ul role="listbox">
      {#each sugestoes as card, i (card.codigo)}
        <li>
          <button type="button" role="option" aria-selected={i === indice} class:ativa={i === indice} onmousedown={(e) => { e.preventDefault(); escolher(card); }}>
            <b>{card.codigo}</b>
            <span>{card.titulo || card.assunto || 'Sem título'}</span>
            <small>{nomeDoDono(card, pessoas) || 'sem responsável'}</small>
          </button>
        </li>
      {/each}
    </ul>
  {/if}
</div>

<style>
  .citacoes { position: relative; }
  textarea { width: 100%; resize: vertical; }
  ul
  {
    position: absolute;
    z-index: 5;
    left: 0;
    right: 0;
    margin: 4px 0 0;
    padding: 4px;
    list-style: none;
    background: var(--superficie);
    border: 1px solid var(--borda);
    border-radius: var(--raio-pequeno);
    box-shadow: var(--sombra);
    max-height: 240px;
    overflow: auto;
  }
  button
  {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) auto;
    gap: 8px;
    width: 100%;
    text-align: left;
    background: transparent;
    border: 0;
    padding: 6px 8px;
  }
  button.ativa, button:hover { background: var(--superficie-2); }
  b { font-family: var(--fonte-maquina, ui-monospace, monospace); }
  small { color: var(--t-2); }
</style>
