import { type BaseContract } from "ethers";
import { MAX_REPLAY_BATCH_SIZE, MAX_REPLAY_ROUND, normalizeArenaId, verifyReplay, type ReplayDocument, type ReplayReader } from "./replay";

/** Bind to the caller's trusted, source-verified arena; never take an address from replay JSON. */
export function createReplayReader(arena: BaseContract): ReplayReader {
  return {
    async getReplayStatus(id) {
      const status = await arena.getFunction("getReplayStatus").staticCall(id);
      return { phase: Number(status.phase), round: BigInt(status.round),
        result: Number(status.result), hasInitial: status.hasInitial };
    },
    async getTranscriptInfo(id, round) {
      const info = await arena.getFunction("getTranscriptInfo").staticCall(id, round);
      return { exists: info.exists, complete: info.complete, finalized: info.finalized,
        handleCount: BigInt(info.handleCount), revealedMask: BigInt(info.revealedMask),
        abortedPhase: Number(info.abortedPhase), resolvedMask: Number(info.resolvedMask) };
    },
    async getReplayHandles(id, round, start, count) {
      return Array.from(await arena.getFunction("getReplayHandles").staticCall(id, round, start, count));
    },
    async verifyReplayBatch(id, round, start, count, cleartexts, proof) {
      // eth_call executes real contract proof verification without a signed transaction.
      return arena.getFunction("verifyReplayBatch").staticCall(id, round, start, count, cleartexts, proof);
    },
  };
}

export interface PublicReplayDecryption {
  clearValues: object;
  abiEncodedClearValues: string;
  decryptionProof: string;
}

/** Read already-revealed terminal data, then verify every proof and rule before returning. */
export async function readVerifiedReplay(
  reader: ReplayReader,
  arenaId: string,
  publicDecrypt: (handles: string[]) => Promise<PublicReplayDecryption>,
) {
  const id = normalizeArenaId(arenaId);
  const status = await reader.getReplayStatus(id);
  if (![1, 7, 8].includes(status.phase) || status.round < 0n || status.round > BigInt(MAX_REPLAY_ROUND)) {
    throw new Error("Replay requires a terminal arena and bounded round history");
  }
  const document: ReplayDocument = { arenaId, records: [] };
  for (let round = 0; round <= Number(status.round); round++) {
    const info = await reader.getTranscriptInfo(id, BigInt(round));
    if (!info.exists) continue;
    const total = Number(info.handleCount);
    if (![18, 42, 43].includes(total) || info.revealedMask !== (1n << BigInt(total)) - 1n) {
      throw new Error("Replay transcript must be fully revealed before collection");
    }
    const batches = [];
    for (let start = 0; start < total; start += MAX_REPLAY_BATCH_SIZE) {
      const count = Math.min(MAX_REPLAY_BATCH_SIZE, total - start);
      const handles = Array.from(await reader.getReplayHandles(id, BigInt(round), start, count));
      if (handles.length !== count || handles.some((handle) => !/^0x[0-9a-fA-F]{64}$/.test(handle))) {
        throw new Error("Replay reader returned invalid ciphertext handles");
      }
      const unique = [...new Set(handles.map((handle) => handle.toLowerCase()))];
      const result = await publicDecrypt(unique);
      if (!result.clearValues || typeof result.clearValues !== "object") throw new Error("Invalid public decryption response");
      const clearValues = result.clearValues as Record<string, unknown>;
      const values = handles.map((handle) => {
        const value = clearValues[handle.toLowerCase()];
        if ((typeof value !== "bigint" && typeof value !== "number") ||
          !Number.isSafeInteger(Number(value)) || Number(value) < 0 || Number(value) > 255) {
          throw new Error("Public decryption did not return a uint8 for every stored handle");
        }
        return Number(value);
      });
      batches.push({ start, handles, values, abiEncodedClearValues: result.abiEncodedClearValues, decryptionProof: result.decryptionProof });
    }
    document.records.push({ round, batches });
  }
  const report = await verifyReplay(reader, document);
  return { document, report };
}
