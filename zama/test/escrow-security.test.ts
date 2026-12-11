import { expect } from "chai";
import { ethers, fhevm } from "hardhat";
import { FhevmType } from "@fhevm/hardhat-plugin";

describe("Lobby escrow adversarial cases (local mocks)", function () {
  async function fixture() {
    const [alice, bob, outsider] = await ethers.getSigners();
    const token = await (await ethers.getContractFactory("EphirumTestToken")).deploy();
    const arena = await (await ethers.getContractFactory("EphirumArena")).deploy(await token.getAddress());
    const address = await arena.getAddress();
    await (await arena.createArena()).wait();
    const approve = async (player: typeof alice) => {
      const now = (await ethers.provider.getBlock("latest"))!.timestamp;
      await (await token.connect(player).getFunction("setOperator")(address, now + 3600)).wait();
    };
    const balance = async (player: typeof alice) => fhevm.userDecryptEuint(FhevmType.euint64,
      await token.confidentialBalanceOf(player.address), await token.getAddress(), player);
    const expire = async (id: number) => {
      await ethers.provider.send("evm_setNextBlockTimestamp", [Number((await arena.getArena(id)).deadline)]);
      await (await arena.connect(outsider).getFunction("cancelExpiredLobby")(id)).wait();
    };
    return { alice, bob, outsider, token, arena, approve, balance, expire };
  }

  it("rejects forged cleartexts, empty proofs and proofs from a different seat/arena", async function () {
    const { alice, bob, token, arena, approve } = await fixture();
    await (await arena.createArena()).wait();
    for (const player of [alice, bob]) {
      await (await token.connect(player).getFunction("faucet")()).wait();
      await approve(player);
      await (await arena.connect(player).getFunction("requestJoin")(1)).wait();
    }
    await (await arena.requestJoin(2)).wait();
    const proof = await fhevm.publicDecrypt([await arena.getFundingHandle(1, 0)]);
    await expect(arena.confirmJoin(1, 0, false, proof.decryptionProof)).to.be.reverted;
    await expect(arena.confirmJoin(1, 0, true, "0x")).to.be.reverted;
    await expect(arena.confirmJoin(1, 1, true, proof.decryptionProof)).to.be.reverted;
    await expect(arena.confirmJoin(2, 0, true, proof.decryptionProof)).to.be.reverted;
    await (await arena.confirmJoin(1, 0, true, proof.decryptionProof)).wait();
    await expect(arena.confirmJoin(1, 0, true, proof.decryptionProof)).to.be.revertedWithCustomError(arena, "AlreadyConfirmed");
  });

  it("never funds an insufficient receipt and preserves other arenas' money", async function () {
    const { alice, bob, token, arena, approve, balance, expire } = await fixture();
    await (await token.faucet()).wait();
    await approve(alice);
    await approve(bob);
    await (await arena.requestJoin(1)).wait();
    await (await arena.connect(bob).getFunction("requestJoin")(1)).wait();
    const failed = await fhevm.publicDecrypt([await arena.getFundingHandle(1, 1)]);
    await expect(arena.confirmJoin(1, 1, true, failed.decryptionProof)).to.be.reverted;
    await (await arena.confirmJoin(1, 1, false, failed.decryptionProof)).wait();
    await expect(arena.confirmJoin(1, 1, false, failed.decryptionProof)).to.be.revertedWithCustomError(arena, "AlreadyConfirmed");
    expect((await arena.getArena(1)).funded).to.deep.equal([false, false, false, false, false, false]);
    expect((await arena.getArena(1)).confirmed).to.deep.equal([false, true, false, false, false, false]);
    await (await arena.createArena()).wait();
    await (await arena.requestJoin(2)).wait();
    // Alice's unconfirmed but full receipt is still refundable. Bob's receipt is zero.
    await expire(1);
    await (await arena.connect(bob).getFunction("claimRefund")(1)).wait();
    expect(await balance(bob)).to.equal(0n);
    await (await arena.claimRefund(1)).wait();
    expect(await balance(alice)).to.equal(90_000_000n);
    await expire(2);
    await (await arena.claimRefund(2)).wait();
    expect(await balance(alice)).to.equal(100_000_000n);
  });

  it("rolls back a seat when token authorization fails and enforces expiry equality", async function () {
    const { alice, token, arena, approve } = await fixture();
    await (await token.faucet()).wait();
    await expect(arena.requestJoin(1)).to.be.revertedWithCustomError(token, "ERC7984UnauthorizedSpender");
    expect((await arena.getArena(1)).seats).to.equal(0n);
    await approve(alice);
    await (await arena.requestJoin(1)).wait();
    const proof = await fhevm.publicDecrypt([await arena.getFundingHandle(1, 0)]);
    const deadline = Number((await arena.getArena(1)).deadline);
    await expect(arena.cancelExpiredLobby(1)).to.be.revertedWithCustomError(arena, "Deadline");
    await ethers.provider.send("evm_setNextBlockTimestamp", [deadline]);
    await expect(arena.confirmJoin(1, 0, true, proof.decryptionProof)).to.be.revertedWithCustomError(arena, "Deadline");
    await expect(arena.requestJoin(1)).to.be.revertedWithCustomError(arena, "Deadline");
    await (await arena.cancelExpiredLobby(1)).wait();
    await expect(arena.confirmJoin(1, 0, true, proof.decryptionProof)).to.be.revertedWithCustomError(arena, "InvalidPhase");
    await expect(arena.cancelExpiredLobby(1)).to.be.revertedWithCustomError(arena, "InvalidPhase");
  });

  it("rejects nonexistent arenas and token addresses without deployed code", async function () {
    const { outsider, arena } = await fixture();
    await expect(arena.getArena(0)).to.be.revertedWithCustomError(arena, "InvalidArena");
    await expect(arena.requestJoin(99)).to.be.revertedWithCustomError(arena, "InvalidArena");
    await expect(arena.getFundingHandle(1, 0)).to.be.revertedWithCustomError(arena, "InvalidSeat");
    const factory = await ethers.getContractFactory("EphirumArena");
    await expect(factory.deploy(ethers.ZeroAddress)).to.be.revertedWithCustomError(arena, "InvalidToken");
    await expect(factory.deploy(outsider.address)).to.be.revertedWithCustomError(arena, "InvalidToken");
  });
});
