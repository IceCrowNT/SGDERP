import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";
import moduleBoundaries from "./scripts/eslint-module-boundaries.mjs";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    files: ["src/{lib,actions,app/api,app/media}/**/*.{ts,tsx,js,mjs,cjs,mts,cts}", "src/middleware.ts"],
    plugins: { sdg: { rules: { "module-boundaries": moduleBoundaries } } },
    rules: { "sdg/module-boundaries": "error" },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "outputs/**",
    "output/**",
    "ouput/**",
    "tmp/**",
    "temp/**",
    "next-env.d.ts",
  ]),
]);

export default eslintConfig;
