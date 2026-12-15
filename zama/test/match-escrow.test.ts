import { expect } from "chai";
import { ethers, fhevm } from "hardhat";
import { FhevmType } from "@fhevm/hardhat-plugin";

function corruptHexByte(hex: string): string {
  const lastNibble = hex.slice(-1).toLowerCase();
  const replacement = lastNibble === "0" ? "1" : "0";
  return `${hex.slice(0, -1)}${replacement}`;
}

describe("EphirumMatchEscrow (local mocks)", function () {
  async function fixture() {
    const signers = await ethers.getSigners();
    // Keep mock ACL grants away from the original suites' reused Alice/Bob signers.
    const [authority, sponsor, outsider, p1, p2, p3, p4, p5, p6, unfunded] = signers.slice(10, 20);
    const players = [p1, p2, p3, p4, p5, p6];

    const token = await (await ethers.getContractFactory("EphirumTestToken")).deploy();
    const tokenAddress = await token.getAddress();
    const escrow = await (await ethers.getContractFactory("EphirumMatchEscrow")).deploy(
      tokenAddress,
      authority.address,
    );
    const escrowAddress = await escrow.getAddress();

    const approve = async (account: typeof authority, durationSeconds = 7200) => {
      const now = (await ethers.provider.getBlock("latest"))!.timestamp;
      await (await token.connect(account).getFunction("setOperator")(escrowAddress, now + durationSeconds)).wait();
    };

    const revoke = async (account: typeof authority) => {
      await (await token.connect(account).getFunction("setOperator")(escrowAddress, 0)).wait();
    };

    const faucet = async (account: typeof authority, times = 1) => {
      for (let i = 0; i < times; i++) {
        await (await token.connect(account).getFunction("faucet")()).wait();
      }
    };

    const balance = async (account: typeof authority) =>
      fhevm.userDecryptEuint(
        FhevmType.euint64,
        await token.confidentialBalanceOf(account.address),
        tokenAddress,
        account,
      );

    const topUp = async (chunks = 1, funder = sponsor) => {
      await faucet(funder, chunks);
      await approve(funder);
      const ids: bigint[] = [];
      for (let i = 0; i < chunks; i++) {
        const nextId = (await escrow.topUpCount()) + 1n;
        await (await escrow.connect(funder).getFunction("requestTopUp")()).wait();
        const handle = await escrow.getTopUpHandle(nextId);
        const proof = await fhevm.publicDecrypt([handle]);
        await (await escrow.confirmTopUp(nextId, true, proof.decryptionProof)).wait();
        ids.push(nextId);
      }
      return ids;
    };

    const enterAndConfirm = async (player: typeof authority) => {
      const nextId = (await escrow.entryCount()) + 1n;
      await (await escrow.connect(player).getFunction("requestEntry")()).wait();
      const handle = await escrow.getFundingHandle(nextId);
      const proof = await fhevm.publicDecrypt([handle]);
      await (await escrow.confirmEntry(nextId, true, proof.decryptionProof)).wait();
      return nextId;
    };

    return {
      authority,
      sponsor,
      outsider,
      players,
      unfunded,
      token,
      tokenAddress,
      escrow,
      escrowAddress,
      approve,
      revoke,
      faucet,
      balance,
      topUp,
      enterAndConfirm,
    };
  }

  it("distinguishes paid settlement, zero rewards and refunds in on-chain metadata", async function () {
    const { authority, players, escrow, faucet, approve, topUp, enterAndConfirm } = await fixture();
    await topUp(2);
    for (const player of players.slice(0, 3)) { await faucet(player); await approve(player); }
    const first = await enterAndConfirm(players[0]);
    expect(await escrow.getSettlement(first)).to.deep.equal([0n, 0n, 0n]);
    await escrow.connect(authority).getFunction("startEntry")(first);
    await escrow.connect(authority).getFunction("settle")(first, 2, 3);
    expect(await escrow.getSettlement(first)).to.deep.equal([2n, 3n, 13_500_000n]);
    const zero = await enterAndConfirm(players[1]);
    await escrow.connect(authority).getFunction("startEntry")(zero); await escrow.connect(authority).getFunction("settle")(zero, 6, 6);
    expect(await escrow.getSettlement(zero)).to.deep.equal([6n, 6n, 0n]);
    const cancelled = await enterAndConfirm(players[2]);
    await escrow.connect(authority).getFunction("cancelEntry")(cancelled);
    expect(await escrow.getSettlement(cancelled)).to.deep.equal([0n, 0n, 0n]);
  });

  it("validates constructor parameters, freezes immutables, and rejects invalid IDs", async function () {
    const { authority, outsider, tokenAddress, escrow } = await fixture();
    expect(await escrow.token()).to.equal(tokenAddress);
    expect(await escrow.authority()).to.equal(authority.address);
    expect(await escrow.ENTRY_AMOUNT()).to.equal(10_000_000n);
    expect(await escrow.MAX_PAYOUT()).to.equal(30_000_000n);
    expect(await escrow.TOPUP_AMOUNT()).to.equal(100_000_000n);
    expect(await escrow.availableReserve()).to.equal(0n);

    const factory = await ethers.getContractFactory("EphirumMatchEscrow");
    await expect(factory.deploy(ethers.ZeroAddress, authority.address)).to.be.revertedWithCustomError(
      escrow,
      "InvalidToken",
    );
    await expect(factory.deploy(outsider.address, authority.address)).to.be.revertedWithCustomError(
      escrow,
      "InvalidToken",
    );
    await expect(factory.deploy(tokenAddress, ethers.ZeroAddress)).to.be.revertedWithCustomError(
      escrow,
      "InvalidAuthority",
    );

    await expect(escrow.getEntry(0)).to.be.revertedWithCustomError(escrow, "InvalidEntry");
    await expect(escrow.getEntry(1)).to.be.revertedWithCustomError(escrow, "InvalidEntry");
    await expect(escrow.getFundingHandle(0)).to.be.revertedWithCustomError(escrow, "InvalidEntry");
    await expect(escrow.getTopUpHandle(0)).to.be.revertedWithCustomError(escrow, "InvalidTopUp");
    await expect(escrow.getTopUpHandle(1)).to.be.revertedWithCustomError(escrow, "InvalidTopUp");
  });

  it("tracks only proven 100-token top-ups and safely refunds failed top-ups once", async function () {
    const { sponsor, unfunded, outsider, token, escrow, approve, faucet, balance } = await fixture();

    // Missing operator approval reverts cleanly
    await faucet(sponsor, 1);
    await expect(escrow.connect(sponsor).getFunction("requestTopUp")()).to.be.revertedWithCustomError(
      token,
      "ERC7984UnauthorizedSpender",
    );
    expect(await escrow.topUpCount()).to.equal(0n);
    expect(await escrow.availableReserve()).to.equal(0n);

    // Valid 100-token top-up
    await approve(sponsor);
    await expect(escrow.connect(sponsor).getFunction("requestTopUp")())
      .to.emit(escrow, "TopUpRequested")
      .withArgs(1n, sponsor.address);
    expect(await escrow.availableReserve()).to.equal(0n);

    // Failed top-up (unfunded wallet has 0 tokens)
    await approve(unfunded);
    await (await escrow.connect(unfunded).getFunction("requestTopUp")()).wait();

    const goodHandle = await escrow.getTopUpHandle(1);
    const badHandle = await escrow.getTopUpHandle(2);
    const goodProof = await fhevm.publicDecrypt([goodHandle]);
    const badProof = await fhevm.publicDecrypt([badHandle]);

    // Forged / tampered / cross-ID proofs rejected
    await expect(escrow.confirmTopUp(1, false, goodProof.decryptionProof)).to.be.reverted;
    await expect(escrow.confirmTopUp(1, true, "0x")).to.be.reverted;
    await expect(escrow.confirmTopUp(1, true, corruptHexByte(goodProof.decryptionProof))).to.be.reverted;
    await expect(escrow.confirmTopUp(2, true, goodProof.decryptionProof)).to.be.reverted;
    await expect(escrow.confirmTopUp(2, true, badProof.decryptionProof)).to.be.reverted;

    // Cannot refund before confirmed failed
    await expect(escrow.refundFailedTopUp(1)).to.be.revertedWithCustomError(escrow, "TopUpNotFailed");
    await expect(escrow.refundFailedTopUp(2)).to.be.revertedWithCustomError(escrow, "TopUpNotFailed");

    // Confirm valid top-up adds exactly 100 tokens
    await expect(escrow.confirmTopUp(1, true, goodProof.decryptionProof))
      .to.emit(escrow, "TopUpConfirmed")
      .withArgs(1n, sponsor.address, true);
    expect(await escrow.availableReserve()).to.equal(100_000_000n);
    expect(await balance(sponsor)).to.equal(0n);

    // Replay and failed-refund on succeeded top-up rejected
    await expect(escrow.confirmTopUp(1, true, goodProof.decryptionProof)).to.be.revertedWithCustomError(
      escrow,
      "AlreadyConfirmed",
    );
    await expect(escrow.refundFailedTopUp(1)).to.be.revertedWithCustomError(escrow, "TopUpNotFailed");

    // Confirm failed top-up adds 0 to reserve and allows single refund to original sponsor
    await expect(escrow.confirmTopUp(2, false, badProof.decryptionProof))
      .to.emit(escrow, "TopUpConfirmed")
      .withArgs(2n, unfunded.address, false);
    expect(await escrow.availableReserve()).to.equal(100_000_000n);

    await expect(escrow.connect(outsider).getFunction("refundFailedTopUp")(2))
      .to.emit(escrow, "FailedTopUpRefunded")
      .withArgs(2n, unfunded.address);
    expect(await balance(unfunded)).to.equal(0n);
    expect(await escrow.availableReserve()).to.equal(100_000_000n);

    await expect(escrow.refundFailedTopUp(2)).to.be.revertedWithCustomError(escrow, "AlreadyRefunded");

    // Sponsor with insufficient balance (<100 tokens, e.g. 90 tokens after entering) cannot fake top-up
    await faucet(sponsor, 1); // 100M
    await (await escrow.connect(sponsor).getFunction("requestEntry")()).wait(); // pulls 10M, sponsor now has 90M
    const partialTopUpId = (await escrow.topUpCount()) + 1n;
    await (await escrow.connect(sponsor).getFunction("requestTopUp")()).wait(); // requests 100M, receives 0
    const partialProof = await fhevm.publicDecrypt([await escrow.getTopUpHandle(partialTopUpId)]);
    await expect(escrow.confirmTopUp(partialTopUpId, true, partialProof.decryptionProof)).to.be.reverted;
    await (await escrow.confirmTopUp(partialTopUpId, false, partialProof.decryptionProof)).wait();
    expect(await escrow.availableReserve()).to.equal(70_000_000n); // 100M - 30M reserved for sponsor's entry
    await (await escrow.refundFailedTopUp(partialTopUpId)).wait();
    expect(await balance(sponsor)).to.equal(90_000_000n);
  });

  it("enforces reserve exhaustion, one active ticket per wallet, and operator auth", async function () {
    const { players, token, escrow, approve, faucet, balance, topUp } = await fixture();
    const [p1, p2, p3, p4] = players;
    for (const player of [p1, p2, p3, p4]) {
      await faucet(player, 1);
      await approve(player);
    }

    // Rejected when reserve is 0
    await expect(escrow.connect(p1).getFunction("requestEntry")()).to.be.revertedWithCustomError(
      escrow,
      "InsufficientReserve",
    );
    expect(await escrow.activeEntry(p1.address)).to.equal(0n);

    // 100-token reserve supports 3 x 30M = 90M reserved (10M left); 4th entry rejected
    await topUp(1);
    expect(await escrow.availableReserve()).to.equal(100_000_000n);

    await expect(escrow.connect(p1).getFunction("requestEntry")())
      .to.emit(escrow, "EntryRequested")
      .withArgs(1n, p1.address);
    expect(await escrow.activeEntry(p1.address)).to.equal(1n);
    expect(await escrow.availableReserve()).to.equal(70_000_000n);

    // Same wallet cannot hold two unsettled tickets
    await expect(escrow.connect(p1).getFunction("requestEntry")()).to.be.revertedWithCustomError(
      escrow,
      "ActiveEntryExists",
    );

    await (await escrow.connect(p2).getFunction("requestEntry")()).wait();
    await (await escrow.connect(p3).getFunction("requestEntry")()).wait();
    expect(await escrow.availableReserve()).to.equal(10_000_000n);

    // 4th player rejected cleanly without pulling tokens or mutating state
    await expect(escrow.connect(p4).getFunction("requestEntry")()).to.be.revertedWithCustomError(
      escrow,
      "InsufficientReserve",
    );
    expect(await escrow.activeEntry(p4.address)).to.equal(0n);
    expect(await balance(p4)).to.equal(100_000_000n);

    // Missing operator approval rolls back reserve and activeEntry
    await topUp(1);
    const p5 = players[4];
    await faucet(p5, 1);
    const reserveBefore = await escrow.availableReserve();
    await expect(escrow.connect(p5).getFunction("requestEntry")()).to.be.revertedWithCustomError(
      token,
      "ERC7984UnauthorizedSpender",
    );
    expect(await escrow.availableReserve()).to.equal(reserveBefore);
    expect(await escrow.activeEntry(p5.address)).to.equal(0n);
  });

  it("rejects forged/wrong proofs and handles failed-funding immediate refund and reserve release", async function () {
    const { authority, outsider, players, unfunded, escrow, approve, faucet, balance, topUp } = await fixture();
    const [p1] = players;
    await topUp(1); // 100M reserve

    await faucet(p1, 1);
    await approve(p1);
    await approve(unfunded);

    await (await escrow.connect(p1).getFunction("requestEntry")()).wait(); // id 1
    await (await escrow.connect(unfunded).getFunction("requestEntry")()).wait(); // id 2
    expect(await escrow.availableReserve()).to.equal(40_000_000n);

    const goodHandle = await escrow.getFundingHandle(1);
    const badHandle = await escrow.getFundingHandle(2);
    const topUpHandle = await escrow.getTopUpHandle(1);
    const goodProof = await fhevm.publicDecrypt([goodHandle]);
    const badProof = await fhevm.publicDecrypt([badHandle]);
    const topUpProof = await fhevm.publicDecrypt([topUpHandle]);

    // Cannot start unconfirmed entry
    await expect(escrow.connect(authority).getFunction("startEntry")(1)).to.be.revertedWithCustomError(
      escrow,
      "EntryNotFunded",
    );

    // Wrong cleartext, empty, tampered, cross-entry, and top-up proofs rejected
    await expect(escrow.confirmEntry(1, false, goodProof.decryptionProof)).to.be.reverted;
    await expect(escrow.confirmEntry(1, true, "0x")).to.be.reverted;
    await expect(escrow.confirmEntry(1, true, corruptHexByte(goodProof.decryptionProof))).to.be.reverted;
    await expect(escrow.confirmEntry(2, true, goodProof.decryptionProof)).to.be.reverted;
    await expect(escrow.confirmEntry(1, true, topUpProof.decryptionProof)).to.be.reverted;
    await expect(escrow.confirmEntry(2, true, badProof.decryptionProof)).to.be.reverted;

    // Confirm valid entry 1
    await (await escrow.confirmEntry(1, true, goodProof.decryptionProof)).wait();
    await expect(escrow.confirmEntry(1, true, goodProof.decryptionProof)).to.be.revertedWithCustomError(
      escrow,
      "AlreadyConfirmed",
    );
    await expect(escrow.refundFailedEntry(1)).to.be.revertedWithCustomError(escrow, "EntryNotFailed");

    // Confirm failed entry 2
    await (await escrow.confirmEntry(2, false, badProof.decryptionProof)).wait();
    const failedInfo = await escrow.getEntry(2);
    expect(failedInfo.player).to.equal(unfunded.address);
    expect(failedInfo.confirmed).to.equal(true);
    expect(failedInfo.funded).to.equal(false);
    expect(failedInfo.started).to.equal(false);
    expect(failedInfo.settled).to.equal(false);

    // Authority can NEVER start a failed funding entry
    await expect(escrow.connect(authority).getFunction("startEntry")(2)).to.be.revertedWithCustomError(
      escrow,
      "EntryNotFunded",
    );

    // Immediate refund releases reserved 30M once, refunds 0 receipt safely, clears activeEntry
    await expect(escrow.connect(outsider).getFunction("refundFailedEntry")(2))
      .to.emit(escrow, "FailedEntryRefunded")
      .withArgs(2n, unfunded.address);
    expect(await escrow.availableReserve()).to.equal(70_000_000n);
    expect(await escrow.activeEntry(unfunded.address)).to.equal(0n);
    expect(await balance(unfunded)).to.equal(0n);
    expect((await escrow.getEntry(2)).settled).to.equal(true);

    // Double refund / cancel / start after failed refund all blocked
    await expect(escrow.refundFailedEntry(2)).to.be.revertedWithCustomError(escrow, "EntryAlreadySettled");
    await expect(escrow.connect(authority).getFunction("cancelEntry")(2)).to.be.revertedWithCustomError(
      escrow,
      "EntryAlreadySettled",
    );
    await expect(escrow.connect(authority).getFunction("startEntry")(2)).to.be.revertedWithCustomError(
      escrow,
      "EntryAlreadySettled",
    );
  });

  it("enforces authority-only controls, start/settle ordering, and prevents duplicate payouts", async function () {
    const { authority, outsider, players, escrow, approve, faucet, topUp, enterAndConfirm } = await fixture();
    const [p1] = players;
    await topUp(1);
    await faucet(p1, 1);
    await approve(p1);
    const id = await enterAndConfirm(p1);

    // Non-authority cannot start, settle, or cancel
    await expect(escrow.connect(p1).getFunction("startEntry")(id)).to.be.revertedWithCustomError(
      escrow,
      "Unauthorized",
    );
    await expect(escrow.connect(outsider).getFunction("startEntry")(id)).to.be.revertedWithCustomError(
      escrow,
      "Unauthorized",
    );
    await expect(escrow.connect(p1).getFunction("cancelEntry")(id)).to.be.revertedWithCustomError(
      escrow,
      "Unauthorized",
    );
    await expect(escrow.connect(outsider).getFunction("settle")(id, 1, 1)).to.be.revertedWithCustomError(
      escrow,
      "Unauthorized",
    );

    // Cannot settle before started
    await expect(escrow.connect(authority).getFunction("settle")(id, 1, 1)).to.be.revertedWithCustomError(
      escrow,
      "EntryNotStarted",
    );

    // Start once; duplicate start and post-start cancel rejected
    await expect(escrow.connect(authority).getFunction("startEntry")(id))
      .to.emit(escrow, "EntryStarted")
      .withArgs(id, p1.address);
    await expect(escrow.connect(authority).getFunction("startEntry")(id)).to.be.revertedWithCustomError(
      escrow,
      "EntryAlreadyStarted",
    );
    await expect(escrow.connect(authority).getFunction("cancelEntry")(id)).to.be.revertedWithCustomError(
      escrow,
      "EntryAlreadyStarted",
    );

    // Invalid ranks rejected
    for (const [first, last] of [
      [0, 1],
      [1, 7],
      [3, 2],
      [0, 0],
      [6, 7],
    ]) {
      await expect(escrow.connect(authority).getFunction("settle")(id, first, last)).to.be.revertedWithCustomError(
        escrow,
        "InvalidRank",
      );
    }

    // Settle once; duplicate settle rejected
    await (await escrow.connect(authority).getFunction("settle")(id, 1, 1)).wait();
    await expect(escrow.connect(authority).getFunction("settle")(id, 1, 1)).to.be.revertedWithCustomError(
      escrow,
      "EntryAlreadySettled",
    );
  });

  it("settles a full 6-player match with exact payouts, balances, and zero reserve drift", async function () {
    const { authority, players, escrow, approve, faucet, balance, topUp, enterAndConfirm } = await fixture();

    // 200M reserve covers 6 x 30M = 180M simultaneous reservations
    await topUp(2);
    expect(await escrow.availableReserve()).to.equal(200_000_000n);

    const entryIds: bigint[] = [];
    for (const player of players) {
      await faucet(player, 1);
      await approve(player);
      const id = await enterAndConfirm(player);
      entryIds.push(id);
    }
    expect(await escrow.availableReserve()).to.equal(20_000_000n);

    for (const id of entryIds) {
      await (await escrow.connect(authority).getFunction("startEntry")(id)).wait();
    }

    const expectedPayouts = [30_000_000n, 18_000_000n, 9_000_000n, 3_000_000n, 0n, 0n];
    for (let i = 0; i < 6; i++) {
      const rank = i + 1;
      await expect(escrow.connect(authority).getFunction("settle")(entryIds[i], rank, rank))
        .to.emit(escrow, "MatchSettled")
        .withArgs(entryIds[i], players[i].address, rank, rank, expectedPayouts[i]);
    }

    // Check every player's decrypted confidential token balance
    const expectedFinalBalances = [
      120_000_000n,
      108_000_000n,
      99_000_000n,
      93_000_000n,
      90_000_000n,
      90_000_000n,
    ];
    for (let i = 0; i < 6; i++) {
      expect(await balance(players[i])).to.equal(expectedFinalBalances[i]);
      expect(await escrow.activeEntry(players[i].address)).to.equal(0n);
      expect((await escrow.getEntry(entryIds[i])).settled).to.equal(true);
    }

    // 6 entries (60M in) - 6 payouts (60M out) => treasury returns to exact 200M
    expect(await escrow.availableReserve()).to.equal(200_000_000n);

    // Players can enter a new match after settlement
    const nextId = await enterAndConfirm(players[0]);
    expect(await escrow.activeEntry(players[0].address)).to.equal(nextId);
  });

  it("handles tied-rank payouts and bot-filled matches with exact reserve accounting", async function () {
    const { authority, players, escrow, approve, faucet, balance, topUp, enterAndConfirm } = await fixture();
    const [p1, p2, p3, p4, p5, p6] = players;
    await topUp(2); // 200M

    // Verify pure tie payout formula across spans
    expect(await escrow.calculatePayout(1, 2)).to.equal(24_000_000n); // (30+18)/2
    expect(await escrow.calculatePayout(1, 3)).to.equal(19_000_000n); // (30+18+9)/3
    expect(await escrow.calculatePayout(2, 3)).to.equal(13_500_000n); // (18+9)/2
    expect(await escrow.calculatePayout(2, 5)).to.equal(7_500_000n);  // (18+9+3+0)/4
    expect(await escrow.calculatePayout(4, 5)).to.equal(1_500_000n);  // (3+0)/2
    expect(await escrow.calculatePayout(4, 6)).to.equal(1_000_000n);  // (3+0+0)/3
    expect(await escrow.calculatePayout(1, 6)).to.equal(10_000_000n); // 60/6
    expect(await escrow.calculatePayout(5, 6)).to.equal(0n);

    // Settle a tied match: p1 & p2 tie 1-2 (24M each), p3 gets 3 (9M), p4 & p5 tie 4-5 (1.5M each), p6 gets 6 (0)
    const spans: [number, number, bigint][] = [
      [1, 2, 24_000_000n],
      [1, 2, 24_000_000n],
      [3, 3, 9_000_000n],
      [4, 5, 1_500_000n],
      [4, 5, 1_500_000n],
      [6, 6, 0n],
    ];
    for (let i = 0; i < 6; i++) {
      await faucet(players[i], 1);
      await approve(players[i]);
      const id = await enterAndConfirm(players[i]);
      await (await escrow.connect(authority).getFunction("startEntry")(id)).wait();
      const [first, last, expected] = spans[i];
      await expect(escrow.connect(authority).getFunction("settle")(id, first, last))
        .to.emit(escrow, "MatchSettled")
        .withArgs(id, players[i].address, first, last, expected);
      expect(await balance(players[i])).to.equal(100_000_000n - 10_000_000n + expected);
    }
    // 24+24+9+1.5+1.5+0 = 60M out == 60M in => exact 200M reserve
    expect(await escrow.availableReserve()).to.equal(200_000_000n);

    // 1 real player + 5 bots: real player wins 1st => treasury drops by net 20M (to 180M)
    const botMatchWinId = await enterAndConfirm(p1);
    await (await escrow.connect(authority).getFunction("startEntry")(botMatchWinId)).wait();
    await (await escrow.connect(authority).getFunction("settle")(botMatchWinId, 1, 1)).wait();
    expect(await escrow.availableReserve()).to.equal(180_000_000n);

    // 1 real player + 5 bots: real player ties 5-6 (0 payout) => treasury gains 10M (to 190M)
    const botMatchLossId = await enterAndConfirm(p2);
    await (await escrow.connect(authority).getFunction("startEntry")(botMatchLossId)).wait();
    await (await escrow.connect(authority).getFunction("settle")(botMatchLossId, 5, 6)).wait();
    expect(await escrow.availableReserve()).to.equal(190_000_000n);
  });

  it("supports pre-start queue cancellation once and prevents start or refund afterwards", async function () {
    const { authority, players, escrow, approve, revoke, faucet, balance, topUp, enterAndConfirm } = await fixture();
    const [p1] = players;
    await topUp(1);
    await faucet(p1, 1);
    await approve(p1);

    const id = await enterAndConfirm(p1);
    expect(await balance(p1)).to.equal(90_000_000n);
    expect(await escrow.availableReserve()).to.equal(70_000_000n);

    // Player revoking operator approval must not block refund
    await revoke(p1);

    await expect(escrow.connect(authority).getFunction("cancelEntry")(id))
      .to.emit(escrow, "EntryCancelled")
      .withArgs(id, p1.address);

    expect(await balance(p1)).to.equal(100_000_000n);
    expect(await escrow.availableReserve()).to.equal(100_000_000n);
    expect(await escrow.activeEntry(p1.address)).to.equal(0n);
    expect((await escrow.getEntry(id)).settled).to.equal(true);

    // No start, second cancel, or expired refund after cancellation
    await expect(escrow.connect(authority).getFunction("startEntry")(id)).to.be.revertedWithCustomError(
      escrow,
      "EntryAlreadySettled",
    );
    await expect(escrow.connect(authority).getFunction("cancelEntry")(id)).to.be.revertedWithCustomError(
      escrow,
      "EntryAlreadySettled",
    );
    const deadline = Number((await escrow.getEntry(id)).deadline);
    await ethers.provider.send("evm_setNextBlockTimestamp", [deadline]);
    await expect(escrow.refundExpired(id)).to.be.revertedWithCustomError(escrow, "EntryAlreadySettled");
  });

  it("blocks actions at deadline and enables permissionless refundExpired once on server crash", async function () {
    const { authority, outsider, players, token, escrow, approve, faucet, balance, topUp, enterAndConfirm } = await fixture();
    const [p1, p2, p3] = players;
    await topUp(1); // 100M supports 3 concurrent tickets
    for (const player of [p1, p2, p3]) {
      await faucet(player, 1);
      await approve(player);
    }

    // p1: started (simulates server crash mid-match)
    const idStarted = await enterAndConfirm(p1);
    await (await escrow.connect(authority).getFunction("startEntry")(idStarted)).wait();

    // p2: confirmed & funded, never started
    const idFunded = await enterAndConfirm(p2);

    // p3: requested, never confirmed
    const idUnconfirmed = (await escrow.entryCount()) + 1n;
    await (await escrow.connect(p3).getFunction("requestEntry")()).wait();
    const p3Proof = await fhevm.publicDecrypt([await escrow.getFundingHandle(idUnconfirmed)]);

    expect(await escrow.availableReserve()).to.equal(10_000_000n);

    // Before deadline: refundExpired rejected
    await expect(escrow.refundExpired(idStarted)).to.be.revertedWithCustomError(escrow, "EntryNotExpired");
    await expect(escrow.refundExpired(idFunded)).to.be.revertedWithCustomError(escrow, "EntryNotExpired");

    // Advance to exact deadline of the latest ticket (covers all three)
    const latestDeadline = Number((await escrow.getEntry(idUnconfirmed)).deadline);
    await ethers.provider.send("evm_setNextBlockTimestamp", [latestDeadline]);

    // At/after deadline: confirmEntry, startEntry, and settle all revert EntryExpired
    await expect(
      escrow.confirmEntry(idUnconfirmed, true, p3Proof.decryptionProof),
    ).to.be.revertedWithCustomError(escrow, "EntryExpired");
    await expect(escrow.connect(authority).getFunction("startEntry")(idFunded)).to.be.revertedWithCustomError(
      escrow,
      "EntryExpired",
    );
    await expect(escrow.connect(authority).getFunction("settle")(idStarted, 1, 1)).to.be.revertedWithCustomError(
      escrow,
      "EntryExpired",
    );

    // Permissionless refundExpired sends original receipts back to each original player
    for (const [id, player] of [
      [idStarted, p1],
      [idFunded, p2],
      [idUnconfirmed, p3],
    ] as const) {
      await expect(escrow.connect(outsider).getFunction("refundExpired")(id))
        .to.emit(escrow, "ExpiredEntryRefunded")
        .withArgs(id, player.address);
      expect(await balance(player)).to.equal(100_000_000n);
      expect(await escrow.activeEntry(player.address)).to.equal(0n);
      expect((await escrow.getEntry(id)).settled).to.equal(true);
      await expect(escrow.refundExpired(id)).to.be.revertedWithCustomError(escrow, "EntryAlreadySettled");
    }

    // All three 30M reserves released => exact 100M reserve restored, outsider received nothing
    expect(await escrow.availableReserve()).to.equal(100_000_000n);
    expect(await token.confidentialBalanceOf(outsider.address)).to.equal(ethers.ZeroHash);
  });
});
