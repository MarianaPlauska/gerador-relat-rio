<script lang="ts">
  import Button from '#lib/ui/Button.svelte';
  import Field from '#lib/ui/Field.svelte';

  let {
    projeto,
    motivo = $bindable(),
    data = $bindable(),
    texto,
    editouTexto,
    podeSalvar,
    resumo,
    arquivos = [],
    arquivoId = '',
    aoTrocarArquivo,
    pessoaId = '',
    pessoas = [],
    aoPessoa,
    comentario = '',
    aoComentario,
    sugestoes = [],
    aoAplicarSugestao,
    oQueVaiFazer = '',
    aoOQueVaiFazer,
    porque = '',
    aoPorque,
    aoRefazer,
    aoEditarTexto,
    aoSalvar,
    aoLimpar,
  }: {
    projeto: string;
    motivo: string;
    data: string;
    texto: string;
    editouTexto: boolean;
    podeSalvar: boolean;
    resumo: string;
    arquivos?: { id: string; nome: string }[];
    arquivoId?: string;
    aoTrocarArquivo?: (id: string) => void;
    pessoaId?: string;
    pessoas?: { id: string; nome: string }[];
    aoPessoa?: (id: string) => void;
    comentario?: string;
    aoComentario?: (texto: string) => void;
    sugestoes?: string[];
    aoAplicarSugestao?: () => void;
    oQueVaiFazer?: string;
    aoOQueVaiFazer?: (texto: string) => void;
    porque?: string;
    aoPorque?: (texto: string) => void;
    aoRefazer: () => void;
    aoEditarTexto: (texto: string) => void;
    aoSalvar: (destino: 'diario' | 'relatorio' | 'dossie') => void;
    aoLimpar: () => void;
  } = $props();
</script>

<section class="fecho">
  <p class="resumo">{resumo}</p>

  <Field label="Nome deste registro">
    <input class="ui-control" bind:value={motivo} placeholder="Exemplo: fechamento de dezembro" />
  </Field>

  {#if arquivos.length > 1 && aoTrocarArquivo}
    <Field label="Arquivo">
      <select class="ui-control" value={arquivoId} onchange={(evento) => aoTrocarArquivo(evento.currentTarget.value)}>
        {#each arquivos as arquivo (arquivo.id)}
          <option value={arquivo.id}>{arquivo.nome}</option>
        {/each}
      </select>
    </Field>
  {/if}

  <div class="par">
    <Field label="Dia">
      <input class="ui-control" type="date" bind:value={data} />
    </Field>
  {#if aoPessoa}
    <Field label="De quem é">
      <select class="ui-control" value={pessoaId} onchange={(evento) => aoPessoa(evento.currentTarget.value)}>
        <option value="">Várias pessoas</option>
        {#each pessoas as pessoa (pessoa.id)}
          <option value={pessoa.id}>{pessoa.nome}</option>
        {/each}
      </select>
    </Field>
  {/if}
  </div>

  {#if pessoaId && aoOQueVaiFazer && aoPorque}
    <Field label="O que vai fazer na semana">
      <textarea class="ui-control" rows="2" value={oQueVaiFazer} oninput={(evento) => aoOQueVaiFazer(evento.currentTarget.value)} placeholder="As entregas e etapas desta pessoa na semana"></textarea>
    </Field>
    <Field label="Por quê">
      <textarea class="ui-control" rows="2" value={porque} oninput={(evento) => aoPorque(evento.currentTarget.value)} placeholder="Prioridade, prazo, pedido do cliente, risco"></textarea>
    </Field>
  {/if}

  {#if aoComentario}
    <Field label="Comentário (opcional)">
      <textarea class="ui-control" rows="2" value={comentario} oninput={(evento) => aoComentario(evento.currentTarget.value)} placeholder="Dependências, riscos, uso do tempo livre"></textarea>
    </Field>
    {#if sugestoes.length && aoAplicarSugestao}
      <p class="sugestoes">
        {sugestoes.join(' ')}
        <button type="button" class="usar" onclick={aoAplicarSugestao}>Usar no comentário</button>
      </p>
    {/if}
  {/if}

  <details>
    <summary>
      Ver o texto que será guardado
      {#if editouTexto}
        <Button variant="ghost" onclick={(evento) => { evento.preventDefault(); evento.stopPropagation(); aoRefazer(); }}>Refazer</Button>
      {/if}
    </summary>
    <textarea
      class="ui-control"
      rows="4"
      value={texto}
      oninput={(evento) => aoEditarTexto(evento.currentTarget.value)}
      placeholder="Montado a partir dos comentários, ou escrito aqui."
    ></textarea>
  </details>

  <div class="acoes">
    <p>Ao gerar, o registro fica guardado no projeto {projeto}.</p>
    <Button variant="primary" onclick={() => aoSalvar('relatorio')} disabled={!podeSalvar}>
      Gerar relatório da semana
    </Button>
    <Button onclick={() => aoSalvar('dossie')} disabled={!podeSalvar}>
      Gerar relatório de um período
    </Button>
    <div class="menores">
      <Button variant="ghost" onclick={() => aoSalvar('diario')} disabled={!podeSalvar}>Só guardar</Button>
      {#if podeSalvar}
        <Button variant="ghost" onclick={aoLimpar}>Descartar</Button>
      {/if}
    </div>
  </div>
</section>

<style>
  .fecho
  {
    display: grid;
    gap: 12px;
    align-content: start;
  }
  .resumo
  {
    margin: 0;
    color: var(--t-2);
    font-size: var(--font-size-ui);
    font-variant-numeric: tabular-nums;
    line-height: 1.45;
  }
  textarea
  {
    resize: vertical;
    line-height: 1.45;
  }
  .sugestoes
  {
    margin: 0;
    color: var(--t-2);
    font-size: var(--font-size-ui);
    line-height: 1.4;
  }
  summary
  {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    color: var(--t-2);
    font-size: var(--font-size-ui);
    list-style: none;
  }
  summary::-webkit-details-marker,
  summary::marker
  {
    display: none;
    content: '';
  }
  .par
  {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 12px;
  }
  .usar
  {
    display: block;
    min-height: 36px;
    padding: 0;
    border: 0;
    background: transparent;
    color: var(--marca);
    font-size: var(--font-size-ui);
    text-decoration: underline;
    text-underline-offset: 3px;
  }
  .acoes
  {
    position: sticky;
    bottom: 0;
    display: grid;
    gap: 8px;
    padding: 12px 0 8px;
    border-top: 1px solid var(--color-line);
    background: var(--color-canvas);
  }
  .acoes p
  {
    margin: 0;
    color: var(--t-2);
    font-size: var(--font-size-label);
    line-height: 1.4;
  }
  .menores { display: flex; justify-content: space-between; }
  @media (width <= 840px) { .acoes { bottom: var(--status-altura); } }
</style>
