import next from "eslint-config-next";
import nextTs from "eslint-config-next/typescript";

const config = [
  ...next,
  ...nextTs,
  {
    ignores: [".next/**", ".next-escritorio/**", ".next-web/**", "escritorio-app/**", "dist-escritorio/**", "node_modules/**", "src/generated/**", "next-env.d.ts", "py/**", ".claude/**", "packages/*/dist/**", "public/archify/three.min.js"],
  },
  {
    rules: {
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_", varsIgnorePattern: "^_" }],
    },
  },
];

export default config;
