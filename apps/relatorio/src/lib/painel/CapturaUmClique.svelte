<script lang="ts">
  import { Button } from '#lib/ui/index.ts';

  let { receber }: { receber: (texto: string, origem: string) => void } = $props();

  let ultima = $state('');
  let recado = $state('');

  // roda na página do painel: põe o valor dos campos (nome da etapa, responsável) no texto, lê a página como o Ctrl+C
  // e manda para esta tela do OrbisOS, repetindo até ela confirmar o recebimento; a cópia deixa o Ctrl+V pronto se o envio não chegar
  const codigo = (destino: string) => `javascript:(()=>{const O=${JSON.stringify(destino)};const ocultos=[];const extras=[];document.querySelectorAll('input:not([type=hidden]):not([type=checkbox]):not([type=radio]):not([type=file]),textarea,select').forEach((el)=>{const v=el.tagName==='SELECT'?(el.selectedOptions[0]?el.selectedOptions[0].text:''):el.value;if(el.tagName==='SELECT'){ocultos.push([el,el.style.display]);el.style.display='none';}if(!v)return;const s=document.createElement('span');s.textContent=' '+v+' ';el.after(s);extras.push(s);});const t=document.body.innerText;extras.forEach((s)=>s.remove());ocultos.forEach(([el,d])=>{el.style.display=d;});if(navigator.clipboard)navigator.clipboard.writeText(t).catch(()=>{});const w=window.open(O+'/painel','orbisos');if(!w){alert('O navegador bloqueou a janela do OrbisOS. A tela já foi copiada: abra o Diário do painel e aperte Ctrl+V.');return;}let n=0;const i=setInterval(()=>{w.postMessage({tipo:'orbisos-captura',texto:t,url:location.href},O);if(++n>40)clearInterval(i);},500);window.addEventListener('message',(e)=>{if(e.origin===O&&e.data==='orbisos-recebido')clearInterval(i);});})()`;

  const link = $derived(typeof location === 'undefined' ? '#' : codigo(location.origin));

  async function copiarEndereco()
  {
    await navigator.clipboard.writeText(link);
    recado = 'Copiado. Crie um favorito no navegador e cole no campo do endereço.';
  }

  $effect(() =>
  {
    const ouvir = (e: MessageEvent) =>
    {
      const d = e.data as { tipo?: unknown; texto?: unknown; url?: unknown } | null;
      if (!d || d.tipo !== 'orbisos-captura' || typeof d.texto !== 'string' || !d.texto.trim()) return;
      // a confirmação não leva dado nenhum; '*' porque uma página sem origem (about:blank) não aceita o nome da origem
      (e.source as Window | null)?.postMessage('orbisos-recebido', '*');
      // o botão repete o envio até a confirmação: o mesmo texto entra uma vez só
      if (d.texto === ultima) return;
      ultima = d.texto;
      receber(d.texto, typeof d.url === 'string' ? d.url : e.origin);
    };
    window.addEventListener('message', ouvir);
    return () => window.removeEventListener('message', ouvir);
  });
</script>

<details class="um-clique">
  <summary>
    <svg viewBox="0 0 16 16" aria-hidden="true"><path d="m4 6 4 4 4-4" /></svg>
    Trazer a tela do painel com um favorito
  </summary>
  <p>Este botão trabalha dentro do painel do gestor, não aqui. Instale uma vez e depois é um clique por tela.</p>
  <ol>
    <li>Mostre a barra de favoritos com Ctrl+Shift+B.</li>
    <li>Arraste até ela: <a
      class="favorito"
      href={link}
      title="Arraste para a barra de favoritos"
      onclick={(e) =>
      {
        e.preventDefault();
        recado = 'Aqui ele não faz nada. Arraste para a barra de favoritos e clique nele quando estiver no painel do gestor.';
      }}>Enviar ao OrbisOS</a></li>
    <li>No painel, abra a tela que quer trazer e clique no favorito. O Diário abre com tudo lido.</li>
  </ol>
  <div class="reserva">
    <Button variant="ghost" onclick={copiarEndereco}>Não consigo arrastar</Button>
    <span role="status">{recado}</span>
  </div>
</details>

<style>
  .um-clique { border-bottom: 1px solid var(--color-line); }
  summary
  {
    display: flex;
    align-items: center;
    gap: var(--space-8);
    min-height: var(--space-40);
    margin: 0;
    color: var(--color-ink);
    font-family: var(--font-ui);
    font-size: var(--font-size-ui);
    list-style: none;
  }
  summary::-webkit-details-marker { display: none; }
  svg
  {
    width: 16px;
    height: 16px;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.5;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  details[open] svg { transform: rotate(180deg); }
  ol
  {
    margin: var(--space-8) 0 0 var(--space-24);
    padding-left: var(--space-16);
    display: grid;
    gap: var(--space-8);
    color: var(--t-2);
    font-size: var(--font-size-ui);
    line-height: 1.5;
  }
  .favorito
  {
    display: inline-flex;
    align-items: center;
    min-height: var(--space-40);
    margin-left: var(--space-4);
    padding: 0 var(--space-12);
    border: 1px dashed var(--color-line-strong);
    border-radius: var(--radius-control);
    color: var(--color-ink);
    font-weight: 600;
    text-decoration: none;
    cursor: grab;
  }
  .favorito:hover { border-color: var(--color-accent); }
  p
  {
    margin: 0 0 0 var(--space-24);
    max-width: 72ch;
    color: var(--color-muted);
    font-size: var(--font-size-ui);
  }
  .reserva
  {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-4) var(--space-12);
    margin: 0 0 var(--space-12) var(--space-12);
    color: var(--color-ink);
    font-size: var(--font-size-ui);
  }
</style>
