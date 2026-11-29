<script lang="ts">
  import { page } from '$app/state';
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
  <section class="identidade">
    <div class="marca-dagua" aria-hidden="true"><OrbitaIcone tamanho={320} /></div>
    <div class="assinatura">
      <OrbitaIcone tamanho={36} />
      <h1>OrbisOS</h1>
    </div>
    <div class="proposta">
      <span class="sobretitulo">Supervisão operacional</span>
      <h2>Decisões claras, antes que o trabalho saia da órbita.</h2>
      <p>O painel do gestor é o núcleo. O OrbisOS organiza cada demanda por posição, período e desvio.</p>
    </div>
    <dl class="telemetria">
      <div><dt>Posição</dt><dd>etapa atual</dd></div>
      <div><dt>Período</dt><dd>prazo da entrega</dd></div>
      <div><dt>Desvio</dt><dd>risco real</dd></div>
    </dl>
  </section>

  <section class="acesso">
    <form class="caixa" onsubmit={enviar}>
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
        <header>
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
          {ocupado ? 'Aguarde...' : semConta ? 'Entrar' : modo === 'criar' ? 'Criar conta' : modo === 'esqueci' ? 'Enviar link' : 'Entrar'}
        </button>

        {#if comConta && modo !== 'esqueci'}
          <button type="button" class="link centro" onclick={() => { semConta = !semConta; erro = ''; }}>
            {semConta ? 'Usar minha conta e sincronizar' : 'Continuar sem conta, só neste navegador'}
          </button>
        {/if}
      {/if}
      {#if erro && enviadoPara}<p class="erro" role="alert">{erro}</p>{/if}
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
    grid-template-columns: minmax(280px, 1.05fr) minmax(320px, 0.95fr);
    background: var(--s-canvas);
    color: var(--t-1);
    overflow: auto;
  }
  .identidade
  {
    position: relative;
    display: grid;
    grid-template-rows: auto 1fr auto;
    gap: 48px;
    min-height: 100%;
    padding: clamp(32px, 5vw, 72px);
    background: var(--s-painel);
    border-right: 1px solid var(--l-divisor);
    overflow: hidden;
  }
  .identidade::before
  {
    content: '';
    position: absolute;
    inset: 0;
    background-image:
      linear-gradient(var(--l-divisor) 1px, transparent 1px),
      linear-gradient(90deg, var(--l-divisor) 1px, transparent 1px);
    background-size: 48px 48px;
    opacity: 0.18;
    mask-image: linear-gradient(to bottom right, transparent 15%, #000 100%);
    pointer-events: none;
  }
  .assinatura, .proposta, .telemetria
  {
    position: relative;
    z-index: 1;
  }
  .marca-dagua
  {
    position: absolute;
    z-index: 0;
    top: clamp(24px, 4vw, 64px);
    right: clamp(-120px, -6vw, -48px);
    color: var(--t-1);
    opacity: 0.035;
    pointer-events: none;
  }
  .assinatura
  {
    display: flex;
    align-items: center;
    gap: 12px;
  }
  .assinatura :global(.orbita)
  {
    color: var(--marca);
  }
  h1
  {
    margin: 0;
    font-family: var(--fonte-display);
    font-size: 1rem;
    letter-spacing: -0.03em;
  }
  .proposta
  {
    align-self: center;
    max-width: 560px;
  }
  .sobretitulo
  {
    display: block;
    margin-bottom: 16px;
    color: var(--t-3);
    font-family: var(--fonte-mono);
    font-size: 0.75rem;
  }
  .proposta h2
  {
    font-family: var(--fonte-display);
    max-width: 13ch;
    margin: 0 0 20px;
    font-size: clamp(2rem, 4.2vw, 3.75rem);
    font-weight: 500;
    line-height: 1.02;
    letter-spacing: -0.045em;
  }
  .proposta p
  {
    max-width: 48ch;
    margin: 0;
    color: var(--t-2);
    font-size: 1rem;
    line-height: 1.6;
  }
  .telemetria
  {
    margin: 0;
    padding: 0;
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 1px;
    max-width: 560px;
    background: var(--l-divisor);
    border: 1px solid var(--l-divisor);
  }
  .telemetria div
  {
    display: grid;
    gap: 4px;
    padding: 12px;
    background: var(--s-painel);
  }
  .telemetria dt
  {
    color: var(--t-1);
    font-family: var(--fonte-mono);
    font-size: 0.75rem;
  }
  .telemetria dd
  {
    margin: 0;
    color: var(--t-3);
    font-size: 0.75rem;
  }
  .acesso
  {
    display: grid;
    align-content: center;
    padding: 48px 56px;
  }
  .caixa
  {
    display: grid;
    gap: 16px;
    width: min(400px, 100%);
    margin: 0 auto;
  }
  header
  {
    display: grid;
    gap: 8px;
  }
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
    border-radius: var(--raio-controle);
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
    border-radius: var(--raio-controle);
    min-height: 42px;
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
  button.principal-login:disabled
  {
    opacity: 0.45;
  }
  .abas
  {
    display: grid;
    grid-template-columns: 1fr 1fr;
    border-bottom: 1px solid var(--l-divisor);
  }
  .abas button
  {
    border: none;
    border-bottom: 2px solid transparent;
    border-radius: 0;
    background: transparent;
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
    background: transparent;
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
  @media (max-width: 860px)
  {
    .tela
    {
      grid-template-columns: 1fr;
      align-content: start;
    }
    .identidade
    {
      min-height: 0;
      display: block;
      padding: 24px 24px 16px;
      border-right: none;
      border-bottom: 1px solid var(--l-divisor);
    }
    .proposta, .telemetria
    {
      display: none;
    }
    .marca-dagua
    {
      display: none;
    }
    .acesso
    {
      padding: 24px;
      align-content: start;
    }
  }
</style>
