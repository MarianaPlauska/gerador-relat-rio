<script lang="ts">
  import { page } from '$app/state';
  import { onMount } from 'svelte';
  import { carregar, salvar } from '#lib/armazenamento.ts';
  import OrbitaIcone from '#lib/OrbitaIcone.svelte';
  import { aguardarSincronizacaoConta, criarConta, entrarComEmail, nuvem, recuperarSenha, textoDoErro } from '#lib/nuvem.svelte.ts';
  import { abrirSessao } from '#lib/sessao.ts';

  const dados = carregar();
  const comConta = $derived(nuvem.estado !== 'desligada');
  const pedidoModo = page.url.searchParams.get('modo');
  let modo = $state<'entrar' | 'criar' | 'esqueci'>(pedidoModo === 'esqueci' ? 'esqueci' : pedidoModo === 'criar' ? 'criar' : 'entrar');
  let semConta = $state(nuvem.estado === 'desligada' && pedidoModo !== 'conta' && pedidoModo !== 'esqueci');
  let nome = $state(dados.identificacao.elaboradoPor);
  // o link do e-mail de nova senha volta para cá com o e-mail preenchido
  let email = $state(page.url.searchParams.get('email') ?? '');
  let senha = $state('');
  let verSenha = $state(false);
  let manter = $state(true);
  let erro = $state('');
  let ocupado = $state(false);
  // e-mail para onde foi o link de nova senha
  let enviadoPara = $state('');
  let giroOrbita = $state(0);
  let claro = $state(false);
  onMount(() =>
  {
    const lerTema = () => (claro = document.documentElement.dataset.tema === 'claro');
    lerTema();
    const observer = new MutationObserver(lerTema);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-tema'] });
    return () => observer.disconnect();
  });
  function moverOrbita(evento: PointerEvent)
  {
    const caixa = (evento.currentTarget as SVGSVGElement).getBoundingClientRect();
    const x = evento.clientX - caixa.left - caixa.width / 2;
    const y = evento.clientY - caixa.top - caixa.height / 2;
    giroOrbita = Math.max(-34, Math.min(34, (x / caixa.width) * 48 + (y / caixa.height) * 22));
  }
  function trocarTema()
  {
    claro = !claro;
    document.documentElement.dataset.tema = claro ? 'claro' : 'escuro';
    try { localStorage.setItem('orbisos-tema', claro ? 'claro' : 'escuro'); } catch { /* tema continua nesta sessão */ }
  }

  function concluir(nomeFinal: string, emailFinal?: string, contaNova = false)
  {
    // o nome vai para "Elaborado por" do relatório e para a saudação da central
    if (!dados.identificacao.elaboradoPor) salvar({ ...dados, identificacao: { ...dados.identificacao, elaboradoPor: nomeFinal } });
    abrirSessao({ nome: nomeFinal, email: emailFinal, desde: new Date().toISOString() }, manter);
    // A navegação completa evita uma corrida entre o guard de rota e a sessão recém-gravada.
    const jaConfigurada = dados.onboardingFeito || dados.pessoas.length > 0 || dados.fotos.length > 0 || dados.planos.length > 0;
    // A conta existente pode ainda estar sincronizando o Firestore quando o login termina.
    // Não trate a cópia local vazia como uma conta nova: o /comecar sobrescreveria o estado restaurado.
    location.replace(contaNova || (!emailFinal && !jaConfigurada) ? '/comecar' : '/');
  }

  async function enviar(e: SubmitEvent)
  {
    e.preventDefault();
    if (ocupado) return;

    // Autofill pode pintar o campo sem disparar input. O submit lê o DOM para
    // que a primeira tentativa sempre use os valores visíveis.
    const formulario = e.currentTarget as HTMLFormElement;
    const campos = new FormData(formulario);
    const nomeForm = campos.get('nome');
    const emailForm = campos.get('email');
    const senhaForm = campos.get('senha');
    if (typeof nomeForm === 'string') nome = nomeForm;
    if (typeof emailForm === 'string') email = emailForm;
    if (typeof senhaForm === 'string') senha = senhaForm;
    manter = campos.has('manter');

    erro = '';
    if (semConta)
    {
      if (nome.trim()) concluir(nome.trim());
      return;
    }
    ocupado = true;
    try
    {
      if (modo === 'esqueci')
      {
        await recuperarSenha(email.trim());
        enviadoPara = email.trim();
      }
      else if (modo === 'criar')
      {
        await criarConta(nome.trim(), email.trim(), senha, manter);
        concluir(nome.trim(), email.trim(), true);
      }
      else
      {
        const conta = await entrarComEmail(email.trim(), senha, manter);
        await aguardarSincronizacaoConta();
        concluir(conta.nome || nuvem.nome || dados.identificacao.elaboradoPor || email.split('@')[0]!, conta.email ?? email.trim());
      }
    }
    catch (e2)
    {
      erro = textoDoErro(e2);
    }
    finally
    {
      ocupado = false;
    }
  }

  function trocar(m: typeof modo)
  {
    modo = m;
    erro = '';
    enviadoPara = '';
  }
  const titulo = $derived(semConta ? 'Entrar neste navegador' : modo === 'criar' ? 'Criar conta' : modo === 'esqueci' ? 'Recuperar acesso' : 'Entrar');
