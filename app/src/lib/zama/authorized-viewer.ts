import { Contract, JsonRpcProvider } from "ethers";
import arenaAbi from "./abi/EphirumArena.json";
import { ArenaView } from "../../game/arena-view";
import type { ArenaMapId } from "../../game/maps";
import { createFheClient } from "./fhe-client";
import { checkDeploymentPresence } from "./config";
import { readAuthorizedView } from "./view-reader";
import type { PublicConfig } from "./config";
import type { WalletSession } from "./wallet-session";

type Ethereum = Parameters<typeof createFheClient>[0];

/** Read-only experimental viewer. Build-time config must point to a trusted arena. */
export async function openAuthorizedViewer(container: HTMLElement, config: Readonly<PublicConfig>, ethereum: Ethereum, session: WalletSession, mapId?: ArenaMapId) {
  const provider = new JsonRpcProvider(config.rpcUrl);
  let renderer: ArenaView | undefined;
  let fhe: ReturnType<typeof createFheClient> | undefined;
  let disposed = false;
  let version = 0;
  const dispose = () => {
    if (disposed) return;
    disposed = true; version++;
    ethereum.removeListener("accountsChanged", dispose);
    ethereum.removeListener("chainChanged", dispose);
    ethereum.removeListener("disconnect", dispose);
    fhe?.dispose(); renderer?.dispose(); provider.destroy();
  };
  ethereum.on("accountsChanged", dispose);
  ethereum.on("chainChanged", dispose);
  ethereum.on("disconnect", dispose);
  try {
    await session.runPrivate(async () => {
      await checkDeploymentPresence(config, { request: ({ method, params }) => provider.send(method, params ?? []) });
      const arena = new Contract(config.arenaAddress, arenaAbi, provider);
      const token = await arena.getFunction("token").staticCall();
      if (typeof token !== "string" || token.toLowerCase() !== config.tokenAddress) throw new Error("Arena token binding mismatch");
    });
    if (disposed) throw new Error("Viewer identity changed");
    renderer = new ArenaView(container, mapId ? { mapId } : {});
    fhe = createFheClient(ethereum, config.arenaAddress as `0x${string}`, session);
    const arena = new Contract(config.arenaAddress, arenaAbi, provider);
    return {
      async refresh(arenaId: bigint) {
        if (disposed) throw new Error("Viewer disposed; reconnect");
        const current = ++version;
        renderer!.clear();
        try {
          const view = await readAuthorizedView(arena, session, arenaId, handles => fhe!.decryptView(handles));
          if (disposed || current !== version) throw new Error("View request superseded");
          renderer!.render(view);
          return view.round;
        } catch (error) {
          if (!disposed && current === version) renderer!.clear();
          throw error;
        }
      },
      dispose,
    };
  } catch (error) { dispose(); throw error; }
}
