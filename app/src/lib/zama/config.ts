export interface PublicConfig { rpcUrl: string; arenaAddress: string; tokenAddress: string }

export function readPublicConfig(env: Record<string, unknown>): Readonly<PublicConfig> {
  const address = (key: string) => {
    const value = env[key];
    if (typeof value !== "string" || !/^0x[0-9a-fA-F]{40}$/.test(value) || /^0x0{40}$/i.test(value)) {
      throw new Error(`Missing or invalid ${key}`);
    }
    return value.toLowerCase();
  };
  const rpc = env.VITE_SEPOLIA_RPC_URL;
  if (typeof rpc !== "string" || !rpc) throw new Error("Missing VITE_SEPOLIA_RPC_URL");
  let url: URL;
  try { url = new URL(rpc); } catch { throw new Error("Invalid Sepolia RPC URL"); }
  if (url.protocol !== "https:" || url.username || url.password || url.hash) throw new Error("RPC must be a public HTTPS URL without credentials or fragment");
  const arenaAddress = address("VITE_ARENA_ADDRESS"), tokenAddress = address("VITE_TOKEN_ADDRESS");
  if (arenaAddress === tokenAddress) throw new Error("Arena and token must be different contracts");
  return Object.freeze({ rpcUrl: url.href, arenaAddress, tokenAddress });
}

/** Presence checks only, not source verification or a trusted deployment attestation. */
export async function checkDeploymentPresence(config: Readonly<PublicConfig>, rpc: {
  request(args: { method: string; params?: unknown[] }): Promise<unknown>;
}): Promise<void> {
  const chain = await rpc.request({ method: "eth_chainId" });
  if (typeof chain !== "string" || !/^0x[0-9a-f]+$/i.test(chain) || BigInt(chain) !== 11155111n) throw new Error("RPC is not Ethereum Sepolia");
  for (const address of [config.arenaAddress, config.tokenAddress]) {
    const code = await rpc.request({ method: "eth_getCode", params: [address, "latest"] });
    if (typeof code !== "string" || !/^0x(?:[0-9a-fA-F]{2})+$/.test(code) || /^0x(?:00)+$/i.test(code)) {
      throw new Error("Configured contract has no valid deployed bytecode");
    }
  }
}
