import { builtinModules } from "node:module";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { rm } from "node:fs/promises";
import { build } from "vite";

const __dirname = dirname(fileURLToPath(import.meta.url));
const appRoot = resolve(__dirname, "..");
const outDir = resolve(__dirname, "dist");

const nodeExternals = new Set([
  ...builtinModules,
  ...builtinModules.map((m) => `node:${m}`),
]);

function isExternal(id) {
  if (id === "ethers" || id.startsWith("ethers/")) return true;
  return nodeExternals.has(id);
}

const entries = [
  { name: "api", input: resolve(__dirname, "api.ts"), fileName: "api.mjs" },
  { name: "worker", input: resolve(__dirname, "worker.ts"), fileName: "worker.mjs" },
];

export async function buildAppwriteFunctions() {
  await rm(outDir, { recursive: true, force: true });

  for (const entry of entries) {
    await build({
      root: appRoot,
      configFile: false,
      publicDir: false,
      logLevel: "info",
      resolve: {
        conditions: ["node", "import", "module", "default"],
      },
      build: {
        outDir,
        emptyOutDir: false,
        target: "node22",
        sourcemap: false,
        minify: false,
        ssr: entry.input,
        rolldownOptions: {
          external: isExternal,
          output: {
            format: "es",
            entryFileNames: entry.fileName,
            codeSplitting: false,
          },
        },
      },
      ssr: {
        target: "node",
        noExternal: true,
        external: ["ethers", ...nodeExternals],
      },
    });
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  buildAppwriteFunctions().catch((err) => {
    console.error("[appwrite/build] Build failed:", err);
    process.exitCode = 1;
  });
}
