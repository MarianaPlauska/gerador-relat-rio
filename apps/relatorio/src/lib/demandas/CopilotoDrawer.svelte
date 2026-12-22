<script lang="ts">
  import { goto } from '$app/navigation';
  import { page } from '$app/state';
  import { agoraLocal } from '@supervisao/core';
  import { carregar, salvar } from '#lib/armazenamento.ts';
  import { anonimizarTexto } from '#lib/correlacao/dossie.ts';
  import Button from '#lib/ui/Button.svelte';
  import Icon from '#lib/ui/Icon.svelte';
  import IconButton from '#lib/ui/IconButton.svelte';
  import SideDrawer from '#lib/ui/SideDrawer.svelte';
  import Tabs from '#lib/ui/Tabs.svelte';
  import { lerSessao } from '#lib/sessao.ts';
  import AbaFazer from './AbaFazer.svelte';
  import { camposAtuais, camposDaSugestao, mudancas, snapshotCopiloto, type DemandaSugerida, type Mudanca } from './assistente.ts';
  import { criarDemanda, editarDemanda, type CamposDemanda, type DadosOrbis } from './crudDemandas.ts';

  let { projeto }: { projeto: string } = $props();

  interface Previa
  {
    sugestao: DemandaSugerida;
    existe: boolean;
    depois: CamposDemanda;
    lista: Mudanca[];
    marcada: boolean;
  }

  let aberto = $state(false);
  let aba = $state('fazer');
  let pergunta = $state('');
  let resposta = $state('');
  let citados = $state<string[]>([]);
  let texto = $state('');
  let resumo = $state('');
  let previas = $state<Previa[]>([]);
  let carregando = $state(false);
  let erro = $state('');
  let aviso = $state('');

  const uid = $props.id();
  const marcadas = $derived(previas.filter((p) => p.marcada && p.lista.length));

  async function chamar<T>(rota: string, corpo: unknown): Promise<T | undefined>
  {
    carregando = true;
    erro = '';
    aviso = '';
    try
    {
      const r = await fetch(rota, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(corpo) });
      const json = await r.json().catch(() => ({ erro: 'Resposta inválida do servidor.' }));
      if (!r.ok) erro = json.erro ?? 'O assistente não respondeu.';
      else if (json.disponivel === false) erro = json.mensagem;
      else return json as T;
    }
    catch
    {
      erro = 'Sem conexão com o servidor.';
    }
    finally
    {
      carregando = false;
    }
    return undefined;
  }

  async function perguntar()
  {
    if (!pergunta.trim()) return;
    resposta = '';
    const saida = await chamar<{ resposta: string; citados: string[] }>('/api/ia/copiloto', {
      pergunta: anonimizarTexto(pergunta.trim()),
      snapshot: snapshotCopiloto(carregar(), projeto),
    });
    if (saida)
    {
      resposta = saida.resposta;
      citados = saida.citados;
    }
  }

  async function transformar()
  {
    if (!texto.trim()) return;
    previas = [];
    const saida = await chamar<{ demandasSugeridas: DemandaSugerida[]; resumo: string }>('/api/ia/estruturar-demanda', {
      texto: anonimizarTexto(texto.trim()),
      hoje: agoraLocal().slice(0, 10),
    });
    if (!saida) return;
    const dados = carregar() as DadosOrbis;
    resumo = saida.resumo;
    previas = saida.demandasSugeridas.map((s) =>
    {
      const atual = camposAtuais(dados, s.codigo, projeto);
      const depois = camposDaSugestao(s, atual);
      return { sugestao: s, existe: !!atual, depois, lista: mudancas(atual, depois), marcada: true };
    });
    if (!previas.length) erro = 'O texto não gerou nenhuma demanda.';
  }

  function aprovar()
  {
    const dados = carregar() as DadosOrbis;
    const por = lerSessao()?.nome || dados.identificacao.elaboradoPor || 'Sem nome';
    const em = agoraLocal();
    const feitos: string[] = [];
    for (const p of marcadas)
    {
      const card = p.existe && p.sugestao.codigo
        ? editarDemanda(dados, p.sugestao.codigo, p.depois, por, em, projeto)
        : criarDemanda(dados, p.depois, por, em, projeto);
      feitos.push(card.codigo);
    }
    salvar(dados);
    previas = [];
    texto = '';
    aviso = `Salvas: ${feitos.join(', ')}.`;
    if (page.url.pathname !== '/demandas') void goto('/demandas');
  }
</script>

