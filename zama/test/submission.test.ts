import { expect } from "chai";
import { ethers, fhevm } from "hardhat";

describe("Proof-bound planning submissions (local mocks)", function () {
  async function fixture(prepare = true) {
    const signers = await ethers.getSigners();
    const players = signers.slice(0, 6);
    const outsider = signers[7];
    const token = await (await ethers.getContractFactory("EphirumTestToken")).deploy();
    const arena = await (await ethers.getContractFactory("EphirumArena")).deploy(await token.getAddress());
    const address = await arena.getAddress();
    await (await arena.createArena()).wait();
    for (let i = 0; i < 6; i++) {
      const player = players[i];
      await (await token.connect(player).getFunction("faucet")()).wait();
      const now = (await ethers.provider.getBlock("latest"))!.timestamp;
      await (await token.connect(player).getFunction("setOperator")(address, now + 3600)).wait();
      await (await arena.connect(player).getFunction("requestJoin")(1)).wait();
      const proof = await fhevm.publicDecrypt([await arena.getFundingHandle(1, i)]);
      await (await arena.confirmJoin(1, i, true, proof.decryptionProof)).wait();
    }
    await (await arena.startArena(1)).wait();
    if (prepare) for (let i = 0; i < 6; i++) await (await arena.prepareView(1, i)).wait();
    const encrypt = (player: typeof players[number], code: number, contract = address) =>
      fhevm.createEncryptedInput(contract, player.address).add8(code).encrypt();
    return { players, outsider, arena, address, encrypt };
  }

  it("accepts all action codes identically and locks one submission per participant", async function () {
    const { players, arena, encrypt } = await fixture();
    const timing = await arena.getMatchTiming(1);
    expect((await arena.getPlanningState(1)).round).to.equal(1n);
    for (let i = 0; i < 6; i++) {
      const input = await encrypt(players[i], i);
      await expect(arena.connect(players[i]).getFunction("submitAction")(1, 1, input.handles[0], input.inputProof))
        .to.emit(arena, "ActionSubmitted").withArgs(1n, 1n, BigInt(i));
      await expect(arena.connect(players[i]).getFunction("submitAction")(1, 1, input.handles[0], input.inputProof))
        .to.be.revertedWithCustomError(arena, "AlreadySubmitted");
    }
    expect((await arena.getPlanningState(1)).submitted).to.deep.equal([true, true, true, true, true, true]);
    expect((await arena.getMatchTiming(1)).recoveryDeadline).to.equal(timing.recoveryDeadline);
    expect((await arena.getArena(1)).phase).to.equal(2n);
  });

  it("accepts invalid secret codes without a plaintext validity oracle", async function () {
    const { players, arena, encrypt } = await fixture();
    for (const [i, code] of [6, 255].entries()) {
      const input = await encrypt(players[i], code);
      await expect(arena.connect(players[i]).getFunction("submitAction")(1, 1, input.handles[0], input.inputProof))
        .to.emit(arena, "ActionSubmitted").withArgs(1n, 1n, BigInt(i));
    }
    expect((await arena.getPlanningState(1)).submitted).to.deep.equal([true, true, false, false, false, false]);
  });

  it("rejects wrong signer, wrong contract, malformed proof, stale round and outsiders atomically", async function () {
    const { players, outsider, arena, encrypt } = await fixture();
    const before = await arena.getMatchTiming(1);
    const input = await encrypt(players[0], 2);
    await expect(arena.connect(players[1]).getFunction("submitAction")(1, 1, input.handles[0], input.inputProof)).to.be.reverted;
    await expect(arena.submitAction(1, 1, input.handles[0], "0x")).to.be.reverted;
    await expect(arena.submitAction(1, 0, input.handles[0], input.inputProof)).to.be.revertedWithCustomError(arena, "WrongRound");
    await expect(arena.submitAction(1, 2, input.handles[0], input.inputProof)).to.be.revertedWithCustomError(arena, "WrongRound");
    await expect(arena.submitAction(999, 1, input.handles[0], input.inputProof)).to.be.revertedWithCustomError(arena, "InvalidArena");
    const smoke = await (await ethers.getContractFactory("FHESmoke")).deploy();
    const wrongContract = await encrypt(players[0], 2, await smoke.getAddress());
    await expect(arena.submitAction(1, 1, wrongContract.handles[0], wrongContract.inputProof)).to.be.reverted;
    const strangerInput = await encrypt(outsider, 2);
    await expect(arena.connect(outsider).getFunction("submitAction")(1, 1, strangerInput.handles[0], strangerInput.inputProof))
      .to.be.revertedWithCustomError(arena, "NotEntitled");
    expect((await arena.getPlanningState(1)).submitted).to.deep.equal([false, false, false, false, false, false]);
    expect((await arena.getMatchTiming(1)).recoveryDeadline).to.equal(before.recoveryDeadline);
    await (await arena.submitAction(1, 1, input.handles[0], input.inputProof)).wait();
  });

  it("rejects submissions during preparation, at deadline and after whole-arena recovery", async function () {
    const { players, outsider, arena, encrypt } = await fixture(false);
    const input = await encrypt(players[0], 0);
    await expect(arena.submitAction(1, 1, input.handles[0], input.inputProof)).to.be.revertedWithCustomError(arena, "InvalidPhase");
    for (let i = 0; i < 6; i++) await (await arena.prepareView(1, i)).wait();
    const timing = await arena.getMatchTiming(1);
    await ethers.provider.send("evm_setNextBlockTimestamp", [Number(timing.planningDeadline)]);
    await expect(arena.submitAction(1, 1, input.handles[0], input.inputProof)).to.be.revertedWithCustomError(arena, "Deadline");
    expect((await arena.getPlanningState(1)).submitted).to.deep.equal([false, false, false, false, false, false]);
    await ethers.provider.send("evm_setNextBlockTimestamp", [Number(timing.recoveryDeadline)]);
    await (await arena.connect(outsider).getFunction("recoverInactiveArena")(1)).wait();
    await expect(arena.submitAction(1, 1, input.handles[0], input.inputProof)).to.be.revertedWithCustomError(arena, "InvalidPhase");
  });
});
