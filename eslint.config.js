import js from '@eslint/js';
import prettier from 'eslint-config-prettier';
import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default tseslint.config(
    { ignores: ['dist', 'src-tauri/target', 'src-tauri/gen'] },
    {
        files: ['**/*.{ts,tsx}'],
        extends: [js.configs.recommended, ...tseslint.configs.strict, prettier],
        languageOptions: { globals: globals.browser },
        plugins: { 'react-hooks': reactHooks },
        rules: {
            ...reactHooks.configs.recommended.rules,
            // ARCHITECTURE.md §2: every invoke goes through src/lib/ipc.ts
            'no-restricted-imports': [
                'error',
                {
                    paths: [
                        {
                            name: '@tauri-apps/api/core',
                            message: 'Call Rust through src/lib/ipc.ts.',
                        },
                    ],
                },
            ],
        },
    },
    {
        files: ['src/lib/ipc.ts'],
        rules: { 'no-restricted-imports': 'off' },
    },
);
