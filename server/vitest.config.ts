import { defineConfig } from "vitest/config";
import sqlite from "node:module";

export default defineConfig({
  plugins: [
    {
      name: "stub-node-sqlite",
      enforce: "pre",
      resolveId(id) {
        if (id === "node:sqlite" || id === "sqlite") return "\0virtual-node-sqlite";
        return null;
      },
      load(id) {
        if (id === "\0virtual-node-sqlite") {
          return `import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { DatabaseSync, StatementSync, Session, constants, backup } = require("node:sqlite");
export { DatabaseSync, StatementSync, Session, constants, backup };`;
        }
        return null;
      },
    },
  ],
  test: {
    include: ["test/**/*.test.ts"],
    environment: "node",
    testTimeout: 20000,
  },
});
