import tseslint from "typescript-eslint";

export default [
  ...tseslint.configs.recommended,
  {
    ignores: ["dist/**", "build/**", "playwright-report/**", "node_modules/**", ".next/**"],
  },
];
