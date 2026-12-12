import { expect } from "chai";
import { ethers, fhevm } from "hardhat";
import { FhevmType } from "@fhevm/hardhat-plugin";

describe("Six-player encrypted start and recovery (local mocks)", function () {
  async function fixture() {
    const signers = await ethers.getSigners();
    const players = signers.slice(0, 6);
    const outsider = signers[7]; // Signer 6 is reserved by the mock relayer.
    const token = await (await ethers.getContractFactory("EphirumTestToken")).deploy();
    const arena = await (await ethers.getContractFactory("EphirumArena")).deploy(await token.getAddress());
    await (await arena.createArena()).wait();
    const fund = async (index: number, confirm = true) => {
      const player = players[index];
      await (await token.connect(player).getFunction("faucet")()).wait();
      const now = (await ethers.provider.getBlock("latest"))!.timestamp;
      await (await token.connect(player).getFunction("setOperator")(await arena.getAddress(), now + 3600)).wait();
      await (await arena.connect(player).getFunction("requestJoin")(1)).wait();
      if (confirm) {
        const proof = await fhevm.publicDecrypt([await arena.getFundingHandle(1, index)]);
        await (await arena.confirmJoin(1, index, true, proof.decryptionProof)).wait();
      }
    };
    return { players, outsider, token, arena, fund };
  }

  it("requires six verified deposits, randomizes once, and restricts own spawn decryption", async function () {
    const { players, outsider, arena, fund } = await fixture();
    await expect(arena.startArena(1)).to.be.revertedWithCustomError(arena, "NotFunded");
    await expect(arena.getSpawnView(1)).to.be.revertedWithCustomError(arena, "InvalidPhase");
    for (let i = 0; i < 6; i++) await fund(i, i !== 5);
    await expect(arena.startArena(1)).to.be.revertedWithCustomError(arena, "NotFunded");
    const proof = await fhevm.publicDecrypt([await arena.getFundingHandle(1, 5)]);
    await (await arena.confirmJoin(1, 5, true, proof.decryptionProof)).wait();
    const receipt = await (await arena.connect(outsider).getFunction("startArena")(1)).wait();
    expect(receipt!.gasUsed).to.be.lessThan(16_000_000n);
    expect((await arena.getArena(1)).phase).to.equal(2n);
    const started = (await ethers.provider.getBlock(receipt!.blockNumber))!.timestamp;
    const timing = await arena.getMatchTiming(1);
    expect(timing.planningDeadline).to.equal(BigInt(started + 90));
    expect(timing.recoveryDeadline).to.equal(BigInt(started + 86400));
    const tiles = new Set<string>();
    for (let i = 0; i < 6; i++) {
      const handles = await arena.connect(players[i]).getFunction("getSpawnView")(1);
      const values: bigint[] = [];
      for (const handle of handles) values.push(await fhevm.userDecryptEuint(FhevmType.euint8, handle, await arena.getAddress(), players[i]));
      const [x, y, hp] = values;
      const column = i % 3;
      expect(x).to.be.gte(BigInt(column * 2));
      expect(x).to.be.lt(BigInt(column === 2 ? 8 : column * 2 + 2));
      expect(y).to.be.gte(BigInt(i < 3 ? 0 : 4));
      expect(y).to.be.lt(BigInt(i < 3 ? 4 : 8));
      expect(hp).to.equal(3n);
      tiles.add(`${x},${y}`);
      for (const intruder of [players[(i + 1) % 6], outsider]) {
        for (const handle of handles) {
          let denied = false;
          try { await fhevm.userDecryptEuint(FhevmType.euint8, handle, await arena.getAddress(), intruder); }
          catch { denied = true; }
          expect(denied, "other players and outsiders cannot decrypt spawn state").to.equal(true);
        }
      }
    }
    expect(tiles.size).to.equal(6);
    await expect(arena.connect(outsider).getFunction("getSpawnView")(1)).to.be.revertedWithCustomError(arena, "NotEntitled");
    await expect(arena.startArena(1)).to.be.revertedWithCustomError(arena, "InvalidPhase");
    await expect(arena.cancelExpiredLobby(1)).to.be.revertedWithCustomError(arena, "InvalidPhase");
    await expect(arena.claimRefund(1)).to.be.revertedWithCustomError(arena, "InvalidPhase");
  });

  it("recovers the entire inactive match at equality and refunds six seats independently", async function () {
    const { players, outsider, token, arena, fund } = await fixture();
    for (let i = 0; i < 6; i++) await fund(i);
    await (await arena.startArena(1)).wait();
    const timing = await arena.getMatchTiming(1);
    await expect(arena.recoverInactiveArena(1)).to.be.revertedWithCustomError(arena, "Deadline");
    expect((await arena.getMatchTiming(1)).recoveryDeadline).to.equal(timing.recoveryDeadline);
    await ethers.provider.send("evm_setNextBlockTimestamp", [Number(timing.recoveryDeadline)]);
    await (await arena.connect(outsider).getFunction("recoverInactiveArena")(1)).wait();
    expect((await arena.getArena(1)).phase).to.equal(1n);
    await expect(arena.recoverInactiveArena(1)).to.be.revertedWithCustomError(arena, "InvalidPhase");
    await expect(arena.startArena(1)).to.be.revertedWithCustomError(arena, "InvalidPhase");
    for (const player of players) {
      await (await arena.connect(player).getFunction("claimRefund")(1)).wait();
      expect(await fhevm.userDecryptEuint(FhevmType.euint64, await token.confidentialBalanceOf(player.address), await token.getAddress(), player)).to.equal(100_000_000n);
    }
  });

  it("rejects start at lobby expiry and permits whole-lobby long-stop recovery", async function () {
    const { arena, fund } = await fixture();
    for (let i = 0; i < 6; i++) await fund(i);
    const lobby = await arena.getArena(1);
    const recovery = (await arena.getMatchTiming(1)).recoveryDeadline;
    await ethers.provider.send("evm_setNextBlockTimestamp", [Number(lobby.deadline)]);
    await expect(arena.startArena(1)).to.be.revertedWithCustomError(arena, "Deadline");
    await ethers.provider.send("evm_setNextBlockTimestamp", [Number(recovery)]);
    await (await arena.recoverInactiveArena(1)).wait();
    expect((await arena.getArena(1)).phase).to.equal(1n);
  });
});
