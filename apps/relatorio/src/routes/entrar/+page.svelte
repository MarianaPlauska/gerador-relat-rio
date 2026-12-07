<script lang="ts">
  import { page } from '$app/state';
  import { onMount } from 'svelte';
  import { carregar, salvar } from '#lib/armazenamento.ts';
  import { aguardarSincronizacaoConta, criarConta, entrarComEmail, nuvem, recuperarSenha, textoDoErro } from '#lib/nuvem.svelte.ts';
  import { abrirSessao } from '#lib/sessao.ts';
  import Button from '#lib/ui/Button.svelte';
  import Icon from '#lib/ui/Icon.svelte';
  import IconButton from '#lib/ui/IconButton.svelte';
  import Input from '#lib/ui/Input.svelte';
  import OrbisMark from '#lib/ui/OrbisMark.svelte';
  import SegmentedControl from '#lib/ui/SegmentedControl.svelte';

  const dados = carregar();
  const comConta = $derived(nuvem.estado !== 'desligada');
  const pedidoModo = page.url.searchParams.get('modo');
  let modo = $state<'entrar' | 'criar' | 'esqueci'>(pedidoModo === 'esqueci' ? 'esqueci' : pedidoModo === 'criar' ? 'criar' : 'entrar');
  let semConta = $state(nuvem.estado === 'desligada' && pedidoModo !== 'conta' && pedidoModo !== 'esqueci');
  let nome = $state(dados.identificacao.elaboradoPor);
  let email = $state(page.url.searchParams.get('email') ?? '');
  let senha = $state('');
  let verSenha = $state(false);
  let manter = $state(true);
  let erro = $state('');
  let ocupado = $state(false);
  let enviadoPara = $state('');
  let claro = $state(false);

  onMount(() =>
  {
    const lerTema = () => (claro = document.documentElement.dataset.tema === 'claro');
    lerTema();
    const observer = new MutationObserver(lerTema);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-tema'] });
    return () => observer.disconnect();
  });

  function trocarTema()
  {
    claro = !claro;
    document.documentElement.dataset.tema = claro ? 'claro' : 'escuro';
    try { localStorage.setItem('orbisos-tema', claro ? 'claro' : 'escuro'); } catch { /* tema continua nesta sessão */ }
  }

  function concluir(nomeFinal: string, emailFinal?: string, contaNova = false)
  {
    if (!dados.identificacao.elaboradoPor) salvar({ ...dados, identificacao: { ...dados.identificacao, elaboradoPor: nomeFinal } });
    abrirSessao({ nome: nomeFinal, email: emailFinal, desde: new Date().toISOString() }, manter);
    const jaConfigurada = dados.onboardingFeito || dados.pessoas.length > 0 || dados.fotos.length > 0 || dados.planos.length > 0;
    location.replace(contaNova || (!emailFinal && !jaConfigurada) ? '/comecar' : '/');
  }

  async function enviar(e: SubmitEvent)
  {
    e.preventDefault();
    if (ocupado) return;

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
  const rotulo = $derived(semConta ? 'Entrar' : modo === 'criar' ? 'Criar conta' : modo === 'esqueci' ? 'Enviar link' : 'Entrar');
  const abas = [
    { id: 'entrar', label: 'Entrar' },
    { id: 'criar', label: 'Criar conta' },
  ];
</script>

<div class="tela">
  <div class="tema">
    <IconButton
      label={claro ? 'Alternar para modo escuro' : 'Alternar para modo claro'}
      variant="ghost"
      size="compact"
      onclick={trocarTema}
    >
      {#snippet icon()}
        <Icon name={claro ? 'moon' : 'sun'} />
      {/snippet}
    </IconButton>
  </div>

  <section class="painel">
    <header class="identidade">
      <OrbisMark size={40} />
      <div class="nomes">
        <p class="wordmark">OrbisOS</p>
        <p class="frase">o que orbita a sua gestão</p>
      </div>
    </header>

    {#if modo === 'esqueci' && enviadoPara}
      <section class="caixa" aria-live="polite">
        <h1>Confira seu e-mail</h1>
        <p class="sub">Mandamos um link para <strong>{enviadoPara}</strong>. Abra o link, crie a senha nova e volte para entrar.</p>
        <p class="sub">Não chegou em 2 minutos? Olhe o spam ou envie de novo.</p>
        {#if erro}<p class="alerta" role="alert">{erro}</p>{/if}
        <div class="enviar">
          <Button type="button" variant="primary" onclick={() => trocar('entrar')}>Voltar para entrar</Button>
        </div>
        <Button
          type="button"
          variant="ghost"
          disabled={ocupado}
          loading={ocupado}
          onclick={async () => { ocupado = true; try { await recuperarSenha(enviadoPara); } catch (e2) { erro = textoDoErro(e2); } finally { ocupado = false; } }}
        >Enviar de novo</Button>
      </section>
    {:else}
      <form class="caixa" onsubmit={enviar}>
        {#if modo === 'esqueci'}
          <Button type="button" variant="ghost" onclick={() => trocar('entrar')}>Voltar</Button>
        {/if}
        <h1>{titulo}</h1>
        <p class="sub">
          {#if semConta}Seus dados ficam só neste navegador.
          {:else if modo === 'esqueci'}Digite o e-mail da conta. Enviamos um link para você criar uma senha nova.
          {:else if modo === 'criar'}A conta guarda o trabalho e abre em qualquer computador.
          {:else}Use o e-mail e a senha da sua conta.{/if}
        </p>

        {#if !semConta && modo !== 'esqueci'}
          <div class="acesso">
            <SegmentedControl
              label="Acesso"
              value={modo}
              options={abas}
              onchange={(valor) => trocar(valor === 'criar' ? 'criar' : 'entrar')}
            />
          </div>
        {/if}

        {#if semConta || modo === 'criar'}
          <Input label="Nome" name="nome" autocomplete="name" bind:value={nome} placeholder="Como você quer ser chamada" required />
        {/if}
        {#if !semConta}
          <Input label="E-mail" name="email" type="email" autocomplete="username" bind:value={email} placeholder="voce@empresa.com" required />
          {#if modo !== 'esqueci'}
            <Input
              label="Senha"
              name="senha"
              type={verSenha ? 'text' : 'password'}
              autocomplete={modo === 'criar' ? 'new-password' : 'current-password'}
              bind:value={senha}
              placeholder={modo === 'criar' ? 'pelo menos 6 caracteres' : ''}
              minlength={modo === 'criar' ? 6 : undefined}
              required
            >
              {#snippet labelAction()}
                {#if modo === 'entrar'}
                  <span class="esqueci">
                    <Button type="button" variant="ghost" size="compact" onclick={() => trocar('esqueci')}>Esqueci a senha</Button>
                  </span>
                {/if}
              {/snippet}
              {#snippet trailing()}
                <Button type="button" variant="ghost" size="compact" onclick={() => (verSenha = !verSenha)}>{verSenha ? 'Ocultar' : 'Mostrar'}</Button>
              {/snippet}
            </Input>
          {/if}
        {/if}

        {#if modo !== 'esqueci'}
          <label class="manter">
            <input name="manter" type="checkbox" bind:checked={manter} />
            Manter conectada neste navegador
          </label>
        {/if}

        {#if erro}<p class="alerta" role="alert">{erro}</p>{/if}

        <div class="enviar">
          <Button type="submit" variant="primary" loading={ocupado}>{rotulo}</Button>
        </div>

        {#if comConta && modo !== 'esqueci'}
          <div class="local">
            <Button type="button" variant="secondary" onclick={() => { semConta = !semConta; erro = ''; }}>
              {semConta ? 'Usar conta Firebase' : 'Continuar sem conta (modo local)'}
            </Button>
          </div>
        {/if}
      </form>
    {/if}
  </section>
</div>

<style>
  .tela
  {
    position: relative;
    min-height: 100dvh;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: var(--space-64) var(--space-16);
    background: var(--color-canvas);
    color: var(--color-ink);
  }
  .tema
  {
    position: absolute;
    top: var(--space-16);
    right: var(--space-16);
  }
  .painel
  {
    width: min(100%, 400px);
    margin: 0;
    display: grid;
    gap: var(--space-24);
    padding: var(--space-32);
    border: 1px solid var(--color-line);
    border-radius: var(--radius-panel);
    background: var(--color-surface);
  }
  .identidade
  {
    display: flex;
    align-items: center;
    gap: var(--space-12);
  }
  .nomes
  {
    min-width: 0;
  }
  .wordmark,
  .frase,
  h1,
  .sub,
  .alerta
  {
    margin: 0;
  }
  .wordmark
  {
    font-family: var(--font-display);
    font-size: var(--font-size-lg);
    font-weight: 600;
    line-height: 1.1;
  }
  .frase
  {
    margin-top: var(--space-4);
    color: var(--color-muted);
    font-family: var(--font-ui);
    font-size: var(--font-size-ui);
  }
  .caixa
  {
    display: grid;
    gap: var(--space-16);
  }
  h1
  {
    font-family: var(--font-display);
    font-size: var(--font-size-md);
    font-weight: 600;
  }
  .sub,
  .manter
  {
    color: var(--color-muted);
    font-family: var(--font-ui);
    font-size: var(--font-size-ui);
  }
  .sub strong
  {
    color: var(--color-ink);
    font-weight: 600;
  }
  .acesso :global([role='group'])
  {
    display: grid;
    grid-template-columns: 1fr 1fr;
    width: 100%;
  }
  .acesso :global([role='group'] button)
  {
    width: 100%;
  }
  .acesso :global([role='group'] button[aria-pressed='true'])
  {
    background: var(--color-hover);
    color: var(--color-ink);
  }
  .esqueci :global(button)
  {
    height: auto;
    min-height: 0;
    padding: 0;
    white-space: nowrap;
    font-size: var(--font-size-xs);
  }
  .manter
  {
    display: flex;
    align-items: center;
    gap: var(--space-8);
    color: var(--color-ink);
  }
  .manter input
  {
    width: var(--space-16);
    height: var(--space-16);
    margin: 0;
    accent-color: var(--color-accent);
  }
  .manter input:focus-visible
  {
    outline: 2px solid var(--color-accent);
    outline-offset: 2px;
  }
  .alerta
  {
    color: var(--color-danger);
    font-family: var(--font-ui);
    font-size: var(--font-size-sm);
  }
  .enviar :global(button),
  .local :global(button)
  {
    width: 100%;
  }
</style>
