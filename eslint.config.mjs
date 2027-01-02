import next from "eslint-config-next";
import nextTs from "eslint-config-next/typescript";

const config = [
  ...next,
  ...nextTs,
  {
    // Paquetes minificados de Hairline generados por scripts/dibujos-web.ts.
    ignores: [".archify/**", "public/dibujos/*.js", ".next/**", ".next-escritorio/**", ".next-web/**", "escritorio-app/**", "dist-escritorio/**", "node_modules/**", "src/generated/**", "next-env.d.ts", "py/**", ".claude/**", "packages/*/dist/**"],
  },
  {
    rules: {
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_", varsIgnorePattern: "^_" }],
    },
  },
];

export default config;
