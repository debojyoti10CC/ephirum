import { expect } from "chai";
import { ethers, fhevm } from "hardhat";
import { FhevmType } from "@fhevm/hardhat-plugin";
import { createReplayReader, readVerifiedReplay } from "../lib/replay-reader";

describe("Six-player encrypted rounds and settlement (local mocks)", function () {
  this.timeout(180_000);
  async function fixture(seed?: number[][], harness = false) {
    const signers = await ethers.getSigners();
    const players = signers.slice(0, 6), outsider = signers[7];
    const token = await (await ethers.getContractFactory("EphirumTestToken")).deploy();
    const arena = await (await ethers.getContractFactory(seed || harness ? "ArenaEngineHarness" : "EphirumArena")).deploy(await token.getAddress());
    const address = await arena.getAddress();
    await (await arena.createArena()).wait();
    for (let i = 0; i < 6; i++) {
      const player = players[i];
      await (await token.connect(player).getFunction("faucet")()).wait();
      const now = (await ethers.provider.getBlock("latest"))!.timestamp;
      await (await token.connect(player).getFunction("setOperator")(address, now + 86400)).wait();
      await (await arena.connect(player).getFunction("requestJoin")(1)).wait();
      const proof = await fhevm.publicDecrypt([await arena.getFundingHandle(1, i)]);
      await (await arena.confirmJoin(1, i, true, proof.decryptionProof)).wait();
    }
    await (await arena.startArena(1)).wait();
    if (seed) {
      const input = fhevm.createEncryptedInput(address, players[0].address);
      for (const row of seed) for (const value of row) input.add8(value);
      const encrypted = await input.encrypt();
      await (await arena.getFunction("seedTestState")(1, encrypted.handles, encrypted.inputProof)).wait();
    }
    const prepare = async () => {
      for (let i = 0; i < 6; i++) await (await arena.connect(outsider).getFunction("prepareView")(1, i)).wait();
    };
    const submit = async (round: number, codes: number[]) => {
      for (let i = 0; i < 6; i++) {
        const input = await fhevm.createEncryptedInput(address, players[i].address).add8(codes[i]).encrypt();
        await (await arena.connect(players[i]).getFunction("submitAction")(1, round, input.handles[0], input.inputProof)).wait();
      }
    };
    const stages = async (round: number) => {
      for (const index of [5, 3, 1, 4, 2, 0]) {
        const receipt = await (await arena.connect(outsider).getFunction("resolveMove")(1, round, index)).wait();
        expect(receipt!.gasUsed).to.be.lt(16_000_000n);
      }
      for (let i = 0; i < 6; i++) {
        const receipt = await (await arena.connect(outsider).getFunction("resolveDamage")(1, round, i)).wait();
        expect(receipt!.gasUsed).to.be.lt(16_000_000n);
      }
      const handle = await arena.getOutcomeHandle(1);
      const proof = await fhevm.publicDecrypt([handle]);
      return { proof, outcome: Number(proof.clearValues[handle]) };
    };
    // Keep decryption tied to the token contract, not arena snapshot permissions.
    const tokenBalance = async (player: typeof players[number]) => fhevm.userDecryptEuint(FhevmType.euint64,
      await token.confidentialBalanceOf(player.address), await token.getAddress(), player);
    const revealAndVerify = async () => {
      const last = Number((await arena.getReplayStatus(1)).round);
      for (let round = 0; round <= last; round++) {
        const info = await arena.getTranscriptInfo(1, round);
        for (let start = 0; start < Number(info.handleCount); start += 12) {
          const count = Math.min(12, Number(info.handleCount) - start);
          const receipt = await (await arena.connect(outsider).getFunction("requestReplayReveal")(1, round, start, count)).wait();
          expect(receipt!.gasUsed).to.be.lt(16_000_000n);
        }
      }
      return readVerifiedReplay(createReplayReader(arena), "1", (handles) => fhevm.publicDecrypt(handles));
    };
    return { players, outsider, token, arena, address, prepare, submit, stages, tokenBalance, revealAndVerify };
  }

  it("view grants do not authorize raw own or opponent world handles", async function () {
    const { players, outsider, arena, prepare } = await fixture(undefined, true);
    await prepare();
    const own = await arena.getView(1);
    expect(await fhevm.userDecryptEuint(FhevmType.euint8, own.snapshot.ownHP, await arena.getAddress(), players[0])).to.equal(3n);
    const action = await fhevm.createEncryptedInput(await arena.getAddress(), players[0].address).add8(5).encrypt();
    await (await arena.submitAction(1, 1, action.handles[0], action.inputProof)).wait();
    const actionHandle = await arena.getFunction("getTestAction")(1, 0);
    for (const intruder of [players[1], outsider]) {
      let denied = false;
      try { await fhevm.userDecryptEuint(FhevmType.euint8, actionHandle, await arena.getAddress(), intruder); }
      catch { denied = true; }
      expect(denied, "opponents cannot decrypt the stored normalized action").to.equal(true);
    }
    for (const seat of [0, 1]) {
      const handles = await arena.getFunction("getTestWorld")(1, seat);
      for (const handle of handles) {
        let denied = false;
        try { await fhevm.publicDecrypt([handle]); } catch { denied = true; }
        expect(denied, "world secrets cannot become publicly decryptable during play").to.equal(true);
      }
      for (const player of [players[0], players[1], outsider]) {
        for (const handle of handles) {
          let denied = false;
          try { await fhevm.userDecryptEuint(FhevmType.euint8, handle, await arena.getAddress(), player); }
          catch { denied = true; }
          expect(denied, "snapshot access must not authorize mutable world secrets").to.equal(true);
        }
      }
    }
  });

  it("ignores dead-player movement and refreshes masked views after a verified ongoing round", async function () {
    const seed = [[0, 0, 3], [7, 7, 3], [1, 0, 0], [4, 4, 0], [5, 4, 0], [6, 4, 0]];
    const { players, arena, prepare, submit, stages } = await fixture(seed);
    await prepare();
    const initial = await arena.getView(1);
    expect(await fhevm.userDecryptEbool(initial.snapshot.enemyVisible[1], await arena.getAddress(), players[0])).to.equal(false);
    await submit(1, [1, 4, 2, 3, 4, 5]);
    await (await arena.resolveRound(1, 1)).wait();
    const { proof, outcome } = await stages(1);
    expect(outcome).to.equal(0);
    await (await arena.finalizeRound(1, 1, 0, proof.decryptionProof)).wait();
    await expect(arena.getView(1)).to.be.revertedWithCustomError(arena, "InvalidPhase");
    await prepare();
    const next = await arena.connect(players[2]).getFunction("getView")(1);
    expect(next.round).to.equal(2n);
    expect(await fhevm.userDecryptEuint(FhevmType.euint8, next.snapshot.ownX, await arena.getAddress(), players[2])).to.equal(1n);
    expect(await fhevm.userDecryptEuint(FhevmType.euint8, next.snapshot.ownHP, await arena.getAddress(), players[2])).to.equal(0n);
    for (const handle of next.snapshot.enemyVisible) {
      expect(await fhevm.userDecryptEbool(handle, await arena.getAddress(), players[2])).to.equal(false);
    }
  });

  it("deadline waits finish a ten-round draw with verified proofs and six refunds", async function () {
    const { players, outsider, arena, prepare, stages, tokenBalance, revealAndVerify } = await fixture();
    let staleProof: string | undefined;
    for (let round = 1; round <= 10; round++) {
      await prepare();
      const view = await arena.getView(1);
      expect(view.round).to.equal(BigInt(round));
      expect((await arena.getPlanningState(1)).submitted).to.deep.equal([false, false, false, false, false, false]);
      if (round === 1) await expect(arena.resolveRound(1, round)).to.be.revertedWithCustomError(arena, "NotReady");
      const timing = await arena.getMatchTiming(1);
      await ethers.provider.send("evm_setNextBlockTimestamp", [Number(timing.planningDeadline)]);
      await (await arena.connect(outsider).getFunction("resolveRound")(1, round)).wait();
      const { proof, outcome } = await stages(round);
      expect(outcome).to.equal(round === 10 ? 7 : 0);
      if (staleProof) await expect(arena.finalizeRound(1, round, 0, staleProof)).to.be.reverted;
      if (round === 1) {
        staleProof = proof.decryptionProof;
        await expect(arena.finalizeRound(1, round, 1, proof.decryptionProof)).to.be.reverted;
        await expect(arena.finalizeRound(1, round + 1, 0, proof.decryptionProof)).to.be.revertedWithCustomError(arena, "WrongRound");
        await expect(arena.finalizeRound(1, round, 0, "0x")).to.be.reverted;
        await expect(arena.finalizeRound(1, round, 8, proof.decryptionProof)).to.be.revertedWithCustomError(arena, "InvalidOutcome");
      }
      await (await arena.connect(outsider).getFunction("finalizeRound")(1, round, outcome, proof.decryptionProof)).wait();
      await expect(arena.finalizeRound(1, round, outcome, proof.decryptionProof)).to.be.revertedWithCustomError(arena, "InvalidPhase");
    }
    expect((await arena.getArena(1)).phase).to.equal(8n);
    await expect(arena.recoverInactiveArena(1)).to.be.revertedWithCustomError(arena, "InvalidPhase");
    await expect(arena.claimPrize(1)).to.be.revertedWithCustomError(arena, "InvalidPhase");
    for (const player of players) {
      await (await arena.connect(player).getFunction("claimRefund")(1)).wait();
      expect(await tokenBalance(player)).to.equal(100_000_000n);
    }
    await expect(arena.claimRefund(1)).to.be.revertedWithCustomError(arena, "NotEntitled");
    const reader = createReplayReader(arena);
    let failed = false, decryptCalls = 0;
    try {
      await readVerifiedReplay(reader, "1", async (handles) => {
        decryptCalls++;
        return fhevm.publicDecrypt(handles);
      });
    } catch { failed = true; }
    expect(failed, "unrequested transcript cannot be reported as verified").to.equal(true);
    expect(decryptCalls).to.equal(0);
    const { document, report } = await revealAndVerify();
    expect(document.records.length).to.equal(11);
    expect(report.roundsVerified).to.equal(10);
    expect(report.proofBatchesVerified).to.equal(42);
    expect(report.terminalPhase).to.equal(8);
    expect(report.outcome).to.equal(7);
  });

  it("verifies a real-spawn winner match and its entire public replay after payout", async function () {
    const { players, arena, prepare, submit, stages, tokenBalance, revealAndVerify } = await fixture();
    for (let round = 1; round <= 9; round++) {
      await prepare();
      const codes: number[] = [];
      for (let i = 0; i < 6; i++) {
        if (round === 9) { codes.push(i === 0 ? 5 : 0); continue; }
        const view = await arena.connect(players[i]).getFunction("getView")(1);
        const x = await fhevm.userDecryptEuint(FhevmType.euint8, view.snapshot.ownX, await arena.getAddress(), players[i]);
        const y = await fhevm.userDecryptEuint(FhevmType.euint8, view.snapshot.ownY, await arena.getAddress(), players[i]);
        codes.push(x < 3n ? 2 : x > 3n ? 4 : y < 3n ? 3 : y > 3n ? 1 : 0);
      }
      await submit(round, codes);
      await (await arena.resolveRound(1, round)).wait();
      const { proof, outcome } = await stages(round);
      expect(outcome).to.equal(round === 9 ? 1 : 0);
      await (await arena.finalizeRound(1, round, outcome, proof.decryptionProof)).wait();
    }
    await (await arena.claimPrize(1)).wait();
    expect(await tokenBalance(players[0])).to.equal(150_000_000n);
    const { report } = await revealAndVerify();
    expect(report.roundsVerified).to.equal(9);
    expect(report.proofBatchesVerified).to.equal(38);
    expect(report.terminalPhase).to.equal(7);
    expect(report.outcome).to.equal(1);
  });

  it("verifies the sole survivor and pays only the winner from actual deposits", async function () {
    const seed = [[1, 1, 1], [3, 1, 1], [1, 2, 1], [6, 7, 0], [7, 6, 0], [6, 6, 0]];
    const { players, outsider, arena, prepare, submit, stages, tokenBalance } = await fixture(seed);
    await (await arena.createArena()).wait();
    await (await arena.connect(players[3]).getFunction("requestJoin")(2)).wait();
    await prepare();
    const deadView = await arena.connect(players[3]).getFunction("getView")(1);
    for (const handle of deadView.snapshot.enemyVisible) {
      expect(await fhevm.userDecryptEbool(handle, await arena.getAddress(), players[3])).to.equal(false);
    }
    // Seat 1 moves into attack range; seat 2 is already adjacent. One attack hits both.
    await submit(1, [5, 4, 0, 5, 5, 5]);
    await (await arena.connect(outsider).getFunction("resolveRound")(1, 1)).wait();
    const { proof, outcome } = await stages(1);
    expect(outcome).to.equal(1);
    await expect(arena.claimPrize(1)).to.be.revertedWithCustomError(arena, "InvalidPhase");
    await (await arena.connect(outsider).getFunction("finalizeRound")(1, 1, outcome, proof.decryptionProof)).wait();
    expect((await arena.getArena(1)).phase).to.equal(7n);
    await expect(arena.connect(players[1]).getFunction("claimPrize")(1)).to.be.revertedWithCustomError(arena, "NotEntitled");
    await expect(arena.connect(outsider).getFunction("claimPrize")(1)).to.be.revertedWithCustomError(arena, "NotEntitled");
    await (await arena.claimPrize(1)).wait();
    expect(await tokenBalance(players[0])).to.equal(150_000_000n);
    for (const loser of players.slice(1)) expect(await tokenBalance(loser)).to.equal(loser.address === players[3].address ? 80_000_000n : 90_000_000n);
    const otherLobby = await arena.getArena(2);
    await ethers.provider.send("evm_setNextBlockTimestamp", [Number(otherLobby.deadline)]);
    await (await arena.cancelExpiredLobby(2)).wait();
    await (await arena.connect(players[3]).getFunction("claimRefund")(2)).wait();
    expect(await tokenBalance(players[3])).to.equal(90_000_000n);
    await expect(arena.claimPrize(1)).to.be.revertedWithCustomError(arena, "NotEntitled");
    await expect(arena.claimRefund(1)).to.be.revertedWithCustomError(arena, "InvalidPhase");
    await expect(arena.recoverInactiveArena(1)).to.be.revertedWithCustomError(arena, "InvalidPhase");
  });

  it("cancels stalled movement/damage globally and preserves all refund entitlements", async function () {
    for (const stopInDamage of [false, true]) {
      const { players, outsider, arena, prepare, submit, tokenBalance } = await fixture();
      await prepare();
      await submit(1, [0, 0, 0, 0, 0, 0]);
      await (await arena.resolveRound(1, 1)).wait();
      if (stopInDamage) {
        for (let i = 0; i < 6; i++) await (await arena.resolveMove(1, 1, i)).wait();
        await (await arena.resolveDamage(1, 1, 0)).wait();
      } else {
        await (await arena.resolveMove(1, 1, 0)).wait();
      }
      const deadline = (await arena.getMatchTiming(1)).recoveryDeadline;
      await expect(arena.claimRefund(1)).to.be.revertedWithCustomError(arena, "InvalidPhase");
      await ethers.provider.send("evm_setNextBlockTimestamp", [Number(deadline)]);
      await (await arena.connect(outsider).getFunction("recoverInactiveArena")(1)).wait();
      await expect(arena.resolveMove(1, 1, 1)).to.be.revertedWithCustomError(arena, "InvalidPhase");
      await expect(arena.resolveDamage(1, 1, 1)).to.be.revertedWithCustomError(arena, "InvalidPhase");
      for (const player of players) {
        await (await arena.connect(player).getFunction("claimRefund")(1)).wait();
        expect(await tokenBalance(player)).to.equal(100_000_000n);
      }
    }
  });

  it("cannot finalize a losing unresolved outcome after global timeout cancellation", async function () {
    const seed = [[1, 1, 1], [2, 1, 1], [7, 7, 0], [6, 7, 0], [7, 6, 0], [6, 6, 0]];
    const { players, outsider, arena, prepare, submit, stages, tokenBalance } = await fixture(seed);
    await prepare();
    await submit(1, [5, 0, 0, 0, 0, 0]);
    await (await arena.resolveRound(1, 1)).wait();
    const { proof, outcome } = await stages(1);
    expect(outcome).to.equal(1);
    const deadline = (await arena.getMatchTiming(1)).recoveryDeadline;
    await ethers.provider.send("evm_setNextBlockTimestamp", [Number(deadline)]);
    await (await arena.connect(outsider).getFunction("recoverInactiveArena")(1)).wait();
    await expect(arena.finalizeRound(1, 1, outcome, proof.decryptionProof)).to.be.revertedWithCustomError(arena, "InvalidPhase");
    await expect(arena.claimPrize(1)).to.be.revertedWithCustomError(arena, "InvalidPhase");
    for (const player of players) {
      await (await arena.connect(player).getFunction("claimRefund")(1)).wait();
      expect(await tokenBalance(player)).to.equal(100_000_000n);
    }
  });

  it("freezes pre-damage liveness so simultaneous lethal attacks draw", async function () {
    const seed = [[1, 1, 1], [2, 1, 1], [7, 7, 0], [6, 7, 0], [7, 6, 0], [6, 6, 0]];
    const { arena, prepare, submit } = await fixture(seed);
    await prepare();
    await submit(1, [5, 5, 0, 0, 0, 0]);
    await (await arena.resolveRound(1, 1)).wait();
    await expect(arena.resolveDamage(1, 1, 0)).to.be.revertedWithCustomError(arena, "InvalidPhase");
    await expect(arena.resolveMove(1, 2, 0)).to.be.revertedWithCustomError(arena, "WrongRound");
    await expect(arena.resolveMove(1, 1, 6)).to.be.revertedWithCustomError(arena, "InvalidSeat");
    const before = (await arena.getMatchTiming(1)).recoveryDeadline;
    await (await arena.resolveMove(1, 1, 5)).wait();
    await expect(arena.resolveMove(1, 1, 5)).to.be.revertedWithCustomError(arena, "AlreadyResolved");
    expect((await arena.getMatchTiming(1)).recoveryDeadline).to.equal(before);
    for (let i = 0; i < 5; i++) await (await arena.resolveMove(1, 1, i)).wait();
    for (let i = 0; i < 6; i++) await (await arena.resolveDamage(1, 1, i)).wait();
    const handle = await arena.getOutcomeHandle(1);
    const proof = await fhevm.publicDecrypt([handle]);
    expect(Number(proof.clearValues[handle])).to.equal(7);
    await (await arena.finalizeRound(1, 1, 7, proof.decryptionProof)).wait();
    expect((await arena.getArena(1)).phase).to.equal(8n);
  });
});
