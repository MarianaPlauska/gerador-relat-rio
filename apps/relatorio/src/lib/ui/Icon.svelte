<script lang="ts">
  export type NomeIcone =
    | 'search'
    | 'sun'
    | 'moon'
    | 'sidebar'
    | 'chevron'
    | 'upload'
    | 'alert'
    | 'calendar'
    | 'close'
    | 'check'
    | 'copy'
    | 'pdf'
    | 'team'
    | 'home'
    | 'rows'
    | 'sliders'
    | 'sheet'
    | 'external'
    | 'trash'
    | 'edit'
    | 'audit'
    | 'more'
    | 'arrowLeft'
    | 'arrowRight'
    | 'undo'
    | 'lock'
    | 'plus'
    | 'play'
    | 'pause'
    | 'ask';

  let { name, size = 16 }: { name: NomeIcone; size?: 16 | 20 } = $props();
</script>

<svg class="icone" width={size} height={size} viewBox={size === 20 ? '0 0 20 20' : '0 0 16 16'} aria-hidden="true">
  <g transform={size === 20 ? 'translate(2 2)' : undefined}>
  {#if name === 'search'}
    <circle cx="7" cy="7" r="4" />
    <path d="m10.2 10.2 3 3" />
  {:else if name === 'sun'}
    <circle cx="8" cy="8" r="2.5" />
    <path d="M8 1.5v2M8 12.5v2M1.5 8h2M12.5 8h2M3.2 3.2l1.4 1.4M11.4 11.4l1.4 1.4M3.2 12.8l1.4-1.4M11.4 4.6l1.4-1.4" />
  {:else if name === 'moon'}
    <path d="M10 2.2A5.2 5.2 0 1 0 13.8 10 4.2 4.2 0 0 1 10 2.2z" />
  {:else if name === 'sidebar'}
    <rect x="2" y="2.5" width="12" height="11" rx="1" />
    <path d="M6 2.5v11" />
  {:else if name === 'chevron'}
    <path d="m4 6 4 4 4-4" />
  {:else if name === 'upload'}
    <path d="M8 11V3M5 6l3-3 3 3M3 13h10" />
  {:else if name === 'alert'}
    <path d="M8 2.5 14 13H2z" />
    <path d="M8 6.5v3" />
  {:else if name === 'calendar'}
    <rect x="2.5" y="3.5" width="11" height="10" rx="1" />
    <path d="M2.5 6.5h11M5.5 2.5v2M10.5 2.5v2" />
  {:else if name === 'close'}
    <path d="m4 4 8 8M12 4 4 12" />
  {:else if name === 'check'}
    <path d="m3.5 8.5 3 3 6-6.5" />
  {:else if name === 'copy'}
    <rect x="5" y="5" width="8" height="8" rx="1" />
    <path d="M3 11V3.5A.5.5 0 0 1 3.5 3H11" />
  {:else if name === 'external'}
    <path d="M9 2.5h4.5V7M13.2 2.8 7 9" />
    <path d="M12 8.5v4A1.5 1.5 0 0 1 10.5 14h-7A1.5 1.5 0 0 1 2 12.5v-7A1.5 1.5 0 0 1 3.5 4H8" />
  {:else if name === 'trash'}
    <path d="M2.5 4.5h11M6 4.5V2.8h4v1.7M4 4.5l.7 9h6.6l.7-9M6.5 7v4M9.5 7v4" />
  {:else if name === 'edit'}
    <path d="m3 11.8-.5 2 2-.5 8-8-1.5-1.5zM9.8 4.5l1.5 1.5M3 14h10" />
  {:else if name === 'ask'}
    <path d="M2.5 3.5h11v7.5H7l-3 2.5V11H2.5z" />
    <path d="M5.5 6.5h5M5.5 8.5h3" />
  {:else if name === 'audit'}
    <path d="M3 13V8M8 13V3.5M13 13V6" />
  {:else if name === 'more'}
    <circle cx="3" cy="8" r=".8" /><circle cx="8" cy="8" r=".8" /><circle cx="13" cy="8" r=".8" />
  {:else if name === 'arrowLeft'}
    <path d="M13 8H3M7 4l-4 4 4 4" />
  {:else if name === 'arrowRight'}
    <path d="M3 8h10M9 4l4 4-4 4" />
  {:else if name === 'undo'}
    <path d="M6.2 4.2 3.2 6.4 6.2 8.6" />
    <path d="M3.6 6.4h5.2a3.6 3.6 0 1 1 0 7.2H6" />
  {:else if name === 'lock'}
    <rect x="3.5" y="7" width="9" height="6.5" rx="1" />
    <path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2" />
  {:else if name === 'plus'}
    <path d="M8 3v10M3 8h10" />
  {:else if name === 'play'}
    <path d="M5 3.2v9.6L12.5 8z" />
  {:else if name === 'pause'}
    <path d="M5.5 3.5v9M10.5 3.5v9" />
  {:else if name === 'pdf'}
    <path d="M4 2.5h5l3 3V13.5H4z" />
    <path d="M9 2.5v3h3M6 9h4M6 11h3" />
  {:else if name === 'sheet'}
    <rect x="2.5" y="2.5" width="11" height="11" rx="1" />
    <path d="M2.5 6h11M2.5 9.5h11M6.5 6v7.5" />
  {:else if name === 'home'}
    <path d="M2.5 7.2 8 2.8l5.5 4.4" />
    <path d="M4 7.2V13h3.2V9.2h1.6V13H12V7.2" />
  {:else if name === 'rows'}
    <path d="M2.5 4.5h11M2.5 8h11M2.5 11.5h11" />
  {:else if name === 'sliders'}
    <path d="M2.5 4.5h11M2.5 8h11M2.5 11.5h11" />
    <path d="M6 3.2v2.6M10.5 6.7v2.6M5.5 10.2v2.6" />
  {:else}
    <circle cx="6" cy="6" r="2" />
    <circle cx="11" cy="6.5" r="1.6" />
    <path d="M2.5 13c.4-2 2-3 3.5-3s3.1 1 3.5 3M9.2 13c.2-1.4 1.2-2.2 2.3-2.2 1 0 1.8.6 2.2 2.2" />
  {/if}
  </g>
</svg>

<style>
  @layer primitives {
    .icone
    {
      display: block;
      flex: none;
      fill: none;
      stroke: currentColor;
      stroke-width: 1.5px;
      stroke-linecap: round;
      stroke-linejoin: round;
      vector-effect: non-scaling-stroke;
    }
  }
</style>
