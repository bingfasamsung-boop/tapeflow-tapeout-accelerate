import path from "path";
import commonjs from "@rollup/plugin-commonjs";
import { nodeResolve } from "@rollup/plugin-node-resolve";
import typescript from "@rollup/plugin-typescript";
import json from "@rollup/plugin-json";
import alias from "@rollup/plugin-alias";

export default {
  input: "src/tapeflow.browser.ts",
  output: {
    file: path.resolve("../../../../web/vendor/tapeflow-privacy-sdk.js"),
    format: "iife",
    name: "TapeFlowPrivacy",
    sourcemap: true,
    inlineDynamicImports: true,
    footer: "window.TapeFlowPrivacy = TapeFlowPrivacy;",
  },
  plugins: [
    alias({
      entries: [
        { find: "assert", replacement: path.resolve("src/browser/assert.cjs") },
        { find: /^\.\/fetchArtifacts\.js$/, replacement: path.resolve("src/circuits/fetchArtifacts.tapeflow.ts") },
      ],
    }),
    nodeResolve({ browser: true, preferBuiltins: false }),
    commonjs({ requireReturnsDefault: "auto" }),
    json(),
    typescript({
      tsconfig: path.resolve("./tsconfig.build.json"),
      declaration: false,
      noEmit: true,
      outputToFilesystem: false,
      include: ["src/**/*.ts", "src/**/*.js"],
      exclude: ["test/**/*", "**/*.spec.ts", "vitest.config.ts"],
    }),
  ],
};
