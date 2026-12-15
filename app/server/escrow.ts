import { Contract, JsonRpcProvider, NonceManager, Wallet, ZeroAddress, getAddress, isAddress } from "ethers";

export const SEPOLIA_CHAIN_ID = 11155111;

export const EPHIRUM_MATCH_ESCROW_ABI = [
  "function getSettlement(uint256 id) view returns(uint8 first,uint8 last,uint64 amount)",
  "function getEntry(uint256 id) view returns (address player, bool confirmed, bool funded, bool started, bool settled, uint256 deadline)",
  "function startEntry(uint256 id)",
  "function settle(uint256 id, uint8 first, uint8 last)",
  "function cancelEntry(uint256 id)",
  "function refundExpired(uint256 id)",
  "function activeEntry(address player) view returns (uint256)",
  "function authority() view returns (address)",
  "function token() view returns (address)",
  "function availableReserve() view returns (uint256)",
] as const;

export interface EscrowEntry {
  readonly player: string;
  readonly confirmed: boolean;
  readonly funded: boolean;
  readonly started: boolean;
  readonly settled: boolean;
  /** Unix timestamp in seconds. */
  readonly deadline: bigint;
}

export interface EscrowIdentity {
  readonly chainId: number;
  readonly escrowAddress: string;
  readonly tokenAddress: string;
  readonly authorityAddress: string;
}

/** Injectable escrow boundary used by the authoritative match server and unit tests. */
export interface EscrowAdapter {
  /** Verifies Sepolia chainId, escrow bytecode, authority key match, and token binding/bytecode. */
  verifyBoot(): Promise<EscrowIdentity>;
  getEntry(entryId: string): Promise<EscrowEntry>;
  getSettlement(entryId: string): Promise<{ first: number; last: number; amount: number }>;
  startEntry(entryId: string): Promise<{ txHash: string }>;
  settle(entryId: string, first: number, last: number): Promise<{ txHash: string }>;
  cancelEntry(entryId: string): Promise<{ txHash: string }>;
  activeEntry(address: string): Promise<string>;
  availableReserve(): Promise<bigint>;
}

export interface EthersEscrowOptions {
  readonly rpcUrl: string;
  readonly escrowAddress: string;
  readonly authorityPrivateKey: string;
  readonly expectedTokenAddress?: string;
  readonly confirmations?: number;
  readonly txTimeoutMs?: number;
}

/**
 * Strips URLs, credentials, and long hex payloads from provider/RPC errors so secrets
 * (such as RPC API keys or signing payloads) are never printed or returned to clients.
 */
export function sanitizeErrorMessage(err: unknown): string {
  if (!err) return "Unknown chain error";
  const obj = typeof err === "object" ? (err as Record<string, unknown>) : null;
  const code = typeof obj?.code === "string" ? obj.code : "";
  const reason = typeof obj?.reason === "string" ? obj.reason : "";
  const shortMessage = typeof obj?.shortMessage === "string" ? obj.shortMessage : "";
  const rawMessage = err instanceof Error ? err.message : String(err);

  const picked = reason || shortMessage || rawMessage;
  const redacted = picked
    .replace(/https?:\/\/\S+/gi, "[redacted-url]")
    .replace(/wss?:\/\/\S+/gi, "[redacted-url]")
    .replace(/0x[0-9a-fA-F]{44,}/g, "[redacted-hex]")
    .replace(/\b[0-9a-fA-F]{64}\b/g, "[redacted-key]")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 180);

  if (code && !redacted.includes(code)) {
    return `${code}: ${redacted || "Chain request failed"}`.slice(0, 200);
  }
  return redacted || "Chain request failed";
}

/**
 * Production Sepolia escrow adapter using ethers v6 JsonRpcProvider, Wallet, NonceManager,
 * and strict write serialization so authority nonces never collide across rooms.
 */
