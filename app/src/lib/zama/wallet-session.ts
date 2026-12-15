export interface WalletProvider {
  request(args: { method: string; params?: unknown[] }): Promise<unknown>;
  on(event: string, listener: (...args: unknown[]) => void): void;
  removeListener(event: string, listener: (...args: unknown[]) => void): void;
}

export interface WalletState { account: string | null; chainId: string | null }
export const SEPOLIA_CHAIN_ID = "0xaa36a7";

/** Keeps plaintext work bound to one wallet identity; never stores signatures or keys. */
export class WalletSession {
  private generation = 0;
  private state: WalletState = { account: null, chainId: null };
  private disposed = false;
  private readonly invalidate = () => {
    this.generation++;
    this.state = { account: null, chainId: null };
    this.clearPrivateState();
  };

  constructor(private readonly provider: WalletProvider, private readonly clearPrivateState: () => void) {
    provider.on("accountsChanged", this.invalidate);
    provider.on("chainChanged", this.invalidate);
    provider.on("disconnect", this.invalidate);
  }

  snapshot(): Readonly<WalletState> { return { ...this.state }; }

  async connect(): Promise<Readonly<WalletState>> {
    this.assertActive();
    this.invalidate();
    const accounts = await this.provider.request({ method: "eth_requestAccounts" });
    // Wallets may emit accountsChanged while approving the initial connection.
    // Re-read the selected account, then fence subsequent reads against changes.
    const generation = this.generation;
    const activeAccounts = await this.provider.request({ method: "eth_accounts" });
    const chainId = await this.provider.request({ method: "eth_chainId" });
    this.assertGeneration(generation);
    if (!Array.isArray(accounts) || typeof accounts[0] !== "string" || !/^0x[0-9a-fA-F]{40}$/.test(accounts[0]) || /^0x0{40}$/i.test(accounts[0])) {
      throw new Error("Wallet did not return a valid account");
    }
    if (!Array.isArray(activeAccounts) || typeof activeAccounts[0] !== "string" || activeAccounts[0].toLowerCase() !== accounts[0].toLowerCase()) throw new Error("Wallet account changed during connection; retry");
    if (typeof chainId !== "string" || !/^0x[0-9a-f]+$/i.test(chainId)) throw new Error("Invalid wallet chain");
    this.state = { account: accounts[0].toLowerCase(), chainId: `0x${BigInt(chainId).toString(16)}` };
    return this.snapshot();
  }

  async switchToSepolia(): Promise<void> {
    this.assertActive();
    this.invalidate();
    try {
      await this.provider.request({ method: "wallet_switchEthereumChain", params: [{ chainId: SEPOLIA_CHAIN_ID }] });
    } catch (error) {
      if ((error as { code?: unknown })?.code !== 4902) throw error;
      await this.provider.request({ method: "wallet_addEthereumChain", params: [{
        chainId: SEPOLIA_CHAIN_ID, chainName: "Ethereum Sepolia",
        nativeCurrency: { name: "Sepolia Ether", symbol: "ETH", decimals: 18 },
        rpcUrls: ["https://ethereum-sepolia-rpc.publicnode.com"],
        blockExplorerUrls: ["https://sepolia.etherscan.io"],
      }] });
      await this.provider.request({ method: "wallet_switchEthereumChain", params: [{ chainId: SEPOLIA_CHAIN_ID }] });
    }
    // Reconnect explicitly after the wallet's chainChanged event; never retain old plaintext.
  }

  /** Read/decrypt only: publish after awaiting this method, never inside operation.
   * This guard cannot undo submitted transactions or side effects inside operation. */
  async runPrivate<T>(operation: (identity: Readonly<WalletState>) => Promise<T>): Promise<T> {
    this.assertActive();
    if (!this.state.account || this.state.chainId !== SEPOLIA_CHAIN_ID) throw new Error("Connect a Sepolia wallet first");
    const generation = this.generation;
    const value = await operation(this.snapshot());
    this.assertGeneration(generation);
    return value;
  }

  /** Synchronous dispatch fence; never use a stale client after identity invalidation. */
  captureIdentityGuard(): () => void {
    this.assertActive();
    if (!this.state.account || this.state.chainId !== SEPOLIA_CHAIN_ID) throw new Error("Connect a Sepolia wallet first");
    const generation = this.generation;
    return () => this.assertGeneration(generation);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.provider.removeListener("accountsChanged", this.invalidate);
    this.provider.removeListener("chainChanged", this.invalidate);
    this.provider.removeListener("disconnect", this.invalidate);
    this.invalidate();
  }

  private assertActive(): void { if (this.disposed) throw new Error("Wallet session disposed"); }
  private assertGeneration(generation: number): void {
    this.assertActive();
    if (generation !== this.generation) throw new Error("Wallet identity changed; discard stale response");
  }
}
