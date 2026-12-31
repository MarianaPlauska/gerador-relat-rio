<script lang="ts">
  import { Button } from '#lib/ui/index.ts';
  import NotaDossie from './NotaDossie.svelte';
  import type { NarrativaExecutivaDossie } from './typesDossie.ts';

  let {
    narrativa,
    aoAnotar,
    aoMudarQuadro,
  }: {
    narrativa: NarrativaExecutivaDossie;
    aoAnotar: (mudanca: Partial<NarrativaExecutivaDossie>, rotulo: string) => void;
    aoMudarQuadro: () => void;
  } = $props();
</script>

<div class="anotacoes">
  <NotaDossie
    rotulo="Diretrizes da supervisão"
    ajuda="O que a equipe deve seguir. Uma por linha."
    placeholder="Suporte crítico passa na frente de projeto"
    texto={narrativa.diretrizesSupervisao ?? ''}
    aoAnotar={(diretrizesSupervisao) => aoAnotar({ diretrizesSupervisao }, 'Diretrizes')}
  />
  <NotaDossie
    rotulo="Anotações e combinados"
    ajuda="O que ficou decidido ou precisa ser lembrado. Uma por linha."
    placeholder="Rever a meta na primeira semana de fevereiro"
    texto={narrativa.observacoesGestao ?? ''}
    aoAnotar={(observacoesGestao) => aoAnotar({ observacoesGestao }, 'Anotações')}
  />
  <p>Salva sozinho. Os dois textos saem no PDF depois do plano de ação; vazio não aparece.</p>
  {#if narrativa.diretrizesSupervisao?.trim()}
    <div><Button variant="ghost" onclick={aoMudarQuadro}>Usar as diretrizes para mudar o quadro</Button></div>
  {/if}
</div>

<style>
  .anotacoes
  {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 320px), 1fr));
    gap: var(--space-16) var(--space-24);
    align-items: start;
  }

  p
  {
    grid-column: 1 / -1;
    margin: 0;
    color: var(--color-muted);
    font-size: var(--font-size-label);
  }
</style>
