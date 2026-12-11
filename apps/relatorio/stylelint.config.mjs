/** @type {import('stylelint').Config} */
export default {
  extends: ['stylelint-config-standard', 'stylelint-config-html/svelte'],
  plugins: ['stylelint-declaration-strict-value'],
  ignoreFiles: [
    'src/routes/**',
    '!src/routes/entrar/**',
    '!src/routes/+page.svelte',
    '!src/routes/painel/**',
    '!src/routes/semana/**',
    '!src/routes/ritual/**',
    '!src/routes/consultor/**',
    '!src/routes/relatorio/**',
    '!src/routes/modelos/**',
    '!src/routes/vivos/**',
    '!src/routes/ler/**',
    '!src/routes/dossie/**',
    'src/lib/brand/**',
    'src/lib/brand-lab/**',
    'src/lib/fluxo/**',
    'src/lib/painel/**',
    'src/lib/inicio/**',
    'src/lib/semana/**',
    'src/lib/planilhas/**',
    'src/lib/calendario/**',
    'src/lib/consultor/**',
    'src/lib/modelos/**',
    'src/app.css',
    'src/**/*.ts',
  ],
  rules: {
    'scale-unlimited/declaration-strict-value': [
      ['/color$/', 'fill', 'stroke', 'font-family', 'font-size', 'border-radius', 'z-index', 'box-shadow'],
      {
        ignoreValues: {
          '': ['inherit', 'transparent', 'currentColor', 'none', '0', 'auto'],
        },
      },
    ],
    'declaration-property-value-disallowed-list': {
      '/.*/': ['/var\\(--prim-/'],
    },
    'selector-pseudo-class-no-unknown': [true, { ignorePseudoClasses: ['global'] }],
    'custom-property-pattern': null,
    'selector-class-pattern': null,
    'declaration-property-value-keyword-no-deprecated': null,
    'media-query-no-invalid': null,
    // O contrato T3 escreve oklch(0.960 0.006 210), não a forma percentual do stylelint.
    'lightness-notation': null,
    'hue-degree-notation': null,
    'declaration-empty-line-before': null,
    'custom-property-empty-line-before': null,
    'rule-empty-line-before': null,
    'at-rule-empty-line-before': null,
    'no-descending-specificity': null,
    'value-keyword-case': null,
  },
  overrides: [
    {
      files: ['**/tokens.css', 'src/lib/ui/tokens.css'],
      rules: {
        'scale-unlimited/declaration-strict-value': null,
        'declaration-property-value-disallowed-list': null,
      },
    },
  ],
};
