import { expect } from "chai";
import { ethers, fhevm } from "hardhat";
import { FhevmType } from "@fhevm/hardhat-plugin";

const transferFrom = "confidentialTransferFrom(address,address,bytes32,bytes)";

function corruptHexByte(hex: string): string {
  const lastNibble = hex.slice(-1).toLowerCase();
  const replacement = lastNibble === "0" ? "1" : "0";
  return `${hex.slice(0, -1)}${replacement}`;
}

describe("Lobby escrow operator & authorization cases (local mocks)", function () {
  async function fixture() {
    const [alice, bob, stranger] = await ethers.getSigners();
    const token = await (await ethers.getContractFactory("EphirumTestToken")).deploy();
    const arena = await (await ethers.getContractFactory("EphirumArena")).deploy(await token.getAddress());
    const tokenAddress = await token.getAddress();
    const arenaAddress = await arena.getAddress();
    await (await arena.createArena()).wait();

    const approve = async (player: typeof alice, durationSeconds = 3600) => {
      const now = (await ethers.provider.getBlock("latest"))!.timestamp;
      const until = now + durationSeconds;
      await (await token.connect(player).getFunction("setOperator")(arenaAddress, until)).wait();
      return until;
    };

    const revoke = async (player: typeof alice) => {
      await (await token.connect(player).getFunction("setOperator")(arenaAddress, 0)).wait();
    };

    const balance = async (player: typeof alice) =>
      fhevm.userDecryptEuint(
        FhevmType.euint64,
        await token.confidentialBalanceOf(player.address),
        tokenAddress,
        player,
      );

    const expire = async (id: number) => {
      await ethers.provider.send("evm_setNextBlockTimestamp", [Number((await arena.getArena(id)).deadline)]);
      await (await arena.connect(stranger).getFunction("cancelExpiredLobby")(id)).wait();
    };

    return { alice, bob, stranger, token, arena, tokenAddress, arenaAddress, approve, revoke, balance, expire };
  }

  it("rolls back join state when arena operator approval is expired or revoked", async function () {
    const { alice, bob, token, arena, arenaAddress, approve, revoke, balance } = await fixture();
    await (await token.connect(alice).getFunction("faucet")()).wait();
    await (await token.connect(bob).getFunction("faucet")()).wait();

    // Expired operator approval (still before arena lobby deadline)
    const expiry = await approve(alice, 30);
    expect(await token.isOperator(alice.address, arenaAddress)).to.equal(true);
    await ethers.provider.send("evm_setNextBlockTimestamp", [expiry + 1]);
    await ethers.provider.send("evm_mine", []);
    expect(await token.isOperator(alice.address, arenaAddress)).to.equal(false);

    await expect(arena.connect(alice).getFunction("requestJoin")(1))
      .to.be.revertedWithCustomError(token, "ERC7984UnauthorizedSpender")
      .withArgs(alice.address, arenaAddress);

    let state = await arena.getArena(1);
    expect(state.seats).to.equal(0n);
    expect(state.players).to.deep.equal([
      ethers.ZeroAddress,
      ethers.ZeroAddress,
      ethers.ZeroAddress,
      ethers.ZeroAddress,
      ethers.ZeroAddress,
      ethers.ZeroAddress,
    ]);
    expect(state.funded).to.deep.equal([false, false, false, false, false, false]);
    expect(state.refunded).to.deep.equal([false, false, false, false, false, false]);
    await expect(arena.getFundingHandle(1, 0)).to.be.revertedWithCustomError(arena, "InvalidSeat");
    expect(await balance(alice)).to.equal(100_000_000n);

    // Revoked operator approval
    await approve(bob, 3600);
    expect(await token.isOperator(bob.address, arenaAddress)).to.equal(true);
    await revoke(bob);
    expect(await token.isOperator(bob.address, arenaAddress)).to.equal(false);

    await expect(arena.connect(bob).getFunction("requestJoin")(1))
      .to.be.revertedWithCustomError(token, "ERC7984UnauthorizedSpender")
      .withArgs(bob.address, arenaAddress);

    state = await arena.getArena(1);
    expect(state.seats).to.equal(0n);
    expect(state.players[0]).to.equal(ethers.ZeroAddress);
    await expect(arena.getFundingHandle(1, 0)).to.be.revertedWithCustomError(arena, "InvalidSeat");
    expect(await balance(bob)).to.equal(100_000_000n);

    // Re-approving allows both players to join cleanly without polluted seat state
    await approve(alice, 3600);
    await approve(bob, 3600);
    await (await arena.connect(alice).getFunction("requestJoin")(1)).wait();
    await (await arena.connect(bob).getFunction("requestJoin")(1)).wait();

    state = await arena.getArena(1);
    expect(state.seats).to.equal(2n);
    expect(state.players[0]).to.equal(alice.address);
    expect(state.players[1]).to.equal(bob.address);
    expect(await balance(alice)).to.equal(90_000_000n);
    expect(await balance(bob)).to.equal(90_000_000n);
  });

  it("still allows refund claims after the player revokes arena operator approval", async function () {
    const { alice, bob, token, arena, arenaAddress, approve, revoke, balance, expire } = await fixture();
    await (await token.connect(alice).getFunction("faucet")()).wait();
    await (await token.connect(bob).getFunction("faucet")()).wait();
    await approve(alice);
    await approve(bob);

    await (await arena.connect(alice).getFunction("requestJoin")(1)).wait();
    const aliceProof = await fhevm.publicDecrypt([await arena.getFundingHandle(1, 0)]);
    await (await arena.confirmJoin(1, 0, true, aliceProof.decryptionProof)).wait();
    await (await arena.connect(bob).getFunction("requestJoin")(1)).wait();

    expect(await balance(alice)).to.equal(90_000_000n);
    expect(await balance(bob)).to.equal(90_000_000n);

    // Revoke arena operator approval for both confirmed (alice) and unconfirmed (bob) seats
    await revoke(alice);
    await revoke(bob);
    expect(await token.isOperator(alice.address, arenaAddress)).to.equal(false);
    expect(await token.isOperator(bob.address, arenaAddress)).to.equal(false);

    // Revocation blocks joining a new arena
    await (await arena.createArena()).wait();
    await expect(arena.connect(alice).getFunction("requestJoin")(2))
      .to.be.revertedWithCustomError(token, "ERC7984UnauthorizedSpender")
      .withArgs(alice.address, arenaAddress);

    // Refunds on cancelled arena 1 still succeed because escrow sends via confidentialTransfer
    await expire(1);
    await expect(arena.connect(alice).getFunction("claimRefund")(1))
      .to.emit(arena, "RefundClaimed")
      .withArgs(1n, 0n);
    await expect(arena.connect(bob).getFunction("claimRefund")(1))
      .to.emit(arena, "RefundClaimed")
      .withArgs(1n, 1n);

    expect(await balance(alice)).to.equal(100_000_000n);
    expect(await balance(bob)).to.equal(100_000_000n);
    expect((await arena.getArena(1)).refunded).to.deep.equal([true, true, false, false, false, false]);
    await expect(arena.connect(alice).getFunction("claimRefund")(1)).to.be.revertedWithCustomError(arena, "NotEntitled");
    await expect(arena.connect(bob).getFunction("claimRefund")(1)).to.be.revertedWithCustomError(arena, "NotEntitled");
  });

  it("prevents a stranger from causing another wallet to be debited", async function () {
    const { alice, stranger, token, arena, tokenAddress, arenaAddress, approve, balance, expire } = await fixture();
    await (await token.connect(alice).getFunction("faucet")()).wait();
    await approve(alice);
    expect(await token.isOperator(alice.address, arenaAddress)).to.equal(true);

    // Unapproved stranger calling requestJoin cannot debit Alice
    await expect(arena.connect(stranger).getFunction("requestJoin")(1))
      .to.be.revertedWithCustomError(token, "ERC7984UnauthorizedSpender")
      .withArgs(stranger.address, arenaAddress);
    expect(await balance(alice)).to.equal(100_000_000n);
    expect((await arena.getArena(1)).seats).to.equal(0n);

    // Stranger cannot leverage Alice's operator approval for the arena to transfer Alice's tokens directly
    const input = await fhevm.createEncryptedInput(tokenAddress, stranger.address).add64(10_000_000n).encrypt();
    await expect(
      token.connect(stranger).getFunction(transferFrom)(
        alice.address,
        stranger.address,
        input.handles[0],
        input.inputProof,
      ),
    )
      .to.be.revertedWithCustomError(token, "ERC7984UnauthorizedSpender")
      .withArgs(alice.address, stranger.address);
    expect(await balance(alice)).to.equal(100_000_000n);

    // Even when stranger approves the arena for itself, requestJoin only debits msg.sender (stranger)
    await approve(stranger);
    await (await arena.connect(stranger).getFunction("requestJoin")(1)).wait();
    const stateAfterStranger = await arena.getArena(1);
    expect(stateAfterStranger.seats).to.equal(1n);
    expect(stateAfterStranger.players[0]).to.equal(stranger.address);
    expect(await balance(alice)).to.equal(100_000_000n);

    const strangerHandle = await arena.getFundingHandle(1, 0);
    const strangerProof = await fhevm.publicDecrypt([strangerHandle]);
    expect(strangerProof.clearValues[strangerHandle]).to.equal(false);

    // After Alice joins on her own, stranger cannot debit or redirect Alice's refund
    await (await arena.connect(alice).getFunction("requestJoin")(1)).wait();
    expect(await balance(alice)).to.equal(90_000_000n);
    const aliceProof = await fhevm.publicDecrypt([await arena.getFundingHandle(1, 1)]);
    await (await arena.connect(stranger).getFunction("confirmJoin")(1, 1, true, aliceProof.decryptionProof)).wait();
    expect(await balance(alice)).to.equal(90_000_000n);

    await expire(1);
    await (await arena.connect(stranger).getFunction("claimRefund")(1)).wait();
    expect(await balance(stranger)).to.equal(0n);
    expect(await balance(alice)).to.equal(90_000_000n);
    await expect(arena.connect(stranger).getFunction("claimRefund")(1)).to.be.revertedWithCustomError(
      arena,
      "NotEntitled",
    );

    await (await arena.connect(alice).getFunction("claimRefund")(1)).wait();
    expect(await balance(alice)).to.equal(100_000_000n);
  });

  it("rejects joining a cancelled arena without debiting the caller", async function () {
    const { alice, bob, token, arena, approve, balance, expire } = await fixture();
    await (await token.connect(alice).getFunction("faucet")()).wait();
    await (await token.connect(bob).getFunction("faucet")()).wait();
    await approve(alice);
    await approve(bob);

    await (await arena.connect(alice).getFunction("requestJoin")(1)).wait();
    await expire(1);

    const cancelled = await arena.getArena(1);
    expect(cancelled.phase).to.equal(1n); // Phase.Cancelled

    await expect(arena.connect(bob).getFunction("requestJoin")(1)).to.be.revertedWithCustomError(
      arena,
      "InvalidPhase",
    );
    await expect(arena.connect(alice).getFunction("requestJoin")(1)).to.be.revertedWithCustomError(
      arena,
      "InvalidPhase",
    );

    const afterAttempt = await arena.getArena(1);
    expect(afterAttempt.seats).to.equal(1n);
    expect(afterAttempt.players[0]).to.equal(alice.address);
    expect(afterAttempt.players[1]).to.equal(ethers.ZeroAddress);
    expect(await balance(bob)).to.equal(100_000_000n);
    expect(await balance(alice)).to.equal(90_000_000n);
  });

  it("rejects confirmation with invalid seat indices or invalid seat proofs", async function () {
    const { alice, bob, token, arena, approve } = await fixture();
    await (await token.connect(alice).getFunction("faucet")()).wait();
    await (await token.connect(bob).getFunction("faucet")()).wait();
    await approve(alice);
    await approve(bob);

    // No seats joined yet
    await expect(arena.confirmJoin(1, 0, true, "0x")).to.be.revertedWithCustomError(arena, "InvalidSeat");

    await (await arena.connect(alice).getFunction("requestJoin")(1)).wait();
    const aliceHandle = await arena.getFundingHandle(1, 0);
    const aliceProof = await fhevm.publicDecrypt([aliceHandle]);

    // Unoccupied and out-of-range seat indices are rejected even with a real decryption proof
    await expect(arena.confirmJoin(1, 1, true, aliceProof.decryptionProof)).to.be.revertedWithCustomError(
      arena,
      "InvalidSeat",
    );
    await expect(arena.confirmJoin(1, 6, true, aliceProof.decryptionProof)).to.be.revertedWithCustomError(
      arena,
      "InvalidSeat",
    );
    await expect(arena.confirmJoin(0, 0, true, aliceProof.decryptionProof)).to.be.revertedWithCustomError(
      arena,
      "InvalidArena",
    );
    await expect(arena.confirmJoin(99, 0, true, aliceProof.decryptionProof)).to.be.revertedWithCustomError(
      arena,
      "InvalidArena",
    );

    // Corrupted and arbitrary malformed proof bytes for an occupied seat are rejected
    const tamperedProof = corruptHexByte(aliceProof.decryptionProof);
    await expect(arena.confirmJoin(1, 0, true, tamperedProof)).to.be.reverted;
    await expect(arena.confirmJoin(1, 0, true, "0xdeadbeef")).to.be.reverted;

    // Cross-seat and multi-handle proofs are rejected for seat 0
    await (await arena.connect(bob).getFunction("requestJoin")(1)).wait();
    const bobHandle = await arena.getFundingHandle(1, 1);
    const bobProof = await fhevm.publicDecrypt([bobHandle]);
    const multiHandleProof = await fhevm.publicDecrypt([aliceHandle, bobHandle]);

    await expect(arena.confirmJoin(1, 0, true, bobProof.decryptionProof)).to.be.reverted;
    await expect(arena.confirmJoin(1, 0, true, multiHandleProof.decryptionProof)).to.be.reverted;

    // Seat 0 remained unconfirmed after all rejected attempts and still accepts its genuine proof
    expect((await arena.getArena(1)).funded).to.deep.equal([false, false, false, false, false, false]);
    await expect(arena.confirmJoin(1, 0, true, aliceProof.decryptionProof))
      .to.emit(arena, "JoinConfirmed")
      .withArgs(1n, 0n, true);
    expect((await arena.getArena(1)).funded).to.deep.equal([true, false, false, false, false, false]);
  });
});