</script>

<div class="tela">
  <aside class="instrumento">
    <div class="marca"><OrbitaIcone tamanho={24} /><strong>OrbisOS</strong></div>
    <div class="orbita" aria-hidden="true">
      <svg viewBox="0 0 520 520" style="--giro:{giroOrbita}deg" onpointermove={moverOrbita}><circle class="anel anel-externo" cx="260" cy="260" r="184"/><circle class="anel anel-interno" cx="260" cy="260" r="126"/><ellipse class="orbita-elipse" cx="260" cy="260" rx="216" ry="88" transform="rotate(-35 260 260)"/><path class="reticulo" d="M260 35v450M35 260h450M101 101l318 318M419 101 101 419"/><g class="trilha"><circle class="ponto" cx="414" cy="151" r="5"/></g><circle class="alvo" cx="260" cy="260" r="3"/></svg>
    </div>
    <div class="assinatura-instrumento">Sistema de trabalho <span>·</span> OrbisOS</div>
  </aside>
  <section class="acesso">
    <div class="topo-acesso"><span></span><button class="tema" type="button" onclick={trocarTema} aria-label="Alternar tema">{claro ? 'Claro / Escuro' : 'Escuro / Claro'}</button></div>
    <form class="caixa" onsubmit={enviar}>
      <div class="corpo">
      {#if modo === 'esqueci' && enviadoPara}
        <div class="enviado">
          <div class="icone-ok" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="26" height="26"><path d="M3 7l9 6 9-6M4 5h16a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" /></svg>
          </div>
          <h2>Confira seu e-mail</h2>
          <p>Mandamos um link para <strong>{enviadoPara}</strong>. Abra o link, crie a senha nova e volte para entrar.</p>
          <p class="dica">Não chegou em 2 minutos? Olhe o spam ou envie de novo.</p>
          <button type="button" class="principal-login" onclick={() => trocar('entrar')}>Voltar para entrar</button>
          <button type="button" class="link" disabled={ocupado} onclick={async () => { ocupado = true; try { await recuperarSenha(enviadoPara); } catch (e2) { erro = textoDoErro(e2); } finally { ocupado = false; } }}>{ocupado ? 'enviando...' : 'enviar de novo'}</button>
        </div>
      {:else}
        <header class="cabecalho-form">
          {#if modo === 'esqueci'}
            <button type="button" class="voltar" onclick={() => trocar('entrar')}>&larr; voltar</button>
          {/if}
          <h1>{titulo}</h1>
          <p class="sub">
            {#if semConta}Seus dados ficam só neste navegador.
            {:else if modo === 'esqueci'}Digite o e-mail da conta. Enviamos um link para você criar uma senha nova.
            {:else if modo === 'criar'}Sua conta guarda tudo no Firebase e abre em qualquer computador.
            {:else}Use o e-mail e a senha da sua conta.{/if}
          </p>
        </header>

        {#if !semConta && modo !== 'esqueci'}
          <div class="abas" role="tablist">
            <button type="button" role="tab" aria-selected={modo === 'entrar'} class:ativa={modo === 'entrar'} onclick={() => trocar('entrar')}>Entrar</button>
            <button type="button" role="tab" aria-selected={modo === 'criar'} class:ativa={modo === 'criar'} onclick={() => trocar('criar')}>Criar conta</button>
          </div>
        {/if}

        {#if semConta || modo === 'criar'}
          <label>
            <span>Nome</span>
            <!-- svelte-ignore a11y_autofocus -->
            <input name="nome" bind:value={nome} autocomplete="name" placeholder="Como você quer ser chamada" required autofocus />
          </label>
        {/if}
        {#if !semConta}
          <label>
            <span>E-mail</span>
            <input name="email" type="email" bind:value={email} autocomplete="email" placeholder="voce@empresa.com" required />
          </label>
          {#if modo !== 'esqueci'}
            <label>
              <span class="linha-rotulo">
                Senha
                {#if modo === 'entrar'}<button type="button" class="link" onclick={() => trocar('esqueci')}>Esqueci a senha</button>{/if}
              </span>
              <div class="campo-senha">
                <input name="senha" type={verSenha ? 'text' : 'password'} bind:value={senha} autocomplete={modo === 'criar' ? 'new-password' : 'current-password'} placeholder={modo === 'criar' ? 'pelo menos 6 caracteres' : ''} minlength={modo === 'criar' ? 6 : undefined} required />
                <button type="button" class="mostrar" onclick={() => (verSenha = !verSenha)}>{verSenha ? 'ocultar' : 'mostrar'}</button>
              </div>
            </label>
          {/if}
        {/if}
        {#if modo !== 'esqueci'}
          <label class="manter"><input name="manter" type="checkbox" bind:checked={manter} /> Manter conectada neste navegador</label>
        {/if}

        {#if erro}<p class="erro" role="alert">{erro}</p>{/if}

        <button class="principal-login" disabled={ocupado}>
          <span>{ocupado ? 'Aguarde...' : semConta ? 'Entrar' : modo === 'criar' ? 'Criar conta' : modo === 'esqueci' ? 'Enviar link' : 'Entrar'}</span>
        </button>

      {/if}
      {#if erro && enviadoPara}<p class="erro" role="alert">{erro}</p>{/if}
      </div>
      <footer class="rodape-janela">
        {#if comConta && modo !== 'esqueci'}<button type="button" class="link" onclick={() => { semConta = !semConta; erro = ''; }}>{semConta ? 'Usar conta Firebase' : 'Continuar sem conta (modo local)'}</button>{/if}
      </footer>
    </form>
  </section>
</div>

<style>
  .tela
  {
    position: fixed;
    inset: 0;
    z-index: 100;
    display: grid;
    grid-template-columns: 1.15fr 0.85fr;
    background: var(--s-canvas);
    color: var(--t-1);
    overflow: hidden;
  }
  .instrumento
  {
    min-width: 0;
    display:grid;
    grid-template-rows:auto 1fr auto;
    padding:clamp(24px,5vw,64px);
    background: var(--s-painel);
    border-right:1px solid var(--l-divisor);
  }
  .marca { display:flex; align-items:center; gap:10px; font-size:1.2rem; letter-spacing:-.03em; }
  .marca :global(.orbita) { color:var(--marca); }
  .orbita { display:grid; place-items:center; min-height:0; }
  .orbita svg { width:min(78%,560px); max-height:70vh; fill:none; stroke:var(--l-controle); stroke-width:1; overflow:visible; transform:rotate(var(--giro,0deg)); transition:transform 500ms cubic-bezier(.2,.8,.2,1); }
  .orbita .anel { stroke:var(--l-forte); }
  .orbita .anel-interno { stroke:var(--l-controle); stroke-dasharray:2 7; }
  .orbita .orbita-elipse { stroke:var(--info); opacity:.7; }
  .orbita .reticulo { stroke:var(--l-divisor); }
  .orbita .ponto, .orbita .alvo { fill:var(--marca); stroke:var(--marca); }
  .orbita .alvo { opacity:.55; }
  .assinatura-instrumento { display:flex; gap:8px; align-items:center; color:var(--t-3); font-size:.78rem; }
  .assinatura-instrumento span { color:var(--marca); }
  .acesso
  {
    display:grid;
    grid-template-rows:auto 1fr;
    min-height: 0;
    padding:22px clamp(22px,4vw,52px);
  }
  .topo-acesso { display:flex; justify-content:flex-end; align-items:start; }
  .tema { padding:5px 9px; border-radius:4px; background:transparent; border-color:transparent; color:var(--t-2); }
  .tema:focus { outline:none; box-shadow:none; }
  .tema:focus-visible { outline:2px solid var(--marca); outline-offset:2px; }
  .caixa
  {
    align-self:center;
    display:grid; width:min(360px,100%); max-height:100%; overflow:auto;
    background:transparent; border:0; border-radius:0; box-shadow:none;
  }
  .corpo { display:grid; gap:18px; padding:0; }
  .cabecalho-form { display:grid; gap:6px; }
  h1
  {
    margin: 0 0 3px;
    font-family: var(--fonte-display);
    font-size: clamp(28px,3vw,32px);
    font-weight: 600;
    letter-spacing:-.03em;
    color: var(--t-1);
  }
  .sub, .enviado p
  {
    margin: 0;
    font-size: 0.875rem;
    color: var(--t-2);
    line-height: 1.45;
  }
  label
  {
    display: grid;
    gap: 8px;
    color: var(--t-2);
  }
  label > span
  {
    font-size: 0.8125rem;
    font-weight: 500;
    color: var(--t-2);
  }
  .linha-rotulo
  {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    gap: 12px;
  }
  input:not([type='checkbox'])
  {
    width: 100%;
    box-sizing: border-box;
    background: var(--s-campo);
    border: 1px solid var(--l-controle);
    color: var(--t-1);
    height:44px;
    border-radius: 6px;
    padding: 8px 12px;
    font-size: 0.875rem;
  }
  input:not([type='checkbox'])::placeholder
  {
    color: var(--t-3);
  }
  input:not([type='checkbox']):focus
  {
    outline: none;
    background: var(--s-campo);
    border-color: var(--marca);
    box-shadow: 0 0 0 2px var(--marca-suave);
  }
  input:-webkit-autofill,
  input:-webkit-autofill:hover,
  input:-webkit-autofill:focus
  {
    -webkit-text-fill-color: var(--t-1);
    caret-color: var(--t-1);
    box-shadow: 0 0 0 1000px var(--s-campo) inset;
    transition: background-color 9999s ease-out 0s;
  }
  .campo-senha
  {
    position: relative;
  }
  .campo-senha input
  {
    padding-right: 76px;
  }
  button.mostrar
  {
    position: absolute;
    right: 4px;
    top: 50%;
    transform: translateY(-50%);
    border: none;
    background: transparent;
    color: var(--t-2);
    font-size: 0.75rem;
    padding: 4px 8px;
  }
  button.mostrar:hover:not(:disabled)
  {
    background: transparent;
    border: none;
    color: var(--t-1);
  }
  .manter
  {
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: 0.8125rem;
    color: var(--t-2);
  }
  .manter input
  {
    accent-color: var(--acao);
  }
  button.principal-login
  {
    border-radius: 3px;
    min-height: 36px;
    padding: 8px 16px;
    font-size: 0.875rem;
    font-weight: 600;
    background: var(--acao);
    border: 1px solid var(--acao);
    color: var(--sobre-acao);
  }
  button.principal-login:hover:not(:disabled)
  {
    background: var(--acao-hover);
    border-color: var(--acao-hover);
    color: var(--sobre-acao);
    filter: none;
  }
  button.principal-login:active:not(:disabled) { transform:translateY(1px); }
  button.principal-login { display:flex; align-items:center; justify-content:center; }
  button.principal-login:disabled
  {
    opacity: 0.45;
  }
  .abas
  {
    display: grid;
    grid-template-columns: 1fr 1fr;
    border: 1px solid var(--l-divisor);
    border-bottom:0;
    background:var(--s-elevada);
  }
  .abas button
  {
    border: 0;
    border-right:1px solid var(--l-divisor);
    border-bottom: 2px solid transparent;
    border-radius: 0;
    background: var(--s-elevada);
    color: var(--t-2);
    padding: 8px;
    font-weight: 500;
  }
  .abas button:hover:not(:disabled)
  {
    background: transparent;
    border-bottom-color: var(--l-controle);
    color: var(--t-1);
  }
  .abas button.ativa
  {
    color: var(--t-1);
    border-bottom-color: var(--marca);
    background: var(--s-painel);
    box-shadow: none;
  }
  button.link, button.voltar
  {
    border: none;
    background: transparent;
    padding: 0;
    color: var(--marca);
    font-size: 0.8125rem;
    font-weight: 500;
    text-decoration: none;
    box-shadow: none;
  }
  button.link:hover:not(:disabled), button.voltar:hover:not(:disabled)
  {
    background: transparent;
    border: none;
    color: var(--marca-hover);
  }
  .voltar
  {
    justify-self: start;
    margin-bottom: 4px;
  }
  .centro
  {
    justify-self: center;
    font-weight: 500;
    color: var(--t-2);
  }
  .erro
  {
    margin: 0;
    padding: 8px 12px;
    border-radius: var(--raio-controle);
    background: var(--erro-fundo);
    color: var(--erro);
    font-size: 0.8125rem;
  }
  .enviado
  {
    display: grid;
    gap: 12px;
    justify-items: start;
    text-align: left;
  }
  .enviado .principal-login
  {
    width: 100%;
  }
  .icone-ok
  {
    width: 32px;
    height: 32px;
    display: grid;
    place-items: center;
    color: var(--ok);
  }
  .dica
  {
    font-size: 0.8125rem !important;
    color: var(--t-2) !important;
  }
  .rodape-janela { display:flex; justify-content:flex-end; gap:12px; padding:10px 0 0; }
  @media (max-width:720px) { .tela { grid-template-columns:1fr; grid-template-rows: minmax(140px,30dvh) 1fr; overflow:auto; } .instrumento { padding:18px 22px; border-right:0; border-bottom:1px solid var(--l-divisor); grid-template-columns:1fr 120px; grid-template-rows:auto 1fr; } .marca { grid-column:1; grid-row:1; } .orbita { grid-column:2; grid-row:1 / 3; } .orbita svg { width:120px; max-height:26dvh; } .assinatura-instrumento { grid-column:1; grid-row:2; align-self:end; } .acesso { padding:12px 24px 30px; grid-template-rows:auto 1fr; } }
  @media (prefers-reduced-motion: no-preference) { .orbita .trilha { transform-origin:260px 260px; animation:orbita 7s linear infinite; } .orbita .ponto { animation:pulsar 1.8s ease-in-out infinite alternate; } .orbita .orbita-elipse { animation:respirar 5s ease-in-out infinite alternate; transform-origin:260px 260px; } @keyframes orbita { to { transform:rotate(360deg); } } @keyframes pulsar { to { r:8; opacity:.45; } } @keyframes respirar { to { stroke-width:2; opacity:1; } } }
  @media (prefers-reduced-motion: reduce) { .orbita svg { transition:none; } }
</style>
