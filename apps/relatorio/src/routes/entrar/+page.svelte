<script lang="ts">
  import { page } from '$app/state';
  import { onMount } from 'svelte';
  import { carregar, salvar } from '#lib/armazenamento.ts';
  import OrbitaIcone from '#lib/OrbitaIcone.svelte';
  import { criarConta, entrarComEmail, nuvem, recuperarSenha, textoDoErro } from '#lib/nuvem.svelte.ts';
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
  let agora = $state(new Date());
  let claro = $state(false);
  onMount(() =>
  {
    const lerTema = () => (claro = document.documentElement.dataset.tema === 'claro');
    lerTema();
    const observer = new MutationObserver(lerTema);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-tema'] });
    const timer = window.setInterval(() => (agora = new Date()), 15000);
    return () => { observer.disconnect(); window.clearInterval(timer); };
  });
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
    location.replace(contaNova || !dados.pessoas.length ? '/comecar' : '/');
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
  <header class="barra-sistema">
    <div class="marca"><OrbitaIcone tamanho={18} /><strong>OrbisOS</strong><span>ESTAÇÃO DE TRABALHO</span></div>
    <div class="relogio"><span>{agora.toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' })}</span><b>{agora.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}</b></div>
    <button class="tema" type="button" onclick={trocarTema} aria-label="Alternar tema">{claro ? 'Escuro ◐' : 'Claro ◑'}</button>
  </header>
  <main class="area-trabalho">
    <form class="caixa" onsubmit={enviar}>
      <div class="titulo-janela"><span>{semConta ? 'SESSÃO LOCAL' : 'AUTENTICAÇÃO · ORBIS_OS'}</span><span class="estado"><i></i>{comConta && !semConta ? 'Firebase disponível' : 'Modo local'}</span></div>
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
          <h2>{titulo}</h2>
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
          <span>{ocupado ? 'Aguarde...' : semConta ? 'Entrar' : modo === 'criar' ? 'Criar conta' : modo === 'esqueci' ? 'Enviar link' : 'Entrar'}</span><kbd>↵</kbd>
        </button>

        {#if comConta && modo !== 'esqueci'}
          <button type="button" class="link centro" onclick={() => { semConta = !semConta; erro = ''; }}>
          {semConta ? 'Usar minha conta e sincronizar' : 'Continuar sem conta (modo local)'}
          </button>
        {/if}
      {/if}
      {#if erro && enviadoPara}<p class="erro" role="alert">{erro}</p>{/if}
      </div>
      <footer class="rodape-janela">
        {#if modo === 'entrar' && !semConta}<button type="button" class="link" onclick={() => trocar('esqueci')}>Esqueci a senha</button>{:else}<span></span>{/if}
        {#if comConta && modo !== 'esqueci'}<button type="button" class="link" onclick={() => { semConta = !semConta; erro = ''; }}>{semConta ? 'Usar conta Firebase' : 'Continuar sem conta (modo local)'}</button>{/if}
      </footer>
    </form>
  </main>
  <footer class="barra-status"><span>Modo: Navegador / {comConta ? 'Firebase disponível' : 'Local'}</span><span>Sessão: {semConta ? 'Não autenticada · local' : 'Não autenticada'}</span><span>Tab navegar · Enter confirmar</span></footer>
</div>

<style>
  .tela
  {
    position: fixed;
    inset: 0;
    z-index: 100;
    display: grid;
    grid-template-rows: 32px 1fr 30px;
    background: var(--s-canvas);
    color: var(--t-1);
    overflow: hidden;
    background-image: radial-gradient(var(--l-divisor) 0.65px, transparent 0.65px);
    background-size: 16px 16px;
  }
  .barra-sistema, .barra-status
  {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 14px;
    padding: 0 14px;
    background: var(--s-painel);
    font: 11px var(--fonte-mono);
  }
  .barra-sistema { border-bottom: 1px solid var(--l-divisor); }
  .marca { display:flex; align-items:center; gap:8px; }
  .marca :global(.orbita) { color:var(--marca); }
  .marca span, .relogio span { color:var(--t-3); }
  .relogio { display:flex; gap:12px; font-variant-numeric:tabular-nums; }
  .tema { padding:3px 8px; border-radius:3px; font:inherit; }
  .area-trabalho
  {
    display: grid;
    place-items: center;
    min-height: 0;
    padding: 18px;
  }
  .caixa
  {
    display:grid; width:min(420px,100%); max-height:100%; overflow:auto;
    background:var(--s-painel); border:1px solid var(--l-controle); border-radius:4px;
    box-shadow:2px 3px 0 color-mix(in srgb, var(--t-1) 9%, transparent);
  }
  .titulo-janela { display:flex; justify-content:space-between; align-items:center; min-height:32px; padding:0 12px; border-bottom:1px solid var(--l-divisor); background:var(--s-elevada); font:10px var(--fonte-mono); letter-spacing:.04em; }
  .estado { color:var(--t-2); text-transform:none; letter-spacing:0; }
  .estado i { display:inline-block; width:7px; height:7px; margin-right:6px; border-radius:50%; background:var(--marca); }
  .corpo { display:grid; gap:14px; padding:20px; }
  .cabecalho-form { display:grid; gap:6px; }
  h2
  {
    margin: 0;
    font-family: var(--fonte-display);
    font-size: 1.25rem;
    font-weight: 600;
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
    border-radius: 3px;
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
    box-shadow: inset 0 1px 2px #0002, 0 0 0 2px var(--marca-suave);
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
  button.principal-login { display:flex; align-items:center; justify-content:space-between; }
  kbd { border:1px solid color-mix(in srgb, var(--sobre-acao) 45%, transparent); border-radius:2px; padding:0 4px; font:11px var(--fonte-mono); }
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
  .rodape-janela { display:flex; justify-content:space-between; gap:12px; padding:10px 14px; border-top:1px solid var(--l-divisor); background:var(--s-elevada); }
  .barra-status { border-top:1px solid var(--l-divisor); color:var(--t-2); font-variant-numeric:tabular-nums; }
  @media (max-width:560px) { .barra-status span:last-child { display:none; } .marca span { display:none; } .relogio { gap:6px; font-size:10px; } .corpo { padding:16px; } }
</style>
