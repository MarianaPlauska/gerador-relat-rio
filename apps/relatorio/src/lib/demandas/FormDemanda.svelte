<script lang="ts" module>
  import type { CamposDemanda, Complexidade } from './crudDemandas.ts';

  export interface Rascunho
  {
    titulo: string;
    descricao: string;
    modulo: string;
    tipo: string;
    responsavel: string;
    prioridade: string;
    complexidade: string;
    horas: string;
    prazo: string;
    etapa: string;
    status: string;
    dependeDe: string;
    criterios: string;
    prUrl: string;
  }

  export function rascunhoDe(c?: CamposDemanda): Rascunho
  {
    return {
      titulo: c?.titulo ?? '',
      descricao: c?.descricao ?? '',
      modulo: c?.modulo ?? '',
      tipo: c?.tipo ?? '',
      responsavel: c?.responsavel ?? '',
      prioridade: c?.prioridade ?? '',
      complexidade: c?.complexidade ? String(c.complexidade) : '',
      horas: c?.horasNominais !== undefined ? String(c.horasNominais) : '',
      prazo: c?.prazo ?? '',
      etapa: c?.etapaAtual ?? '',
      status: c?.status ?? 'Novo',
      dependeDe: (c?.dependeDe ?? []).join(', '),
      criterios: (c?.criteriosAceite ?? []).join('\n'),
      prUrl: c?.prUrl ?? '',
    };
  }

  const lista = (texto: string, separador: RegExp) => texto.split(separador).map((t) => t.trim()).filter(Boolean);

  export function camposDoRascunho(r: Rascunho): CamposDemanda
  {
    const horas = Number(r.horas.replace(',', '.'));
    return {
      titulo: r.titulo,
      descricao: r.descricao,
      modulo: r.modulo,
      tipo: r.tipo,
      responsavel: r.responsavel || undefined,
      prioridade: r.prioridade,
      complexidade: r.complexidade ? (Number(r.complexidade) as Complexidade) : undefined,
      horasNominais: r.horas.trim() && Number.isFinite(horas) && horas >= 0 ? horas : undefined,
      prazo: r.prazo,
      etapaAtual: r.etapa,
      status: r.status,
      dependeDe: lista(r.dependeDe.toUpperCase(), /[,;\s]+/),
      criteriosAceite: lista(r.criterios, /\n+/),
      prUrl: r.prUrl,
    };
  }
</script>

<script lang="ts">
  import Input from '#lib/ui/Input.svelte';
  import Select from '#lib/ui/Select.svelte';

  let {
    rascunho = $bindable(),
    pessoas,
    statusOpcoes,
  }: {
    rascunho: Rascunho;
    pessoas: { id: string; label: string }[];
    statusOpcoes: string[];
  } = $props();

  const uid = $props.id();
  const opcoes = (itens: string[], vazio: string) => [{ id: '', label: vazio }, ...itens.map((i) => ({ id: i, label: i }))];
</script>

<div class="form">
  <Input label="Título" bind:value={rascunho.titulo} required />

  <label class="area" for="{uid}-descricao">
    <span>Descrição</span>
    <textarea id="{uid}-descricao" rows="3" bind:value={rascunho.descricao}></textarea>
  </label>

  <div class="dupla">
    <Input label="Módulo" bind:value={rascunho.modulo} />
    <Select label="Tipo" bind:value={rascunho.tipo} options={opcoes(['Correção', 'Melhoria', 'Nova funcionalidade', 'Suporte'], 'Sem tipo')} />
  </div>

  <div class="dupla">
    <Select label="Responsável" bind:value={rascunho.responsavel} options={[{ id: '', label: 'Sem responsável' }, ...pessoas]} />
    <Select label="Prioridade" bind:value={rascunho.prioridade} options={opcoes(['Alta', 'Média', 'Baixa'], 'Sem prioridade')} />
  </div>

  <div class="dupla">
    <Select
      label="Complexidade"
      bind:value={rascunho.complexidade}
      options={[{ id: '', label: 'Sem nível' }, { id: '1', label: '1, simples' }, { id: '2', label: '2, média' }, { id: '3', label: '3, alta' }]}
    />
    <Input label="Horas nominais" type="number" min={0} step={0.5} bind:value={rascunho.horas} />
  </div>

  <div class="dupla">
    <Input label="Prazo" type="date" bind:value={rascunho.prazo} />
    <Select label="Status" bind:value={rascunho.status} options={statusOpcoes.map((s) => ({ id: s, label: s }))} />
  </div>

  <Input label="Etapa atual" bind:value={rascunho.etapa} placeholder="Desenvolvimento, Code review, Testes" />
  <Input label="Depende de" bind:value={rascunho.dependeDe} placeholder="DEV-101, DEV-115" />

  <label class="area" for="{uid}-criterios">
    <span>Critérios de aceite, um por linha</span>
    <textarea id="{uid}-criterios" rows="3" bind:value={rascunho.criterios}></textarea>
  </label>

  <Input label="Link do PR ou commit" bind:value={rascunho.prUrl} placeholder="https://" />
</div>

<style>
  .form
  {
    display: flex;
    flex-direction: column;
    gap: var(--space-16);
  }

  .dupla
  {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: var(--space-12);
  }

  .area
  {
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
    font-family: var(--font-ui);
    font-size: var(--font-size-label);
    color: var(--color-muted);
  }

  textarea
  {
    min-height: calc(var(--size-control) * 2);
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

  @media (width <= 640px)
  {
    .dupla
    {
      grid-template-columns: 1fr;
    }
  }
</style>
