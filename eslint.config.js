import js from '@eslint/js'
import globals from 'globals'
import tseslint from 'typescript-eslint'
import pluginVue from 'eslint-plugin-vue'
import prettier from 'eslint-config-prettier'

export default tseslint.config(
  {
    ignores: ['dist/**', 'node_modules/**', 'out/**', 'scripts/**'],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  ...pluginVue.configs['flat/recommended'],
  {
    files: ['**/*.vue'],
    languageOptions: {
      parserOptions: { parser: tseslint.parser },
    },
  },
  {
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'module',
      globals: globals.browser,
    },
    rules: {
      // 项目日志仅允许 warn/error；其余 console 属调试残留
      'no-console': ['warn', { allow: ['warn', 'error'] }],
      'prefer-const': 'error',
      'no-var': 'error',
      eqeqeq: ['warn', 'always', { null: 'ignore' }],
      // tsc 的 noUnusedLocals/noUnusedParameters 已覆盖，避免重复报告
      '@typescript-eslint/no-unused-vars': 'off',
      // 存量清零后升为 error
      '@typescript-eslint/no-explicit-any': 'warn',
      // 入口组件名单词命名是有意为之
      'vue/multi-word-component-names': 'off',
    },
  },
  // 必须放在最后：关闭所有与 Prettier 排版冲突的 stylistic 规则
  prettier,
)