export function createEthersEscrowAdapter(options: EthersEscrowOptions): EscrowAdapter {
  if (!isAddress(options.escrowAddress) || getAddress(options.escrowAddress) === ZeroAddress) {
    throw new Error("Invalid MATCH_ESCROW_ADDRESS");
  }
  const escrowAddress = getAddress(options.escrowAddress);
  const expectedToken = options.expectedTokenAddress ? getAddress(options.expectedTokenAddress) : undefined;
  const confirmations = options.confirmations ?? 1;
  const txTimeoutMs = options.txTimeoutMs ?? 90_000;

  const provider = new JsonRpcProvider(options.rpcUrl, SEPOLIA_CHAIN_ID, { staticNetwork: false });
  const wallet = new Wallet(options.authorityPrivateKey, provider);
  const managedSigner = new NonceManager(wallet);
  const readContract = new Contract(escrowAddress, EPHIRUM_MATCH_ESCROW_ABI, provider);
  const writeContract = new Contract(escrowAddress, EPHIRUM_MATCH_ESCROW_ABI, managedSigner);

  let writeTail: Promise<unknown> = Promise.resolve();

  function serializeWrite<T>(task: () => Promise<T>): Promise<T> {
    const next = writeTail.then(task, task);
    writeTail = next.then(
      () => undefined,
      () => undefined,
    );
    return next;
  }

  async function sendAndWait(send: () => Promise<{ hash: string; wait: (c?: number, t?: number) => Promise<{ status?: number | null; hash?: string } | null> }>): Promise<{ txHash: string }> {
    return serializeWrite(async () => {
      try {
        const tx = await send();
        const receipt = await tx.wait(confirmations, txTimeoutMs);
        if (!receipt || receipt.status !== 1) {
          managedSigner.reset();
          throw new Error("Transaction reverted or failed to confirm");
        }
        return { txHash: receipt.hash ?? tx.hash };
      } catch (err) {
        managedSigner.reset();
        throw new Error(sanitizeErrorMessage(err));
      }
    });
  }

  return {
    async verifyBoot(): Promise<EscrowIdentity> {
      try {
        const network = await provider.getNetwork();
        if (network.chainId !== BigInt(SEPOLIA_CHAIN_ID)) {
          throw new Error(`Unsupported chainId ${network.chainId.toString()}; only Sepolia (${SEPOLIA_CHAIN_ID}) is allowed`);
        }

        const escrowCode = await provider.getCode(escrowAddress);
        if (!escrowCode || escrowCode === "0x") {
          throw new Error("Configured MATCH_ESCROW_ADDRESS has no deployed contract code");
        }

        const [rawAuthority, rawToken] = await Promise.all([
          readContract.authority() as Promise<string>,
          readContract.token() as Promise<string>,
        ]);

        const authorityAddress = getAddress(rawAuthority);
        const configuredAuthority = getAddress(wallet.address);
        if (authorityAddress !== configuredAuthority) {
          throw new Error(
            `Configured authority wallet (${configuredAuthority}) does not match escrow.authority() (${authorityAddress})`,
          );
        }

        const tokenAddress = getAddress(rawToken);
        if (tokenAddress === ZeroAddress) {
          throw new Error("Escrow token() returned the zero address");
        }
        if (expectedToken && tokenAddress !== expectedToken) {
          throw new Error(`Escrow token() (${tokenAddress}) does not match configured token (${expectedToken})`);
        }

        const tokenCode = await provider.getCode(tokenAddress);
        if (!tokenCode || tokenCode === "0x") {
          throw new Error("Escrow token() address has no deployed contract code");
        }

        await readContract.availableReserve();

        return {
          chainId: SEPOLIA_CHAIN_ID,
          escrowAddress,
          tokenAddress,
          authorityAddress,
        };
      } catch (err) {
        throw new Error(sanitizeErrorMessage(err));
      }
    },

    async getEntry(entryId: string): Promise<EscrowEntry> {
      try {
        const id = BigInt(entryId);
        const res = (await readContract.getEntry(id)) as [string, boolean, boolean, boolean, boolean, bigint];
        return {
          player: getAddress(res[0]),
          confirmed: Boolean(res[1]),
          funded: Boolean(res[2]),
          started: Boolean(res[3]),
          settled: Boolean(res[4]),
          deadline: BigInt(res[5]),
        };
      } catch (err) {
        throw new Error(sanitizeErrorMessage(err));
      }
    },

    async getSettlement(entryId: string) {
      const result = await readContract.getSettlement(BigInt(entryId));
      return { first: Number(result[0]), last: Number(result[1]), amount: Number(result[2]) };
    },

    startEntry(entryId: string): Promise<{ txHash: string }> {
      const id = BigInt(entryId);
      return sendAndWait(() => writeContract.startEntry(id));
    },

    settle(entryId: string, first: number, last: number): Promise<{ txHash: string }> {
      const id = BigInt(entryId);
      return sendAndWait(() => writeContract.settle(id, first, last));
    },

    cancelEntry(entryId: string): Promise<{ txHash: string }> {
      const id = BigInt(entryId);
      return sendAndWait(() => writeContract.cancelEntry(id));
    },

    async activeEntry(address: string): Promise<string> {
      try {
        const id = (await readContract.activeEntry(getAddress(address))) as bigint;
        return BigInt(id).toString();
      } catch (err) {
        throw new Error(sanitizeErrorMessage(err));
      }
    },

    async availableReserve(): Promise<bigint> {
      try {
        const reserve = (await readContract.availableReserve()) as bigint;
        return BigInt(reserve);
      } catch (err) {
        throw new Error(sanitizeErrorMessage(err));
      }
    },
  };
}
