import { artifacts } from "hardhat";
import { JsonRpcProvider, Wallet } from "ethers";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync, renameSync } from "node:fs";
import path from "node:path";
import { deployArenaPair, DeploymentRecord, readDeploymentEnvironment } from "../lib/deployment";

async function main() {
  const {rpcUrl, key} = readDeploymentEnvironment(process.env);
  const directory = path.resolve(__dirname, "../deployments");
  const journal = path.join(directory, "sepolia.json");
  if (existsSync(journal)) throw new Error("Deployment journal already exists; investigate before any retry");
  const dirty = execFileSync("git", ["status", "--porcelain", "--", "zama/contracts", "zama/package-lock.json", "zama/hardhat.config.ts"], {cwd:path.resolve(__dirname,"../.."),encoding:"utf8"});
  if (dirty.trim()) throw new Error("Contract sources/configuration must be committed before deployment");
  const sourceCommit = execFileSync("git", ["rev-parse", "HEAD"], {encoding:"utf8"}).trim();
  const provider = new JsonRpcProvider(rpcUrl);
  try {
    if ((await provider.getNetwork()).chainId !== 11155111n) throw new Error("Refusing non-Sepolia RPC");
    const signer = new Wallet(key, provider);
    if (await provider.getBalance(signer.address) === 0n) throw new Error("Dedicated signer is not funded");
    const token = await artifacts.readArtifact("EphirumTestToken");
    const arena = await artifacts.readArtifact("EphirumArena");
    const manifest = {chainId:11155111, sourceCommit, signer:signer.address, status:"incomplete",
      sourceVerification:"pending", liveLifecycle:"unverified", recordedAt:new Date().toISOString(), contracts:{} as Record<string,DeploymentRecord>};
    mkdirSync(directory,{recursive:true});
    writeFileSync(journal,JSON.stringify(manifest,null,2)+"\n",{flag:"wx"});
    const persist = () => {
      const temporary = `${journal}.tmp`;
      writeFileSync(temporary,JSON.stringify(manifest,null,2)+"\n",{flag:"wx"});
      renameSync(temporary,journal);
    };
    await deployArenaPair(signer,token,arena,(name,record)=>{manifest.contracts[name]=record;persist();});
    manifest.status="deployed";persist();
    console.log("Contracts deployed; source verification and live lifecycle remain pending. Journal:",journal);
  } finally {provider.destroy();}
}

main().catch(() => {
  // Provider errors may embed credential-bearing URLs or signed request payloads.
  console.error("Deployment stopped. Check configuration and deployments/sepolia.json before any retry; no automatic resubmission.");
  process.exitCode=1;
});
