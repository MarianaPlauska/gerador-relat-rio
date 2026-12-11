import babelParser from '@babel/eslint-parser';
import svelte from 'eslint-plugin-svelte';

const alvos = ['src/lib/ui/**/*.svelte', 'src/lib/dossie/**/*.svelte', 'src/lib/brand-lab/**/*.svelte', 'src/lib/shell/**/*.svelte', 'src/routes/brand-lab/**/*.svelte', 'src/routes/ui-kit/**/*.svelte', 'src/routes/entrar/**/*.svelte', 'src/routes/semana/**/*.svelte', 'src/routes/ritual/**/*.svelte', 'src/routes/consultor/**/*.svelte', 'src/routes/relatorio/**/*.svelte', 'src/routes/dossie/**/*.svelte'];

export default [
  ...svelte.configs['flat/base'],
  {
    files: ['**/*.svelte'],
    languageOptions: {
      parserOptions: {
        parser: babelParser,
        requireConfigFile: false,
        babelOptions: {
          babelrc: false,
          configFile: false,
          parserOpts: {
            plugins: ['typescript'],
          },
        },
      },
    },
  },
  {
    files: alvos,
    rules: {
      'svelte/no-inline-styles': ['error', { allowTransitions: true }],
      'svelte/button-has-type': 'error',
    },
  },
];
