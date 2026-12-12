import { checkReviewedDeployment, reviewedDeployment } from "./trusted-deployment.ts";
import type { ReviewedDeployment } from "./trusted-deployment";
import type { BaseContract, ContractTransactionResponse, Signer } from "ethers";
import type { WalletSession } from "./wallet-session";
import type { TransactionTracker } from "./transactions";

type Hex = `0x${string}`;
interface PublicProof { clearValues: Record<string, unknown>; decryptionProof: Hex }

/** Caller supplies trusted deployment-bound contracts. Not enabled by the landing page. */
export function createArenaActions(arena: BaseContract, token: BaseContract, session: WalletSession,
  tracker: TransactionTracker, publicDecrypt: (handles: readonly Hex[]) => Promise<PublicProof>,
  reviewed: Readonly<ReviewedDeployment> | null = reviewedDeployment) {
  const idCheck = (id: bigint) => { if (id < 1n || id >= (1n << 256n)) throw new Error("Invalid arena ID"); };
  const roundCheck = (round: bigint) => { if (round < 1n || round >= (1n << 256n)) throw new Error("Invalid round"); };
  const seatCheck = (seat: number) => { if (!Number.isInteger(seat) || seat < 0 || seat > 5) throw new Error("Invalid seat"); };
  const hexCheck = (value: string) => { if (!/^0x(?:[0-9a-fA-F]{2})+$/.test(value)) throw new Error("Invalid proof bytes"); };
  const write = async (contract: BaseContract, method: string, args: readonly unknown[]) => {
    // Only reads happen inside the identity guard; a submitted transaction cannot be undone.
    await session.runPrivate(async identity => {
      for (const candidate of [arena, token]) {
        const signer = candidate.runner as Signer | null;
        if (!signer?.provider || typeof signer.getAddress !== "function") throw new Error("Connected wallet signer required");
        if ((await signer.getAddress()).toLowerCase() !== identity.account || (await signer.provider.getNetwork()).chainId !== 11155111n) throw new Error("Signer identity or chain mismatch");
      }
      const boundToken = await arena.getFunction("token").staticCall();
      if (typeof boundToken !== "string" || boundToken.toLowerCase() !== (await token.getAddress()).toLowerCase()) throw new Error("Arena token binding mismatch");
      const provider = arena.runner!.provider!;
      await checkReviewedDeployment({arenaAddress:await arena.getAddress(),tokenAddress:await token.getAddress()},reviewed,{
        async request({method,params}) {
          if (method === "eth_chainId") return `0x${(await provider.getNetwork()).chainId.toString(16)}`;
          if (method === "eth_getCode" && typeof params?.[0] === "string") return provider.getCode(params[0]);
          throw new Error("Unsupported deployment preflight request");
        },
      });
    });
    await tracker.send(method, async () => await contract.getFunction(method)(...args) as ContractTransactionResponse);
  };
  return {
    mint: () => write(token, "faucet", []),
    async authorizeEntry() {
      const provider = token.runner?.provider;
      const block = await provider?.getBlock("latest");
      if (!block) throw new Error("Cannot read operator expiry");
      // ERC-7984 operator grant, not ERC-20 approve; deliberately time-limited.
      await write(token, "setOperator", [await arena.getAddress(), block.timestamp + 3600]);
    },
    revokeEntryAuthorization: async () => write(token, "setOperator", [await arena.getAddress(), 0]),
    create: () => write(arena, "createArena", []),
    join(id: bigint) { idCheck(id); return write(arena, "requestJoin", [id]); },
    start(id: bigint) { idCheck(id); return write(arena, "startArena", [id]); },
    prepareView(id: bigint, seat: number) { idCheck(id); seatCheck(seat); return write(arena, "prepareView", [id, seat]); },
    submitAction(id: bigint, round: bigint, handle: Hex, inputProof: Hex) {
      idCheck(id); roundCheck(round); hexCheck(inputProof);
      if (!/^0x[0-9a-fA-F]{64}$/.test(handle)) throw new Error("Invalid action handle");
      return write(arena, "submitAction", [id, round, handle, inputProof]);
    },
    resolveRound(id: bigint, round: bigint) { idCheck(id); roundCheck(round); return write(arena, "resolveRound", [id, round]); },
    resolveMove(id: bigint, round: bigint, seat: number) { idCheck(id); roundCheck(round); seatCheck(seat); return write(arena, "resolveMove", [id, round, seat]); },
    resolveDamage(id: bigint, round: bigint, seat: number) { idCheck(id); roundCheck(round); seatCheck(seat); return write(arena, "resolveDamage", [id, round, seat]); },
    async finalizeRound(id: bigint, round: bigint) {
      idCheck(id); roundCheck(round);
      const handle = await arena.getFunction("getOutcomeHandle").staticCall(id) as Hex;
      if (!/^0x[0-9a-fA-F]{64}$/.test(handle)) throw new Error("Invalid outcome handle");
      const proof = await publicDecrypt([handle]);
      const outcome = proof.clearValues[handle];
      if (typeof outcome !== "bigint" || outcome < 0n || outcome > 7n) throw new Error("Invalid outcome plaintext");
      hexCheck(proof.decryptionProof);
      await write(arena, "finalizeRound", [id, round, Number(outcome), proof.decryptionProof]);
    },
    cancelExpiredLobby(id: bigint) { idCheck(id); return write(arena, "cancelExpiredLobby", [id]); },
    recoverInactive(id: bigint) { idCheck(id); return write(arena, "recoverInactiveArena", [id]); },
    claimPrize(id: bigint) { idCheck(id); return write(arena, "claimPrize", [id]); },
    claimRefund(id: bigint) { idCheck(id); return write(arena, "claimRefund", [id]); },
    async confirmFunding(id: bigint, seat: number) {
      idCheck(id); seatCheck(seat);
      const handle = await arena.getFunction("getFundingHandle").staticCall(id, seat) as Hex;
      if (!/^0x[0-9a-fA-F]{64}$/.test(handle)) throw new Error("Invalid funding handle");
      const proof = await publicDecrypt([handle]);
      const success = proof.clearValues[handle];
      if (typeof success !== "boolean") throw new Error("Invalid funding plaintext");
      hexCheck(proof.decryptionProof);
      // Contract checks signatures against the stored receipt predicate; never trust SDK values alone.
      await write(arena, "confirmJoin", [id, seat, success, proof.decryptionProof]);
    },
  };
}
