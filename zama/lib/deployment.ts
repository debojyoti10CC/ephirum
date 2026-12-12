import { Contract, ContractFactory, getCreateAddress, keccak256, Signer } from "ethers";

export interface DeploymentRecord {
  address: string; nonce: number; status: "awaiting-broadcast" | "submitted" | "deployed";
  transactionHash?: string; blockNumber?: number; runtimeCodeHash?: string;
}
interface Artifact { abi: ConstructorParameters<typeof ContractFactory>[0]; bytecode: string }

/** Network authorization belongs to the entry script; this helper is also tested on local mocks. */
export async function deployArenaPair(signer: Signer, tokenArtifact: Artifact, arenaArtifact: Artifact,
  save: (name: "EphirumTestToken" | "EphirumArena", record: DeploymentRecord) => void) {
  const provider = signer.provider;
  if (!provider) throw new Error("Deployment signer requires provider");
  const from = await signer.getAddress();
  async function deploy(name: "EphirumTestToken" | "EphirumArena", artifact: Artifact, args: unknown[]) {
    const factory = new ContractFactory(artifact.abi, artifact.bytecode, signer);
    const request = await factory.getDeployTransaction(...args);
    const nonce = await signer.getNonce("pending");
    const gasLimit = await signer.estimateGas(request);
    const record: DeploymentRecord = { address: getCreateAddress({from, nonce}), nonce, status: "awaiting-broadcast" };
    save(name, {...record}); // Persist intended nonce/address before any broadcast.
    const transaction = await signer.sendTransaction({...request, nonce, gasLimit});
    record.transactionHash = transaction.hash; record.status = "submitted"; save(name, {...record});
    const receipt = await transaction.wait(1);
    if (!receipt || receipt.status !== 1 || receipt.contractAddress?.toLowerCase() !== record.address.toLowerCase()) throw new Error("Deployment receipt unavailable or mismatched");
    const code = await provider!.getCode(record.address);
    if (code === "0x") throw new Error("Deployment has no runtime code");
    record.status = "deployed"; record.blockNumber = receipt.blockNumber; record.runtimeCodeHash = keccak256(code);
    save(name, {...record});
    return record.address;
  }
  const token = await deploy("EphirumTestToken", tokenArtifact, []);
  const arena = await deploy("EphirumArena", arenaArtifact, [token]);
  const binding = await new Contract(arena, arenaArtifact.abi, provider).getFunction("token").staticCall();
  if (binding.toLowerCase() !== token.toLowerCase()) throw new Error("Deployed token binding mismatch");
  return {token, arena};
}

export function readDeploymentEnvironment(env: NodeJS.ProcessEnv) {
  if (env.EPHIRUM_DEPLOY_CONFIRM !== "deploy-ephirum-sepolia") throw new Error("Explicit deployment confirmation required");
  const rpcUrl = env.SEPOLIA_RPC_URL;
  if (!rpcUrl || new URL(rpcUrl).protocol !== "https:") throw new Error("Explicit HTTPS Sepolia RPC required");
  const key = env.DEPLOYER_PRIVATE_KEY;
  if (!key || !/^0x[0-9a-fA-F]{64}$/.test(key)) throw new Error("Dedicated deployer key required");
  return {rpcUrl, key};
}
