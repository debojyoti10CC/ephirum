import { expect } from "chai";
import { ethers, fhevm } from "hardhat";
import { FhevmType } from "@fhevm/hardhat-plugin";

describe("Six-player lobby escrow (local mocks)", function () {
  it("funds six unique seats, rejects a seventh, and refunds each actual receipt once", async function () {
    const signers = await ethers.getSigners();
    const players = signers.slice(0, 6);
    const outsider = signers[7];
    const token = await (await ethers.getContractFactory("EphirumTestToken")).deploy();
    const arena = await (await ethers.getContractFactory("EphirumArena")).deploy(await token.getAddress());
    const address = await arena.getAddress();
    await (await arena.createArena()).wait();
    expect(await arena.PLAYER_COUNT()).to.equal(6n);
    for (let i = 0; i < 6; i++) {
      const player = players[i];
      await (await token.connect(player).getFunction("faucet")()).wait();
      const now = (await ethers.provider.getBlock("latest"))!.timestamp;
      await (await token.connect(player).getFunction("setOperator")(address, now + 3600)).wait();
      await (await arena.connect(player).getFunction("requestJoin")(1)).wait();
      const handle = await arena.getFundingHandle(1, i);
      const proof = await fhevm.publicDecrypt([handle]);
      await (await arena.connect(outsider).getFunction("confirmJoin")(1, i, true, proof.decryptionProof)).wait();
    }
    expect((await arena.getArena(1)).funded).to.deep.equal([true, true, true, true, true, true]);
    await expect(arena.connect(players[0]).getFunction("requestJoin")(1)).to.be.revertedWithCustomError(arena, "AlreadyJoined");
    await expect(arena.connect(outsider).getFunction("requestJoin")(1)).to.be.revertedWithCustomError(arena, "InvalidSeat");
    await expect(arena.claimRefund(1)).to.be.revertedWithCustomError(arena, "InvalidPhase");
    const lobby = await arena.getArena(1);
    await ethers.provider.send("evm_setNextBlockTimestamp", [Number(lobby.deadline)]);
    await (await arena.connect(outsider).getFunction("cancelExpiredLobby")(1)).wait();
    for (const player of players) {
      await (await arena.connect(player).getFunction("claimRefund")(1)).wait();
      const handle = await token.confidentialBalanceOf(player.address);
      expect(await fhevm.userDecryptEuint(FhevmType.euint64, handle, await token.getAddress(), player)).to.equal(100_000_000n);
      await expect(arena.connect(player).getFunction("claimRefund")(1)).to.be.revertedWithCustomError(arena, "NotEntitled");
    }
    await expect(arena.connect(outsider).getFunction("claimRefund")(1)).to.be.revertedWithCustomError(arena, "NotEntitled");
  });
});
