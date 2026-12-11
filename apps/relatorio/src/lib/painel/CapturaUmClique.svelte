<script lang="ts">
  let { receber }: { receber: (texto: string, origem: string) => void } = $props();

  let ultima = $state('');

  // roda na página do painel: põe o valor dos campos (nome da etapa, responsável) no texto, lê a página como o Ctrl+C
  // e manda para esta tela do OrbisOS, repetindo até ela confirmar o recebimento
  const codigo = (destino: string) => `javascript:(()=>{const O=${JSON.stringify(destino)};const ocultos=[];const extras=[];document.querySelectorAll('input:not([type=hidden]):not([type=checkbox]):not([type=radio]):not([type=file]),textarea,select').forEach((el)=>{const v=el.tagName==='SELECT'?(el.selectedOptions[0]?el.selectedOptions[0].text:''):el.value;if(el.tagName==='SELECT'){ocultos.push([el,el.style.display]);el.style.display='none';}if(!v)return;const s=document.createElement('span');s.textContent=' '+v+' ';el.after(s);extras.push(s);});const t=document.body.innerText;extras.forEach((s)=>s.remove());ocultos.forEach(([el,d])=>{el.style.display=d;});const w=window.open(O+'/painel','orbisos');if(!w){alert('Permita pop-ups deste site para enviar ao OrbisOS.');return;}let n=0;const i=setInterval(()=>{w.postMessage({tipo:'orbisos-captura',texto:t,url:location.href},O);if(++n>40)clearInterval(i);},500);window.addEventListener('message',(e)=>{if(e.origin===O&&e.data==='orbisos-recebido')clearInterval(i);});})()`;

  const link = $derived(typeof location === 'undefined' ? '#' : codigo(location.origin));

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
    <span class="icone" aria-hidden="true">
      <svg viewBox="0 0 20 20"><path d="M10 2.5v10M6.5 9l3.5 3.5L13.5 9M4 14v2.5h12V14" /></svg>
    </span>
    <span class="titulo"><b>Captura em 1 clique</b><small>Ler a página do painel sem copiar ou tirar print</small></span>
    <svg class="chevron" viewBox="0 0 16 16" aria-hidden="true"><path d="m4 6 4 4 4-4" /></svg>
  </summary>
  <ol>
    <li>Arraste este botão para a barra de favoritos do navegador: <a class="botao favorito" href={link} onclick={(e) => e.preventDefault()} title="Arraste para a barra de favoritos">Enviar ao OrbisOS</a></li>
    <li>No painel do gestor, abra a lista ou o card que quer registrar e clique no favorito.</li>
    <li>O OrbisOS abre nesta tela com a página lida, igual a um Ctrl+C. Confira e salve o registro como sempre.</li>
  </ol>
  <p class="dica">O favorito roda só no seu navegador, já logado no painel: nenhuma senha passa para o OrbisOS. Ele copia também o valor dos campos (nome da etapa, responsável), que o Ctrl+C deixa de fora. Se o navegador bloquear, permita pop-ups do painel.</p>
</details>

<style>
  .um-clique
  {
    margin-top: 24px;
    padding-top: 16px;
    border-top: 1px solid var(--l-divisor);
  }
  summary
  {
    display: grid;
    grid-template-columns: 32px minmax(0, 1fr) 16px;
    gap: 12px;
    align-items: center;
    margin: 0;
    list-style: none;
  }
  summary::-webkit-details-marker
  {
    display: none;
  }
  .icone
  {
    width: 32px;
    height: 32px;
    display: grid;
    place-items: center;
    border: 1px solid var(--l-divisor);
    border-radius: var(--raio);
    background: var(--s-elevada);
    color: var(--t-2);
  }
  svg
  {
    width: 17px;
    height: 17px;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.5;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  .titulo
  {
    display: grid;
    gap: 1px;
  }
  .titulo b
  {
    font-size: var(--font-size-label);
    font-weight: 500;
  }
  .titulo small
  {
    color: var(--t-3);
    font-size: var(--font-size-sm);
    font-weight: 400;
  }
  .chevron
  {
    width: 14px;
    height: 14px;
    color: var(--t-3);
    transition: transform 0.15s var(--motion-ease);
  }
  details[open] .chevron
  {
    transform: rotate(180deg);
  }
  ol
  {
    margin: 16px 0 12px 44px;
    padding-left: 18px;
    display: grid;
    gap: 8px;
    color: var(--t-2);
    font-size: var(--font-size-ui);
    line-height: 1.5;
  }
  .favorito
  {
    text-decoration: none;
    font-weight: 500;
    border-color: var(--l-controle);
    color: var(--t-1);
    margin-left: 4px;
    cursor: grab;
  }
  p
  {
    margin: 0 0 0 44px;
    max-width: 72ch;
  }
</style>
