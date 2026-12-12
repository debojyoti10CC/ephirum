import { expect } from "chai";
import { ethers, fhevm } from "hardhat";
import { FhevmType } from "@fhevm/hardhat-plugin";
import { verifyReplay } from "../lib/replay";
import { createReplayReader } from "../lib/replay-reader";

describe("Terminal-only proof-bound replay batches (local mocks)", function () {
  this.timeout(180_000);
  async function fixture() {
    const signers = await ethers.getSigners();
    const players = signers.slice(0, 6), outsider = signers[7];
    const token = await (await ethers.getContractFactory("EphirumTestToken")).deploy();
    const arena = await (await ethers.getContractFactory("EphirumArena")).deploy(await token.getAddress());
    const address = await arena.getAddress();
    await (await arena.createArena()).wait();
    for (let i = 0; i < 6; i++) {
      await (await token.connect(players[i]).getFunction("faucet")()).wait();
      const now = (await ethers.provider.getBlock("latest"))!.timestamp;
      await (await token.connect(players[i]).getFunction("setOperator")(address, now + 86400)).wait();
      await (await arena.connect(players[i]).getFunction("requestJoin")(1)).wait();
      const proof = await fhevm.publicDecrypt([await arena.getFundingHandle(1, i)]);
      await (await arena.confirmJoin(1, i, true, proof.decryptionProof)).wait();
    }
    await (await arena.startArena(1)).wait();
    const prepare = async () => {
      for (let i = 0; i < 6; i++) await (await arena.prepareView(1, i)).wait();
    };
    const submit = async (seat: number, action: number) => {
      const input = await fhevm.createEncryptedInput(address, players[seat].address).add8(action).encrypt();
      await (await arena.connect(players[seat]).getFunction("submitAction")(1, 1, input.handles[0], input.inputProof)).wait();
    };
    const lockAtDeadline = async () => {
      const deadline = (await arena.getPlanningState(1)).deadline;
      await ethers.provider.send("evm_setNextBlockTimestamp", [Number(deadline)]);
      await (await arena.resolveRound(1, 1)).wait();
    };
    const cancel = async () => {
      const deadline = (await arena.getMatchTiming(1)).recoveryDeadline;
      await ethers.provider.send("evm_setNextBlockTimestamp", [Number(deadline)]);
      await (await arena.connect(outsider).getFunction("recoverInactiveArena")(1)).wait();
    };
    const reveal = async (round: number) => {
      const info = await arena.getTranscriptInfo(1, round);
      const batches = [];
      for (let start = 0; start < Number(info.handleCount); start += 12) {
        const count = Math.min(12, Number(info.handleCount) - start);
        const handles = Array.from(await arena.getReplayHandles(1, round, start, count)) as `0x${string}`[];
        await (await arena.connect(outsider).getFunction("requestReplayReveal")(1, round, start, count)).wait();
        // SDK clear-value maps deduplicate keys; request unique handles so signatures
        // and canonical cleartexts cover the same first-occurrence-ordered list.
        const result = await fhevm.publicDecrypt([...new Set(handles)]);
        expect(await arena.getFunction("verifyReplayBatch").staticCall(1, round, start, count,
          result.abiEncodedClearValues, result.decryptionProof)).to.equal(true);
        batches.push({ start, handles, values: handles.map((handle) => Number(result.clearValues[handle])),
          abiEncodedClearValues: result.abiEncodedClearValues, decryptionProof: result.decryptionProof });
      }
      return { round, batches };
    };
    return { players, outsider, token, arena, address, prepare, submit, lockAtDeadline, cancel, reveal };
  }

  it("forbids preterminal getters/reveal and bounds terminal batches without token disclosure", async function () {
    const { players, token, arena, prepare, submit, cancel, reveal } = await fixture();
    await expect(arena.getReplayStatus(1)).to.be.revertedWithCustomError(arena, "InvalidPhase");
    await expect(arena.getTranscriptInfo(1, 0)).to.be.revertedWithCustomError(arena, "InvalidPhase");
    await expect(arena.getReplayHandles(1, 0, 0, 12)).to.be.revertedWithCustomError(arena, "InvalidPhase");
    await expect(arena.requestReplayReveal(1, 0, 0, 12)).to.be.revertedWithCustomError(arena, "InvalidPhase");
    await prepare();
    await submit(0, 255);
    await submit(1, 5);
    await cancel();
    expect((await arena.getReplayStatus(1)).hasInitial).to.equal(true);
    const aborted = await arena.getTranscriptInfo(1, 1);
    expect(aborted.exists).to.equal(true);
    expect(aborted.complete).to.equal(false);
    expect(aborted.finalized).to.equal(false);
    expect(aborted.abortedPhase).to.equal(2n);
    expect(aborted.resolvedMask).to.equal(0n);
    expect(aborted.handleCount).to.equal(42n);
    for (const [start, count] of [[0, 0], [0, 13], [17, 2], [250, 12]]) {
      await expect(arena.requestReplayReveal(1, 0, start, count)).to.be.revertedWithCustomError(arena, "ReplayBounds");
    }
    await expect(arena.requestReplayReveal(1, 99, 0, 1)).to.be.revertedWithCustomError(arena, "NoTranscript");
    await expect(arena.getFunction("verifyReplayBatch").staticCall(1, 0, 0, 1, "0x", "0x"))
      .to.be.revertedWithCustomError(arena, "NotRevealed");
    // Refund is independent of reveal; this test never puts wallet authorization signatures in artifacts.
    await (await arena.claimRefund(1)).wait();
    // A permissionless caller cannot grief a normal batch by revealing one slot first.
    await (await arena.requestReplayReveal(1, 0, 0, 1)).wait();
    expect((await arena.getTranscriptInfo(1, 0)).revealedMask).to.equal(1n);
    const initial = await reveal(0);
    expect((await arena.getTranscriptInfo(1, 0)).revealedMask).to.equal((1n << 18n) - 1n);
    await expect(arena.requestReplayReveal(1, 0, 0, 1)).to.be.revertedWithCustomError(arena, "AlreadyRevealed");
    const record = await reveal(1);
    const document = { arenaId: "1", records: [initial, record] };
    const report = await verifyReplay(createReplayReader(arena), document);
    expect(report.proofBatchesVerified).to.equal(6);
    expect(report.abortedRound).to.equal(1);
    const forged = structuredClone(document);
    const repeated = forged.records[1].batches[1];
    const duplicate = repeated.handles.findIndex((handle, index) => repeated.handles.indexOf(handle) !== index);
    expect(duplicate).to.be.gte(0);
    repeated.values[duplicate] = (repeated.values[duplicate] + 1) % 256;
    let rejected = false;
    try { await verifyReplay(createReplayReader(arena), forged); } catch { rejected = true; }
    expect(rejected, "a duplicated ciphertext cannot be assigned two plaintext values").to.equal(true);
    const values = record.batches.flatMap((batch) => batch.values);
    expect(values.slice(18, 24)).to.deep.equal([0, 5, 0, 0, 0, 0]);
    expect(values.slice(0, 18)).to.deep.equal(values.slice(24, 42));
    const balanceHandle = await token.confidentialBalanceOf(players[0].address);
    const gameplayHandles = [...initial.batches, ...record.batches].flatMap((batch) => batch.handles);
    expect(gameplayHandles).not.to.include(balanceHandle);
    let denied = false;
    try { await fhevm.publicDecrypt([balanceHandle]); } catch { denied = true; }
    expect(denied, "public gameplay reveal must not publish token balances").to.equal(true);
    expect(await fhevm.userDecryptEuint(FhevmType.euint64, balanceHandle, await token.getAddress(), players[0])).to.equal(100_000_000n);
  });

  it("binds cleartexts to exact stored rounds/handles and rejects tampered proofs", async function () {
    const { arena, prepare, lockAtDeadline, cancel, reveal } = await fixture();
    await prepare();
    await lockAtDeadline();
    for (let i = 0; i < 6; i++) await (await arena.resolveMove(1, 1, i)).wait();
    for (let i = 0; i < 6; i++) await (await arena.resolveDamage(1, 1, i)).wait();
    const outcome = await fhevm.publicDecrypt([await arena.getOutcomeHandle(1)]);
    await (await arena.finalizeRound(1, 1, 0, outcome.decryptionProof)).wait();
    await cancel();
    const info = await arena.getTranscriptInfo(1, 1);
    expect(info.complete).to.equal(true);
    expect(info.finalized).to.equal(true);
    expect(info.handleCount).to.equal(43n);
    expect((await arena.getTranscriptInfo(1, 2)).exists).to.equal(false);
    const initial = await reveal(0), round = await reveal(1);
    const report = await verifyReplay(createReplayReader(arena), { arenaId: "1", records: [initial, round] });
    expect(report.roundsVerified).to.equal(1);
    expect(report.abortedRound).to.equal(undefined);
    const batch = round.batches[0], count = batch.values.length;
    await expect(arena.getFunction("verifyReplayBatch").staticCall(1, 1, 0, count, batch.abiEncodedClearValues, "0x")).to.be.reverted;
    await expect(arena.getFunction("verifyReplayBatch").staticCall(1, 1, 0, count, "0x", batch.decryptionProof))
      .to.be.revertedWithCustomError(arena, "InvalidCleartext");
    const modified = [...batch.values]; modified[0] = (modified[0] + 1) % 8;
    const encoded = ethers.AbiCoder.defaultAbiCoder().encode(Array(count).fill("uint8"), modified);
    await expect(arena.getFunction("verifyReplayBatch").staticCall(1, 1, 0, count, encoded, batch.decryptionProof)).to.be.reverted;
    await expect(arena.getFunction("verifyReplayBatch").staticCall(1, 1, 1, count, batch.abiEncodedClearValues, batch.decryptionProof)).to.be.reverted;
    // Round-1 pre-state legitimately references the same immutable spawn handles.
    expect(await arena.getFunction("verifyReplayBatch").staticCall(1, 1, 0, count,
      initial.batches[0].abiEncodedClearValues, initial.batches[0].decryptionProof)).to.equal(true);
    await expect(arena.getFunction("verifyReplayBatch").staticCall(1, 1, 12, count,
      initial.batches[0].abiEncodedClearValues, initial.batches[0].decryptionProof)).to.be.reverted;
    expect(round.batches.flatMap((part) => part.values).at(-1)).to.equal(0);
  });

  it("records actual partially applied moves/damage and their public stage masks on cancellation", async function () {
    for (const stopInDamage of [false, true]) {
      const { arena, prepare, submit, lockAtDeadline, cancel, reveal } = await fixture();
      await prepare();
      await submit(0, 2);
      await lockAtDeadline();
      if (stopInDamage) {
        for (let i = 0; i < 6; i++) await (await arena.resolveMove(1, 1, i)).wait();
        await (await arena.resolveDamage(1, 1, 2)).wait();
      } else {
        await (await arena.resolveMove(1, 1, 0)).wait();
      }
      await cancel();
      const info = await arena.getTranscriptInfo(1, 1);
      expect(info.complete).to.equal(false);
      expect(info.abortedPhase).to.equal(stopInDamage ? 5n : 4n);
      expect(info.resolvedMask).to.equal(stopInDamage ? 4n : 1n);
      const initial = await reveal(0), record = await reveal(1);
      const report = await verifyReplay(createReplayReader(arena), { arenaId: "1", records: [initial, record] });
      expect(report.abortedRound).to.equal(1);
      const values = record.batches.flatMap((part) => part.values);
      expect(values[24]).to.equal(values[0] + 1);
      for (let i = 1; i < 6; i++) expect(values.slice(24 + i * 3, 27 + i * 3)).to.deep.equal(values.slice(i * 3, i * 3 + 3));
    }
  });

  it("verifies cancellation during initial view preparation without inventing a round", async function () {
    const { arena, cancel, reveal } = await fixture();
    await (await arena.prepareView(1, 0)).wait();
    await cancel();
    expect((await arena.getReplayStatus(1)).round).to.equal(0n);
    const initial = await reveal(0);
    const report = await verifyReplay(createReplayReader(arena), { arenaId: "1", records: [initial] });
    expect(report.roundsVerified).to.equal(0);
    expect(report.proofBatchesVerified).to.equal(2);
  });

  it("preserves a complete but unfinalized outcome when recovery wins the race", async function () {
    const { arena, prepare, lockAtDeadline, cancel, reveal } = await fixture();
    await prepare();
    await lockAtDeadline();
    for (let i = 0; i < 6; i++) await (await arena.resolveMove(1, 1, i)).wait();
    for (let i = 0; i < 6; i++) await (await arena.resolveDamage(1, 1, i)).wait();
    const proof = await fhevm.publicDecrypt([await arena.getOutcomeHandle(1)]);
    await cancel();
    await expect(arena.finalizeRound(1, 1, 0, proof.decryptionProof)).to.be.revertedWithCustomError(arena, "InvalidPhase");
    const info = await arena.getTranscriptInfo(1, 1);
    expect(info.complete).to.equal(true);
    expect(info.finalized).to.equal(false);
    expect(info.abortedPhase).to.equal(0n);
    const initial = await reveal(0), round = await reveal(1);
    const report = await verifyReplay(createReplayReader(arena), { arenaId: "1", records: [initial, round] });
    expect(report.roundsVerified).to.equal(1);
    expect(report.outcome).to.equal(0);
    expect(report.terminalPhase).to.equal(1);
  });

  it("permits a cancelled empty lobby with no fabricated transcript", async function () {
    const token = await (await ethers.getContractFactory("EphirumTestToken")).deploy();
    const arena = await (await ethers.getContractFactory("EphirumArena")).deploy(await token.getAddress());
    await (await arena.createArena()).wait();
    await ethers.provider.send("evm_setNextBlockTimestamp", [Number((await arena.getArena(1)).deadline)]);
    await (await arena.cancelExpiredLobby(1)).wait();
    expect((await arena.getReplayStatus(1)).hasInitial).to.equal(false);
    expect((await verifyReplay(createReplayReader(arena), { arenaId: "1", records: [] })).roundsVerified).to.equal(0);
    expect((await arena.getTranscriptInfo(1, 0)).handleCount).to.equal(0n);
    await expect(arena.requestReplayReveal(1, 0, 0, 1)).to.be.revertedWithCustomError(arena, "NoTranscript");
  });
});
