import { expect } from "chai";
import { ethers, fhevm } from "hardhat";
import { FhevmType } from "@fhevm/hardhat-plugin";

describe("FHE toolchain (local mocks, not Sepolia evidence)", function () {
  it("computes encrypted input and restricts user decryption to its owner", async function () {
    const [alice, bob] = await ethers.getSigners();
    const smoke = await (await ethers.getContractFactory("FHESmoke")).deploy();
    await smoke.waitForDeployment();
    const address = await smoke.getAddress();
    await fhevm.assertCoprocessorInitialized(smoke, "FHESmoke");
    const input = await fhevm.createEncryptedInput(address, alice.address).add8(41).encrypt();
    await (await smoke.addOne(input.handles[0], input.inputProof)).wait();
    const handle = await smoke.results(alice.address);
    expect(await fhevm.userDecryptEuint(FhevmType.euint8, handle, address, alice)).to.equal(42n);
    let denied = false;
    try {
      await fhevm.userDecryptEuint(FhevmType.euint8, handle, address, bob);
    } catch {
      denied = true;
    }
    expect(denied, "unauthorized user decryption must fail").to.equal(true);
    await expect(smoke.connect(bob).getFunction("addOne")(input.handles[0], input.inputProof)).to.be.reverted;
    await expect(smoke.addOne(input.handles[0], "0x")).to.be.reverted;
  });
});
