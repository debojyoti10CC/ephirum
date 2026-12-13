import { BrowserProvider, Contract } from "ethers";
import arenaAbi from "./abi/EphirumArena.json";
import tokenAbi from "./abi/EphirumTestToken.json";
import { checkReviewedDeployment, reviewedDeployment } from "./trusted-deployment";
import { createArenaActions } from "./arena-actions";
import { createFheClient } from "./fhe-client";
import { TransactionTracker } from "./transactions";
import { createReplayReader, readVerifiedReplay } from "../../../../zama/lib/replay-reader";
import { readPublicArena } from "./public-arena";
import type { PublicConfig } from "./config";
import type { WalletSession } from "./wallet-session";

export async function openGameClient(config: Readonly<PublicConfig>, ethereum: Parameters<typeof createFheClient>[0], session: WalletSession) {
  let provider: BrowserProvider | undefined;
  let fhe: ReturnType<typeof createFheClient> | undefined;
  let disposed = false;
  const dispose = () => {
    if (disposed) return;
    disposed = true;
    ethereum.removeListener("accountsChanged",dispose);
    ethereum.removeListener("chainChanged",dispose);
    ethereum.removeListener("disconnect",dispose);
    fhe?.dispose(); provider?.destroy();
  };
  ethereum.on("accountsChanged",dispose); ethereum.on("chainChanged",dispose); ethereum.on("disconnect",dispose);
  try {
    return await session.runPrivate(async identity => {
      // Lifecycle guards are installed before the first asynchronous preflight read.
      await checkReviewedDeployment(config, reviewedDeployment, {async request({method,params}) {
        if (method === "eth_chainId") return ethereum.request({method:"eth_chainId"});
        if (method === "eth_getCode" && typeof params?.[0] === "string") return ethereum.request({method:"eth_getCode",params:[params[0] as `0x${string}`,"latest"]});
        throw new Error("Unsupported deployment preflight request");
      }});
      if (disposed) throw new Error("Wallet changed during initialization");
      provider = new BrowserProvider({
        request(args) {
          if (args.method === "eth_sendTransaction" && disposed) {
            return Promise.reject(Object.assign(new Error("Wallet changed before dispatch"), {code: 4001}));
          }
          return ethereum.request(args as Parameters<typeof ethereum.request>[0]);
        },
      });
      const signer = await provider.getSigner(identity.account!);
      if (disposed) throw new Error("Wallet changed during initialization");
      const arena = new Contract(config.arenaAddress,arenaAbi,signer);
      const token = new Contract(config.tokenAddress,tokenAbi,signer);
      const tracker = new TransactionTracker({storage:sessionStorage,scope:{chainId:11155111n,account:identity.account!,arena:config.arenaAddress}});
      fhe = createFheClient(ethereum,config.arenaAddress as `0x${string}`,session);
      const actions=createArenaActions(arena,token,session,tracker,handles=>fhe!.publicDecrypt(handles));
      return {actions,tracker,dispose,
        async submitChosenAction(id: bigint, round: bigint, action: number) {
          if (disposed) throw new Error("Game client disposed");
          if (!Number.isInteger(action) || action<0 || action>5 || round<1n || round>=(1n<<256n)) throw new Error("Invalid action or round");
          const input=await session.runPrivate(async current => {
            const checkPlanning=async()=>{
              const state=await readPublicArena(arena,id);
              const seat=state.players.find(player=>player.address===current.account);
              if(state.phase!==2 || state.round!==round || state.players.length!==6 || !seat?.funded || !seat.confirmed || seat.submitted) throw new Error("Planning state unavailable or action already submitted");
              if(disposed)throw new Error("Game client disposed");
            };
            await checkPlanning();
            const encrypted=await fhe!.encryptAction(action);
            await checkPlanning();
            if(encrypted.encryptedValues.length!==1)throw new Error("Invalid encrypted action result");
            return encrypted;
          });
          await actions.submitAction(id,round,input.encryptedValues[0],input.inputProof);
        },
        async readReplay(id: bigint) {
          if (disposed) throw new Error("Game client disposed");
          return session.runPrivate(async () => {
            const replay = await readVerifiedReplay(createReplayReader(arena), id.toString(), async handles => {
              if (disposed) throw new Error("Game client disposed");
              return fhe!.publicDecrypt(handles as `0x${string}`[]);
            });
            if (disposed) throw new Error("Game client disposed");
            return replay;
          });
        },
        async reconcile() {
          if (disposed) throw new Error("Game client disposed");
          await session.runPrivate(async () => tracker.reconcile(async hash => {
            if (disposed) throw new Error("Game client disposed");
            if (!hash) throw new Error("Unknown broadcast requires manual nonce investigation; do not retry");
            const receipt = await provider!.getTransactionReceipt(hash);
            if (disposed) throw new Error("Game client disposed");
            return receipt;
          }));
        }};
    });
  } catch(error) {dispose();throw error;}
}
