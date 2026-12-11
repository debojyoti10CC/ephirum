import { expect } from "chai";
import { ethers, fhevm } from "hardhat";
import { FhevmType } from "@fhevm/hardhat-plugin";

const transferFrom = "confidentialTransferFrom(address,address,bytes32,bytes)";

describe("Ephirum test token (local FHE mocks)", function () {
  async function fixture() {
    const [alice, bob, operator] = await ethers.getSigners();
    const token = await (await ethers.getContractFactory("EphirumTestToken")).deploy();
    await token.waitForDeployment();
    const address = await token.getAddress();
    const balance = async (user: typeof alice) => fhevm.userDecryptEuint(
      FhevmType.euint64, await token.confidentialBalanceOf(user.address), address, user,
    );
    const send = async (amount: bigint) => {
      const input = await fhevm.createEncryptedInput(address, operator.address).add64(amount).encrypt();
      return token.connect(operator).getFunction(transferFrom)(
        alice.address, bob.address, input.handles[0], input.inputProof,
      );
    };
    return { alice, bob, operator, token, address, balance, send };
  }

  it("mints bounded test-only amounts to the caller with six decimals", async function () {
    const { alice, bob, token, address, balance } = await fixture();
    expect(await token.decimals()).to.equal(6);
    expect(await token.FAUCET_AMOUNT()).to.equal(100_000_000n);
    await (await token.faucet()).wait();
    expect(await balance(alice)).to.equal(100_000_000n);
    await (await token.connect(bob).getFunction("faucet")()).wait();
    expect(await balance(bob)).to.equal(100_000_000n);
    let denied = false;
    try {
      await fhevm.userDecryptEuint(FhevmType.euint64,
        await token.confidentialBalanceOf(alice.address), address, bob);
    } catch { denied = true; }
    expect(denied).to.equal(true);
  });

  it("requires operator permission and transfers zero, not a partial entry, on insufficient balance", async function () {
    const { alice, bob, operator, token, balance, send } = await fixture();
    await (await token.faucet()).wait();
    await expect(send(10_000_000n)).to.be.revertedWithCustomError(token, "ERC7984UnauthorizedSpender");
    const block = await ethers.provider.getBlock("latest");
    await (await token.setOperator(operator.address, block!.timestamp + 3600)).wait();
    await (await send(10_000_000n)).wait();
    expect(await balance(alice)).to.equal(90_000_000n);
    expect(await balance(bob)).to.equal(10_000_000n);
    const failedReceipt = await (await send(90_000_001n)).wait();
    const transferEvent = failedReceipt!.logs.map((log: { topics: readonly string[]; data: string }) => {
      try { return token.interface.parseLog(log); } catch { return null; }
    }).find((event: { name: string } | null) => event?.name === "ConfidentialTransfer");
    expect(transferEvent, "actual encrypted receipt must be present").not.to.equal(undefined);
    expect(await fhevm.userDecryptEuint(FhevmType.euint64, transferEvent!.args[2],
      await token.getAddress(), alice)).to.equal(0n);
    expect(await balance(alice)).to.equal(90_000_000n);
    expect(await balance(bob)).to.equal(10_000_000n);
    await (await token.setOperator(operator.address, 0)).wait();
    await expect(send(10_000_000n)).to.be.revertedWithCustomError(token, "ERC7984UnauthorizedSpender");
  });

  it("rejects an expired operator", async function () {
    const { operator, token, send } = await fixture();
    await (await token.faucet()).wait();
    const block = await ethers.provider.getBlock("latest");
    const expiry = block!.timestamp + 30;
    await (await token.setOperator(operator.address, expiry)).wait();
    await ethers.provider.send("evm_setNextBlockTimestamp", [expiry + 1]);
    await ethers.provider.send("evm_mine", []);
    await expect(send(1n)).to.be.revertedWithCustomError(token, "ERC7984UnauthorizedSpender");
  });
});
