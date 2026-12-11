import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
  ]),
  // Elmanassa Resume loads each screen's data from its own API when it opens (an effect that stores the answer) and compares edits with the last saved copy kept in a ref:
  // both are deliberate, so the two React Compiler hints about them are off for these folders only.
  {
    files: ["app/t-platform/employee/**", "components/resume/**", "lib/resume/**"],
    rules: { "react-hooks/set-state-in-effect": "off", "react-hooks/refs": "off" },
  },
]);

export default eslintConfig;
