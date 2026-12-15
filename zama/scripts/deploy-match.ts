import { artifacts } from "hardhat";
import { Contract, ContractFactory, getCreateAddress, isAddress, JsonRpcProvider, keccak256, Wallet, ZeroAddress } from "ethers";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import { DeploymentRecord, readDeploymentEnvironment } from "../lib/deployment";

function resolveTokenAddress(directory: string, env: NodeJS.ProcessEnv): string {
  if (env.EPHIRUM_MATCH_TOKEN_ADDRESS) {
    if (!isAddress(env.EPHIRUM_MATCH_TOKEN_ADDRESS) || env.EPHIRUM_MATCH_TOKEN_ADDRESS === ZeroAddress) {
      throw new Error("Invalid EPHIRUM_MATCH_TOKEN_ADDRESS");
    }
    return env.EPHIRUM_MATCH_TOKEN_ADDRESS;
  }
  const anchorPath = path.join(directory, "sepolia.json");
  if (!existsSync(anchorPath)) {
    throw new Error("Provide EPHIRUM_MATCH_TOKEN_ADDRESS or existing deployments/sepolia.json");
  }
  const anchor = JSON.parse(readFileSync(anchorPath, "utf8")) as {
    contracts?: { EphirumTestToken?: { address?: string } };
  };
  const address = anchor.contracts?.EphirumTestToken?.address;
  if (!address || !isAddress(address) || address === ZeroAddress) {
    throw new Error("Missing EphirumTestToken address in deployments/sepolia.json");
  }
  return address;
}

function resolveAuthorityAddress(env: NodeJS.ProcessEnv): string {
  const authority = env.EPHIRUM_MATCH_AUTHORITY_ADDRESS;
  if (!authority || !isAddress(authority) || authority === ZeroAddress) {
    throw new Error("Explicit non-zero EPHIRUM_MATCH_AUTHORITY_ADDRESS required");
  }
  return authority;
}

async function main() {
  const { rpcUrl, key } = readDeploymentEnvironment(process.env);
  const directory = path.resolve(__dirname, "../deployments");
  const journal = path.join(directory, "match-escrow-sepolia.json");
  if (existsSync(journal)) {
    throw new Error("Match escrow deployment journal already exists; investigate before any retry");
  }

  const tokenAddress = resolveTokenAddress(directory, process.env);
  const authorityAddress = resolveAuthorityAddress(process.env);

  const dirty = execFileSync(
    "git",
    ["status", "--porcelain", "--", "zama/contracts", "zama/package-lock.json", "zama/hardhat.config.ts"],
    { cwd: path.resolve(__dirname, "../.."), encoding: "utf8" },
  );
  if (dirty.trim()) {
    throw new Error("Contract sources/configuration must be committed before deployment");
  }
  const sourceCommit = execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim();

  const provider = new JsonRpcProvider(rpcUrl);
  try {
    if ((await provider.getNetwork()).chainId !== 11155111n) {
      throw new Error("Refusing non-Sepolia RPC");
    }
    if ((await provider.getCode(tokenAddress)) === "0x") {
      throw new Error("Configured token address has no deployed code");
    }

    const signer = new Wallet(key, provider);
    if ((await provider.getBalance(signer.address)) === 0n) {
      throw new Error("Dedicated signer is not funded");
    }

    const escrowArtifact = await artifacts.readArtifact("EphirumMatchEscrow");
    const manifest = {
      chainId: 11155111,
      sourceCommit,
      signer: signer.address,
      token: tokenAddress,
      authority: authorityAddress,
      status: "incomplete",
      sourceVerification: "pending",
      liveLifecycle: "unverified",
      recordedAt: new Date().toISOString(),
      contracts: {} as Record<string, DeploymentRecord>,
    };

    mkdirSync(directory, { recursive: true });
    writeFileSync(journal, JSON.stringify(manifest, null, 2) + "\n", { flag: "wx" });
    const persist = () => {
      const temporary = `${journal}.tmp`;
      writeFileSync(temporary, JSON.stringify(manifest, null, 2) + "\n", { flag: "wx" });
      renameSync(temporary, journal);
    };

    const factory = new ContractFactory(escrowArtifact.abi, escrowArtifact.bytecode, signer);
    const request = await factory.getDeployTransaction(tokenAddress, authorityAddress);
    const nonce = await signer.getNonce("pending");
    const gasLimit = await signer.estimateGas(request);
    const record: DeploymentRecord = {
      address: getCreateAddress({ from: signer.address, nonce }),
      nonce,
      status: "awaiting-broadcast",
    };
    manifest.contracts.EphirumMatchEscrow = { ...record };
    persist();

    const transaction = await signer.sendTransaction({ ...request, nonce, gasLimit });
    record.transactionHash = transaction.hash;
    record.status = "submitted";
    manifest.contracts.EphirumMatchEscrow = { ...record };
    persist();

    const receipt = await transaction.wait(1);
    if (!receipt || receipt.status !== 1 || receipt.contractAddress?.toLowerCase() !== record.address.toLowerCase()) {
      throw new Error("Deployment receipt unavailable or mismatched");
    }
    const code = await provider.getCode(record.address);
    if (code === "0x") throw new Error("Deployment has no runtime code");

    record.status = "deployed";
    record.blockNumber = receipt.blockNumber;
    record.runtimeCodeHash = keccak256(code);
    manifest.contracts.EphirumMatchEscrow = { ...record };

    const deployed = new Contract(record.address, escrowArtifact.abi, provider);
    const boundToken = (await deployed.getFunction("token").staticCall()) as string;
    const boundAuthority = (await deployed.getFunction("authority").staticCall()) as string;
    if (boundToken.toLowerCase() !== tokenAddress.toLowerCase()) {
      throw new Error("Deployed token binding mismatch");
    }
    if (boundAuthority.toLowerCase() !== authorityAddress.toLowerCase()) {
      throw new Error("Deployed authority binding mismatch");
    }

    manifest.status = "deployed";
    persist();
    console.log("EphirumMatchEscrow deployed; verification and live lifecycle remain pending. Journal:", journal);
  } finally {
    provider.destroy();
  }
}

main().catch(() => {
  console.error(
    "Match escrow deployment stopped. Check configuration and deployments/match-escrow-sepolia.json before any retry; no automatic resubmission.",
  );
  process.exitCode = 1;
});
