import js from '@eslint/js'
import globals from 'globals'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import tseslint from 'typescript-eslint'
import { defineConfig, globalIgnores } from 'eslint/config'

const typeChecked = {
  extends: [js.configs.recommended, tseslint.configs.recommendedTypeChecked],
  languageOptions: {
    parserOptions: {
      projectService: true,
      tsconfigRootDir: import.meta.dirname,
    },
  },
}

export default defineConfig([
  globalIgnores(['dist', 'dist-electron', 'release', 'reference', 'data']),
  {
    // Renderer (browser / Electron window)
    files: ['src/renderer/**/*.{ts,tsx}', 'src/shared/**/*.ts'],
    ...typeChecked,
    extends: [...typeChecked.extends, reactHooks.configs.flat.recommended, reactRefresh.configs.vite],
    languageOptions: { ...typeChecked.languageOptions, globals: globals.browser },
  },
  {
    // Backend, Electron main process, scripts and tool configs (Node)
    files: ['src/backend/**/*.ts', 'src/electron/**/*.ts', 'scripts/**/*.ts', 'tests/**/*.ts', '*.config.ts'],
    ...typeChecked,
    languageOptions: { ...typeChecked.languageOptions, globals: globals.node },
  },
])
