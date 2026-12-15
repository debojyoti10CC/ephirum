import { BrowserProvider, Contract, keccak256 } from "ethers";
import { WalletSession, SEPOLIA_CHAIN_ID, type WalletProvider } from "../zama/wallet-session";
import { createFheClient } from "../zama/fhe-client";
import { reviewedDeployment } from "../zama/trusted-deployment";

const ESCROW_ABI = [
  "function token() view returns(address)", "function authority() view returns(address)",
  "function activeEntry(address) view returns(uint256)", "function availableReserve() view returns(uint256)",
  "function requestEntry() returns(uint256)", "function getFundingHandle(uint256) view returns(bytes32)",
  "function confirmEntry(uint256,bool,bytes)",
  "function getEntry(uint256) view returns(address player,bool confirmed,bool funded,bool started,bool settled,uint256 deadline)",
  "function refundFailedEntry(uint256)", "function refundExpired(uint256)",
];
const TOKEN_ABI = ["function faucet()", "function setOperator(address,uint48)"];
export interface MatchConfig { api: string; escrow: string; hash: string; authority: string; token: string }
export interface EntryState { id: bigint; confirmed: boolean; funded: boolean; started: boolean; settled: boolean; deadline: number }

export function readMatchConfig(env: Record<string, unknown>): MatchConfig {
  const address = (name: string) => {
    const value = env[name];
    if (typeof value !== "string" || !/^0x[0-9a-fA-F]{40}$/.test(value) || /^0x0{40}$/i.test(value)) throw new Error("Paid matches are awaiting contract and server configuration.");
    return value;
  };
  const escrow = address("VITE_MATCH_ESCROW_ADDRESS"), authority = address("VITE_MATCH_AUTHORITY_ADDRESS"), token = address("VITE_TOKEN_ADDRESS");
  const hash = env.VITE_MATCH_ESCROW_CODE_HASH;
  if (typeof hash !== "string" || !/^0x[0-9a-fA-F]{64}$/.test(hash)) throw new Error("Paid match contract verification is not configured.");
  if (!reviewedDeployment || token.toLowerCase() !== reviewedDeployment.tokenAddress.toLowerCase()) throw new Error("Match token must match the reviewed Zama test token.");
  const raw = env.VITE_MATCH_API_URL;
  const api = typeof raw === "string" && raw ? raw.replace(/\/$/, "") : "";
  if (api) {
    const url = new URL(api);
    if ((url.protocol !== "https:" && !(url.protocol === "http:" && ["localhost", "127.0.0.1"].includes(url.hostname))) || url.username || url.password || url.search || url.hash || url.pathname !== "/") throw new Error("Invalid match service URL");
  }
  return { api, escrow, hash, authority, token };
}

export class MatchWallet {
  private readonly session: WalletSession;
  private readonly provider: BrowserProvider;
  private escrow?: Contract;
  private token?: Contract;
  private fhe?: ReturnType<typeof createFheClient>;
  constructor(private readonly injected: WalletProvider, readonly config: MatchConfig, clear: () => void) {
    this.provider = new BrowserProvider(injected, "any");
    this.session = new WalletSession(injected, () => { this.fhe?.dispose(); this.fhe = undefined; this.escrow = undefined; this.token = undefined; clear(); });
  }
  async connect(onConnected?: (address: string) => void) {
    let identity = await this.session.connect();
    if (identity.chainId !== SEPOLIA_CHAIN_ID) {
      await this.session.switchToSepolia();
      identity = await this.session.connect();
    }
    const guard = this.session.captureIdentityGuard();
    const signer = await this.provider.getSigner(identity.account!);
    guard();
    this.escrow = new Contract(this.config.escrow, ESCROW_ABI, signer);
    this.token = new Contract(this.config.token, TOKEN_ABI, signer);
    onConnected?.(identity.account!);
    await this.preflight();
    guard();
    this.fhe = createFheClient(this.injected as Parameters<typeof createFheClient>[0], this.config.escrow as `0x${string}`, this.session);
    return identity.account!;
  }
  async preflight() {
    return this.session.runPrivate(async () => {
      const { escrow, hash, authority, token } = this.config;
      if ((await this.provider.getNetwork()).chainId !== 11155111n) throw new Error("Connect to Zama's Sepolia testnet");
      if (keccak256(await this.provider.getCode(escrow)).toLowerCase() !== hash.toLowerCase()) throw new Error("Match contract does not match this build's deployment");
      if (!reviewedDeployment || keccak256(await this.provider.getCode(token)).toLowerCase() !== reviewedDeployment.tokenRuntimeCodeHash.toLowerCase()) throw new Error("Test token does not match the reviewed deployment");
      if ((await this.escrow!.token()).toLowerCase() !== token.toLowerCase() || (await this.escrow!.authority()).toLowerCase() !== authority.toLowerCase()) throw new Error("Match contract identity mismatch");
    });
  }
  async sign(message: string) {
    const guard = this.session.captureIdentityGuard();
    const signer = await this.provider.getSigner(this.session.snapshot().account!);
    guard();
    const signature = await signer.signMessage(message);
    guard();
    return signature;
  }
  private async write(contract: Contract, method: string, args: unknown[]) {
    const guard = this.session.captureIdentityGuard();
    await this.preflight();
    guard();
    const tx = await contract.getFunction(method)(...args);
    const receipt = await tx.wait();
    guard();
    if (!receipt || receipt.status !== 1) throw new Error("Transaction was not confirmed");
  }
  async mint() { await this.write(this.token!, "faucet", []); }
  async entry(): Promise<EntryState | null> {
    return this.session.runPrivate(async identity => {
      const id = BigInt(await this.escrow!.activeEntry(identity.account));
      if (id === 0n) return null;
      const e = await this.escrow!.getEntry(id);
      if (e.player.toLowerCase() !== identity.account) throw new Error("Entry identity mismatch");
      return { id, confirmed: e.confirmed, funded: e.funded, started: e.started, settled: e.settled, deadline: Number(e.deadline) };
    });
  }
  async enter() {
    const existing = await this.entry();
    if (existing) return existing;
    const block = await this.provider.getBlock("latest");
    if (!block) throw new Error("Cannot read token authorization expiry");
    await this.write(this.token!, "setOperator", [this.config.escrow, block.timestamp + 900]);
    await this.write(this.escrow!, "requestEntry", []);
    const entry = await this.entry();
    if (!entry) throw new Error("Entry receipt unavailable; reconnect before retrying");
    return entry;
  }
  async confirm(id: bigint) {
    const guard = this.session.captureIdentityGuard();
    const handle = await this.escrow!.getFundingHandle(id) as `0x${string}`;
    const proof = await this.fhe!.publicDecrypt([handle]);
    guard();
    const success = proof.clearValues[handle];
    if (typeof success !== "boolean") throw new Error("Invalid entry funding proof");
    await this.write(this.escrow!, "confirmEntry", [id, success, proof.decryptionProof]);
    return success;
  }
  async refundFailed(id: bigint) { await this.write(this.escrow!, "refundFailedEntry", [id]); }
  async refundExpired(id: bigint) { await this.write(this.escrow!, "refundExpired", [id]); }
  dispose() { this.session.dispose(); this.provider.destroy(); }
}
