import tseslint from "typescript-eslint";

export default tseslint.config(
  { ignores: ["dist/", "node_modules/", "playwright-report/", "test-results/", "coverage/", "data/", ".agents/skills/"] },
  ...tseslint.configs.recommended,
);