<IconButton label="Assistente Orbis" variant="ghost" size="compact" expanded={aberto} onclick={() => (aberto = !aberto)}>
  {#snippet icon()}<Icon name="ask" />{/snippet}
</IconButton>

<SideDrawer bind:open={aberto} title="Assistente Orbis" wide>
  <div class="corpo">
    <Tabs label="Modo do assistente" bind:value={aba} items={[{ id: 'fazer', label: 'Fazer' }, { id: 'perguntar', label: 'Perguntar' }, { id: 'texto', label: 'Transformar texto em card' }]} />

    {#if aba === 'fazer'}
      <AbaFazer {projeto} />
    {:else if aba === 'perguntar'}
      <form
        class="bloco"
        onsubmit={(e) =>
        {
          e.preventDefault();
          void perguntar();
        }}
      >
        <label for="{uid}-pergunta">Pergunta sobre os números de {projeto}</label>
        <textarea id="{uid}-pergunta" rows="3" maxlength="500" bind:value={pergunta} placeholder="O que eu posso adiar sem quebrar cliente?"></textarea>
        <p class="nota">A IA lê os números já calculados, sem nomes de pessoas, e não refaz contas.</p>
        <div class="rodape"><Button variant="primary" type="submit" loading={carregando} disabled={!pergunta.trim()}>Perguntar</Button></div>
      </form>
      {#if resposta}
        <section class="resposta" aria-live="polite">
          <p>{resposta}</p>
          {#if citados.length}
            <p class="nota">Citadas: {#each citados as c, i (c)}<a href="/demandas?q={c}">{c}</a>{i < citados.length - 1 ? ', ' : ''}{/each}</p>
          {/if}
        </section>
      {/if}
    {:else}
      <form
        class="bloco"
        onsubmit={(e) =>
        {
          e.preventDefault();
          void transformar();
        }}
      >
        <label for="{uid}-texto">Mensagem, e-mail ou ata</label>
        <textarea id="{uid}-texto" rows="7" maxlength="12000" bind:value={texto}></textarea>
        <p class="nota">E-mail, CPF, CNPJ e telefone saem do texto antes do envio.</p>
        <div class="rodape"><Button type="submit" loading={carregando} disabled={!texto.trim()}>Gerar prévia</Button></div>
      </form>

      {#if previas.length}
        <section class="previas" aria-label="Prévia antes e depois">
          {#if resumo}<p class="nota">{resumo}</p>{/if}
          {#each previas as p, i (i)}
            <div class="previa">
              <label class="marca">
                <input type="checkbox" bind:checked={p.marcada} disabled={!p.lista.length} />
                <b>{p.existe ? `Atualizar ${p.sugestao.codigo}` : 'Nova demanda'}</b>
                {#if !p.lista.length}<span class="nota">sem mudança</span>{/if}
              </label>
              <table>
                <thead><tr><th>Campo</th><th>Antes</th><th>Depois</th></tr></thead>
                <tbody>
                  {#each p.lista as m (m.campo)}
                    <tr><td>{m.campo}</td><td class="antes">{m.antes || 'vazio'}</td><td>{m.depois || 'vazio'}</td></tr>
                  {/each}
                </tbody>
              </table>
            </div>
          {/each}
          <div class="rodape">
            <Button variant="primary" disabled={!marcadas.length} onclick={aprovar}>Aprovar {marcadas.length}</Button>
          </div>
        </section>
      {/if}
    {/if}

    {#if erro}<p class="erro" role="alert">{erro}</p>{/if}
    {#if aviso}<p class="ok" role="status">{aviso}</p>{/if}
  </div>
</SideDrawer>

<style>
  .corpo,
  .bloco,
  .previas
  {
    display: flex;
    flex-direction: column;
    gap: var(--space-12);
  }

  label,
  .nota
  {
    margin: 0;
    color: var(--color-muted);
    font-family: var(--font-ui);
    font-size: var(--font-size-label);
  }

  textarea
  {
    padding: var(--space-8);
    resize: vertical;
    border: 1px solid var(--color-line-strong);
    border-radius: var(--radius-control);
    background: var(--color-field);
    color: var(--color-ink);
    font-family: var(--font-ui);
    font-size: var(--font-size-ui);
  }

  textarea:focus-visible
  {
    outline: none;
    box-shadow: var(--shadow-focus);
  }

  .rodape
  {
    display: flex;
    justify-content: flex-end;
  }

  .resposta
  {
    padding-top: var(--space-12);
    border-top: 1px solid var(--color-line);
  }

  .resposta p
  {
    margin: 0 0 var(--space-8);
    color: var(--color-ink);
    font-family: var(--font-ui);
    font-size: var(--font-size-ui);
    line-height: 1.5;
  }

  .resposta a
  {
    color: var(--color-accent);
  }

  .previa
  {
    padding-top: var(--space-12);
    border-top: 1px solid var(--color-line);
  }

  .marca
  {
    display: flex;
    align-items: center;
    gap: var(--space-8);
    min-height: var(--size-control);
    color: var(--color-ink);
    font-size: var(--font-size-ui);
  }

  table
  {
    width: 100%;
    border-collapse: collapse;
    font-family: var(--font-ui);
    font-size: var(--font-size-ui);
  }

  th,
  td
  {
    padding: var(--space-4) var(--space-8);
    border-bottom: 1px solid var(--color-line);
    color: var(--color-ink);
    text-align: left;
    vertical-align: top;
  }

  th
  {
    color: var(--color-muted);
    font-size: var(--font-size-label);
    font-weight: 600;
  }

  .antes
  {
    color: var(--color-muted);
  }

  .erro,
  .ok
  {
    margin: 0;
    font-family: var(--font-ui);
    font-size: var(--font-size-ui);
  }

  .erro
  {
    color: var(--color-danger);
  }

  .ok
  {
    color: var(--color-ok);
  }
</style>
