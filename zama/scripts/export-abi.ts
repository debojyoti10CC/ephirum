import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const contracts = ["EphirumArena", "EphirumTestToken"] as const;

/** Export local compiled interfaces only; this does not certify a deployment. */
export function exportAbis(
  artifactRoot = resolve(__dirname, "../artifacts/contracts"),
  outputRoot = resolve(__dirname, "../../app/src/lib/zama/abi"),
): void {
  // Read and validate every artifact before changing any output.
  const outputs = contracts.map((name) => {
    const path = resolve(artifactRoot, `${name}.sol`, `${name}.json`);
    const artifact = JSON.parse(readFileSync(path, "utf8"));
    if (artifact.contractName !== name || !Array.isArray(artifact.abi)) {
      throw new Error(`Invalid compiled ABI artifact for ${name}`);
    }
    return { name, content: `${JSON.stringify(artifact.abi, null, 2)}\n` };
  });
  mkdirSync(outputRoot, { recursive: true });
  for (const { name, content } of outputs) {
    writeFileSync(resolve(outputRoot, `${name}.json`), content);
  }
}

if (require.main === module) {
  exportAbis();
  console.log("Exported local Ephirum ABIs (not deployment evidence).");
}
