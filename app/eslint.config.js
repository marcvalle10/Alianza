const tseslint = require('typescript-eslint');
module.exports = tseslint.config(
  { ignores: ['dist/**', 'dist-v13/**', 'node_modules/**', 'eslint.config.js'] },
  ...tseslint.configs.recommended,
);
