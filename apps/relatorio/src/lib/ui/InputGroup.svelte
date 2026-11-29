<script lang="ts">
  let {
    value = $bindable(''),
    placeholder,
    label,
    actionLabel = 'Adicionar',
    disabled = false,
    onaction,
  }: {
    value?: string;
    placeholder: string;
    label: string;
    actionLabel?: string;
    disabled?: boolean;
    onaction: () => void;
  } = $props();

  function tecla(evento: KeyboardEvent)
  {
    if (evento.key !== 'Enter' || disabled) return;
    evento.preventDefault();
    onaction();
  }
</script>

<div class="grupo">
  <input
    class="ui-control"
    bind:value
    {placeholder}
    aria-label={label}
    onkeydown={tecla}
  />
  <button
    type="button"
    class="ui-button acao"
    aria-label={actionLabel}
    title={actionLabel}
    {disabled}
    onclick={onaction}
  >
    <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 4v12M4 10h12" /></svg>
  </button>
</div>

<style>
  .grupo
  {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 36px;
  }
  input
  {
    border-radius: var(--raio-controle) 0 0 var(--raio-controle);
  }
  .acao
  {
    min-width: 36px;
    padding: 0;
    border-left: 0;
    border-radius: 0 var(--raio-controle) var(--raio-controle) 0;
  }
  svg
  {
    width: 16px;
    height: 16px;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.5;
    stroke-linecap: round;
  }
</style>
